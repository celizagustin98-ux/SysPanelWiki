// Informe mensual del área: el día 1 (desde las 9) se arma el resumen del mes anterior y se manda por
// Telegram (texto + el informe como archivo) y por mail (HTML). Se configura en Configuración → Reportes.
import { enviarCorreo } from "./correo.mjs";
import { cifrarTexto, descifrarTexto } from "./clave-cifrado.mjs";

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const esc = (t) =>
  String(t ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const num = (n) => Number(n || 0).toLocaleString("es-AR");
const horas = (h) =>
  h == null ? "—" : h < 48 ? `${Math.round(h * 10) / 10} h` : `${Math.round(h / 24)} días`;
const pesos = (n) =>
  Number(n || 0).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  });

const CONFIG_DEFECTO = {
  activo: false,
  telegram: true,
  correo: false,
  destinatarios: "",
  smtp: { host: "", puerto: 587, usuario: "", clave: "", remitente: "" },
};

export async function leerConfigInforme({ one }) {
  const v =
    (await one(`select valor from ajustes where clave = 'informe_mensual'`).catch(() => null))
      ?.valor ?? {};
  return { ...CONFIG_DEFECTO, ...v, smtp: { ...CONFIG_DEFECTO.smtp, ...(v.smtp ?? {}) } };
}

/** Guarda la configuración. La contraseña SMTP se cifra; si viene vacía se conserva la anterior. */
export async function guardarConfigInforme({ one, query }, cambios) {
  const actual = await leerConfigInforme({ one });
  const smtp = { ...actual.smtp, ...(cambios.smtp ?? {}) };
  smtp.clave = cambios.smtp?.clave ? cifrarTexto(cambios.smtp.clave) : actual.smtp.clave;
  smtp.puerto = Number(smtp.puerto) || 587;
  const nueva = {
    activo: cambios.activo ?? actual.activo,
    telegram: cambios.telegram ?? actual.telegram,
    correo: cambios.correo ?? actual.correo,
    destinatarios: String(cambios.destinatarios ?? actual.destinatarios).slice(0, 500),
    smtp,
    ultimo: actual.ultimo ?? null,
  };
  await query(
    `insert into ajustes (clave, valor) values ('informe_mensual', $1::jsonb) on conflict (clave) do update set valor = excluded.valor`,
    [JSON.stringify(nueva)],
  );
  return publica(nueva);
}

/** La configuración sin la contraseña (para la pantalla). */
export const publica = (c) => ({
  ...c,
  smtp: { ...c.smtp, clave: "", tieneClave: !!c.smtp?.clave },
});

/** Mes anterior al actual como "AAAA-MM". */
export function mesAnterior(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
}

/** Junta los números del mes ym ("AAAA-MM"). Cada bloque es independiente: si una tabla falta, ese bloque queda vacío. */
export async function datosInforme({ one, query }, ym) {
  const [a, m] = ym.split("-").map(Number);
  const desde = `${ym}-01`;
  const hasta = `${m === 12 ? a + 1 : a}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
  const p = [desde, hasta];
  const seguro = (f, def) => f().catch(() => def);
  const tickets = await seguro(
    () =>
      one(
        `select count(*) filter (where created_at >= $1 and created_at < $2)::int creados,
                count(*) filter (where estado in ('resuelto','cerrado') and updated_at >= $1 and updated_at < $2)::int resueltos,
                count(*) filter (where estado not in ('resuelto','cerrado','cancelado') and created_at < $2)::int abiertos,
                percentile_cont(0.5) within group (order by extract(epoch from (updated_at - created_at)) / 3600)
                  filter (where estado in ('resuelto','cerrado') and updated_at >= $1 and updated_at < $2) as mediana_h,
                count(*) filter (where estado in ('resuelto','cerrado') and updated_at >= $1 and updated_at < $2
                  and extract(epoch from (updated_at - created_at)) / 3600 <= case prioridad when 'critica' then 4 when 'alta' then 24 when 'media' then 72 else 168 end)::int en_sla
           from tareas`,
        p,
      ),
    {},
  );
  const sectores = await seguro(
    async () =>
      (
        await query(
          `select coalesce(nullif(sector,''),'Sin sector') sector, count(*)::int n from tareas where created_at >= $1 and created_at < $2 group by 1 order by 2 desc limit 5`,
          p,
        )
      ).rows,
    [],
  );
  const categorias = await seguro(
    async () =>
      (
        await query(
          `select coalesce(nullif(categoria,''),'Otro') categoria, count(*)::int n from tareas where created_at >= $1 and created_at < $2 group by 1 order by 2 desc limit 5`,
          p,
        )
      ).rows,
    [],
  );
  const solicitudes = await seguro(
    () =>
      one(
        `select count(*)::int recibidas, count(*) filter (where estado = 'aceptada')::int aceptadas, count(*) filter (where estado = 'rechazada')::int rechazadas
           from solicitudes where created_at >= $1 and created_at < $2`,
        p,
      ),
    {},
  );
  const toners = await seguro(
    async () => ({
      cambios:
        (await one(`select count(*)::int n from toner_cambios where fecha >= $1 and fecha < $2`, p))
          ?.n ?? 0,
      modelos: (
        await query(
          `select m.nombre, count(*)::int n from toner_cambios c join toner_modelos m on m.id = c.modelo_id where c.fecha >= $1 and c.fecha < $2 group by 1 order by 2 desc limit 5`,
          p,
        )
      ).rows,
      criticos:
        (await one(`select count(*)::int n from toner_modelos where stock <= stock_minimo`))?.n ??
        0,
    }),
    { cambios: 0, modelos: [], criticos: 0 },
  );
  const activos = await seguro(
    () =>
      one(
        `select (select count(*)::int from inventario_reparaciones where fecha_inicio >= $1 and fecha_inicio < $2) reparaciones,
                (select coalesce(sum(costo),0)::numeric from inventario_reparaciones where fecha_inicio >= $1 and fecha_inicio < $2) gasto,
                (select count(*)::int from inventario where fecha_baja >= $1 and fecha_baja < $2) bajas,
                (select count(*)::int from tareas where canal = 'mantenimiento' and estado in ('resuelto','cerrado') and updated_at >= $1 and updated_at < $2) mantenimientos`,
        p,
      ),
    {},
  );
  const guardias = await seguro(
    () =>
      one(
        `select (select count(*)::int from guardias where desde >= $1 and desde < $2 and coalesce(notas,'') not ilike '%vacacion%') guardias,
                (select coalesce(sum(horas),0)::numeric from guardia_horas_extras where fecha >= $1 and fecha < $2) extras`,
        p,
      ),
    {},
  );
  return {
    ym,
    nombreMes: `${MESES[m - 1]} ${a}`,
    tickets,
    sectores,
    categorias,
    solicitudes,
    toners,
    activos,
    guardias,
  };
}

/** Informe en HTML (para el mail y como archivo adjunto en Telegram): estilos en línea para que se vea en cualquier cliente. */
export function htmlInforme(d, org = "Nodara") {
  const t = d.tickets ?? {};
  const pctSla = t.resueltos ? Math.round(((t.en_sla ?? 0) / t.resueltos) * 100) : null;
  const tarjeta = (titulo, valor, sub = "") =>
    `<td style="padding:6px"><div style="border:1px solid #e3e8ee;border-radius:10px;padding:12px 14px;background:#fff"><div style="font-size:11px;letter-spacing:.5px;text-transform:uppercase;color:#6b7785">${esc(titulo)}</div><div style="font-size:24px;font-weight:700;color:#14202b;margin-top:2px">${valor}</div><div style="font-size:12px;color:#6b7785">${sub}</div></div></td>`;
  const lista = (filas, k) =>
    filas?.length
      ? `<table style="width:100%;border-collapse:collapse;font-size:13px">${filas.map((f) => `<tr><td style="padding:4px 0;border-bottom:1px solid #eef1f4">${esc(f[k])}</td><td style="padding:4px 0;border-bottom:1px solid #eef1f4;text-align:right;font-weight:600">${num(f.n)}</td></tr>`).join("")}</table>`
      : `<p style="font-size:13px;color:#6b7785;margin:0">Sin datos en el mes.</p>`;
  const seccion = (titulo, cuerpo) =>
    `<tr><td style="padding:14px 6px 4px"><h2 style="font-size:15px;margin:0 0 8px;color:#0e7490">${esc(titulo)}</h2>${cuerpo}</td></tr>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe ${esc(d.nombreMes)}</title></head>
<body style="margin:0;background:#f3f6f9;font-family:Segoe UI,Arial,sans-serif;color:#14202b">
<table role="presentation" style="max-width:680px;margin:0 auto;width:100%;border-collapse:collapse"><tr><td style="padding:20px 16px">
<div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#0e7490;font-weight:700">${esc(org)} · Área de Sistemas</div>
<h1 style="font-size:24px;margin:4px 0 2px">Informe de ${esc(d.nombreMes)}</h1>
<p style="margin:0 0 12px;color:#6b7785;font-size:13px">Resumen automático del mes: tickets, pedidos por QR, tóners, equipos y guardias.</p>
<table role="presentation" style="width:100%;border-collapse:collapse"><tr>
${tarjeta("Tickets creados", num(t.creados))}${tarjeta("Resueltos", num(t.resueltos), pctSla != null ? `${pctSla}% dentro del plazo` : "")}${tarjeta("Abiertos al cierre", num(t.abiertos), `Tiempo típico: ${horas(t.mediana_h)}`)}
</tr></table>
<table role="presentation" style="width:100%;border-collapse:collapse">
${seccion("Sectores que más pidieron", lista(d.sectores, "sector"))}
${seccion("Tipos de problema", lista(d.categorias, "categoria"))}
${seccion("Pedidos por QR", `<p style="font-size:13px;margin:0">${num(d.solicitudes?.recibidas)} recibidos · ${num(d.solicitudes?.aceptadas)} aceptados · ${num(d.solicitudes?.rechazadas)} rechazados</p>`)}
${seccion("Tóners", `<p style="font-size:13px;margin:0 0 6px">${num(d.toners?.cambios)} cambios en impresoras · ${num(d.toners?.criticos)} modelos en stock crítico hoy</p>${lista(d.toners?.modelos, "nombre")}`)}
${seccion("Equipos", `<p style="font-size:13px;margin:0">${num(d.activos?.reparaciones)} reparaciones (${pesos(d.activos?.gasto)}) · ${num(d.activos?.mantenimientos)} mantenimientos preventivos hechos · ${num(d.activos?.bajas)} equipos dados de baja</p>`)}
${seccion("Guardias", `<p style="font-size:13px;margin:0">${num(d.guardias?.guardias)} guardias cubiertas · ${num(d.guardias?.extras)} horas extras</p>`)}
</table>
<p style="margin-top:18px;font-size:11px;color:#98a3ad">Generado automáticamente el ${new Date().toLocaleString("es-AR")}.</p>
</td></tr></table></body></html>`;
}

/** Resumen corto para el mensaje de Telegram (HTML de Telegram). */
export function textoTelegram(d) {
  const t = d.tickets ?? {};
  const pctSla = t.resueltos ? Math.round(((t.en_sla ?? 0) / t.resueltos) * 100) : null;
  return [
    `📊 <b>Informe de ${esc(d.nombreMes)}</b>`,
    "",
    `🎫 Tickets: <b>${num(t.creados)}</b> creados · <b>${num(t.resueltos)}</b> resueltos${pctSla != null ? ` (${pctSla}% en plazo)` : ""} · ${num(t.abiertos)} abiertos`,
    d.sectores?.[0]
      ? `📍 Sector que más pidió: <b>${esc(d.sectores[0].sector)}</b> (${num(d.sectores[0].n)})`
      : null,
    `📥 Pedidos por QR: ${num(d.solicitudes?.recibidas)}`,
    `🖨️ Cambios de tóner: ${num(d.toners?.cambios)}`,
    `🛠️ Reparaciones: ${num(d.activos?.reparaciones)} · mantenimientos: ${num(d.activos?.mantenimientos)}`,
    `🌙 Guardias: ${num(d.guardias?.guardias)} · horas extras: ${num(d.guardias?.extras)}`,
    "",
    "<i>El informe completo va adjunto (abrilo en el navegador para verlo o imprimirlo).</i>",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

/** Envía el informe del mes ym por los canales elegidos. Devuelve qué salió y qué falló. */
export async function enviarInforme(deps, ym, { forzarTelegram, forzarCorreo } = {}) {
  const cfg = await leerConfigInforme(deps);
  const d = await datosInforme(deps, ym);
  const org =
    (await deps.one(`select org_nombre from app_settings where singleton = true`).catch(() => null))
      ?.org_nombre || "Nodara";
  const html = htmlInforme(d, org);
  const resultado = { telegram: null, correo: null };
  if (forzarTelegram ?? cfg.telegram) {
    try {
      const bot = (await deps.one(`select valor from ajustes where clave = 'avisos_telegram'`))
        ?.valor;
      if (!bot?.token || !bot?.chat_id)
        throw new Error("El bot no está configurado (Configuración → Bot Sistema)");
      const token = descifrarTexto(bot.token);
      const api = (m) => `https://api.telegram.org/bot${token}/${m}`;
      const r1 = await fetch(api("sendMessage"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: bot.chat_id, text: textoTelegram(d), parse_mode: "HTML" }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!r1.ok) throw new Error(`Telegram respondió ${r1.status}`);
      const fd = new FormData();
      fd.append("chat_id", String(bot.chat_id));
      fd.append("document", new Blob([html], { type: "text/html" }), `informe-${ym}.html`);
      await fetch(api("sendDocument"), {
        method: "POST",
        body: fd,
        signal: AbortSignal.timeout(20_000),
      });
      resultado.telegram = { ok: true };
    } catch (e) {
      resultado.telegram = { ok: false, error: e.message };
    }
  }
  if (forzarCorreo ?? cfg.correo) {
    try {
      await enviarCorreo(
        { ...cfg.smtp, clave: descifrarTexto(cfg.smtp.clave) },
        {
          para: cfg.destinatarios,
          asunto: `Informe de Sistemas · ${d.nombreMes}`,
          html,
          texto: textoTelegram(d).replace(/<[^>]+>/g, ""),
        },
      );
      resultado.correo = { ok: true };
    } catch (e) {
      resultado.correo = { ok: false, error: e.message };
    }
  }
  return { ...resultado, nombreMes: d.nombreMes };
}

/** Cada hora: si es día 1 (o después, y todavía no salió), desde las 9, manda el informe del mes anterior. */
export function iniciarInformeMensual(deps) {
  const revisar = async () => {
    try {
      const cfg = await leerConfigInforme(deps);
      const ahora = new Date();
      if (!cfg.activo || ahora.getHours() < 9 || ahora.getHours() >= 22) return;
      const ym = mesAnterior(ahora);
      if (cfg.ultimo === ym) return;
      // Se marca antes de enviar: si el envío falla no se reintenta cada hora (se puede mandar a mano).
      await deps.query(
        `update ajustes set valor = jsonb_set(valor, '{ultimo}', to_jsonb($1::text)) where clave = 'informe_mensual'`,
        [ym],
      );
      const r = await enviarInforme(deps, ym);
      console.log(
        `[informe] ${r.nombreMes}: telegram ${r.telegram ? (r.telegram.ok ? "ok" : r.telegram.error) : "-"} · correo ${r.correo ? (r.correo.ok ? "ok" : r.correo.error) : "-"}`,
      );
    } catch (e) {
      console.error("[informe]", e.message);
    }
  };
  setTimeout(() => void revisar(), 120_000).unref();
  setInterval(() => void revisar(), 60 * 60_000).unref();
}
