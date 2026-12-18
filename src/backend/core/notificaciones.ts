import { randomUUID } from "node:crypto";
import { one, query } from "./db";
import { decryptSecret } from "@/backend/core/crypto-secrets";

type Nueva = {
  userId: string;
  tipo: string;
  titulo: string;
  cuerpo?: string | null;
  link?: string | null;
  actorNombre?: string | null;
  /** Botones del mensaje por privado en Telegram (ej. "Resuelto" en un ticket asignado). */
  botones?: { text: string; callback_data: string }[][];
};

/** Crea notificaciones personales. Nunca rompe la operación que la dispara. */
export async function notificar(items: Nueva[]) {
  const validos = items.filter((n) => n.userId);
  if (!validos.length) return;
  try {
    const values: unknown[] = [];
    const tuples = validos.map((n) => {
      values.push(n.userId, n.tipo, n.titulo, n.cuerpo ?? null, n.link ?? null, n.actorNombre ?? null);
      const k = values.length;
      return `($${k - 5}, $${k - 4}, $${k - 3}, $${k - 2}, $${k - 1}, $${k})`;
    });
    await query(`insert into notificaciones (user_id, tipo, titulo, cuerpo, link, actor_nombre) values ${tuples.join(", ")}`, values);
    // En segundo plano: Telegram puede tardar y no tiene que frenar lo que hizo el usuario.
    void avisosPersonales(validos);
  } catch (error) {
    console.error("No se pudo crear la notificación", error);
  }
}

function ticketLabel(t: Record<string, unknown>) {
  return t.numero ? `TK-${t.numero}` : "Ticket";
}

/** Avisos del Bot Sistema. Los tres primeros salen al momento desde la app; el resto los revisa scripts/bot.mjs cada minuto. */
export const EVENTOS_EXTERNOS = [
  "ticket_critico",
  "solicitud_nueva",
  "version_pendiente",
  "version_problemas",
  "ticket_sin_asignar",
  "ticket_sla",
  "ticket_vencido",
  "guardia_hoy",
  "guardia_personal",
  "intercambio_guardia",
  "toner_bajo",
  "pedido_estado",
  "mantenimiento",
  "garantia",
  "toner_demorado",
  "version_sin_subir",
  "respaldo",
  "disco",
  "login_fallido",
  "clave_rotar",
  "resumen_diario",
  "resumen_semanal",
] as const;

/**
 * Aviso urgente fuera del sistema (Telegram). Se configura en Configuración → Bot Sistema;
 * si no está configurado o el evento está apagado, no hace nada. Nunca corta la operación que lo disparó.
 */
const escHtml = (t: unknown) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Mensaje con el mismo formato que los avisos programados del bot: ícono y título en negrita,
 * una línea en blanco y los datos con sangría. Los datos se escapan (vienen de lo que carga la gente).
 */
function mensajeBot(icono: string, titulo: string, renglones: (string | null | undefined | false)[]) {
  const cuerpo = renglones.filter(Boolean).map((r) => `   ${escHtml(r)}`).join("\n");
  const fecha = new Date().toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" });
  return `${icono} <b>${escHtml(titulo)}</b>${cuerpo ? `\n\n${cuerpo}` : ""}\n\n<i>Nodara · ${fecha}</i>`;
}

type BotonTelegram = { text: string; callback_data: string };
type ConfigBot = { token?: string; chat_id?: string; eventos?: string[]; opciones?: { hora_desde?: string; hora_hasta?: string } };

/** Botones "Lo tomo" / "Resuelto" de un ticket (los atiende el bot en scripts/bot.mjs). */
export const botonesTicket = (id: unknown): BotonTelegram[][] => [
  [
    { text: "🙋 Lo tomo", callback_data: `tomar:${String(id)}` },
    { text: "✅ Resuelto", callback_data: `resolver:${String(id)}` },
  ],
];

/** Horario de envío automático (por defecto 9 a 22 h). Fuera de horario los avisos quedan en cola. */
function enHorario(cfg: ConfigBot, ahora = new Date()) {
  const min = (h: string | undefined, d: string) => {
    const [hh, mm] = String(h && /^\d{2}:\d{2}$/.test(h) ? h : d).split(":").map(Number);
    return hh * 60 + mm;
  };
  const actual = ahora.getHours() * 60 + ahora.getMinutes();
  return actual >= min(cfg.opciones?.hora_desde, "09:00") && actual < min(cfg.opciones?.hora_hasta, "22:00");
}

/**
 * Envía (o deja en cola si está fuera de horario) un mensaje del bot a un chat.
 * `inmediato` es para lo que alguien pidió en el momento (prueba): no respeta el horario.
 */
async function enviarTelegram(cfg: ConfigBot, destino: string, evento: string, html: string, resumen: string, botones?: BotonTelegram[][], inmediato = false) {
  const clave = `al-momento:${randomUUID()}`;
  if (!inmediato && !enHorario(cfg)) {
    await query(`insert into bot_envios (clave, evento, texto, destino, html, botones, pendiente) values ($1, $2, $3, $4, $5, $6::jsonb, true)`, [
      clave,
      evento,
      resumen.slice(0, 500),
      destino,
      html,
      botones ? JSON.stringify(botones) : null,
    ]).catch(() => {});
    return { ok: true, motivo: "En cola: sale cuando empiece el horario de envío" };
  }
  const r = await fetch(`https://api.telegram.org/bot${decryptSecret(cfg.token!)}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: destino, text: html, parse_mode: "HTML", disable_web_page_preview: true, ...(botones ? { reply_markup: { inline_keyboard: botones } } : {}) }),
    signal: AbortSignal.timeout(8000),
  });
  const p = r.ok ? null : ((await r.json().catch(() => null)) as { description?: string } | null);
  const motivo = r.ok ? "" : (p?.description ?? `Telegram respondió ${r.status}`);
  // Queda en el historial de envíos que se ve en Configuración → Bot Sistema.
  await query(`insert into bot_envios (clave, evento, texto, destino, ok, error) values ($1, $2, $3, $4, $5, $6) on conflict (clave) do nothing`, [
    clave,
    evento,
    resumen.slice(0, 500),
    destino,
    r.ok,
    motivo || null,
  ]).catch(() => {});
  return { ok: r.ok, motivo };
}

async function configBot() {
  const v = (await one<{ valor: ConfigBot | null }>(`select valor from ajustes where clave = 'avisos_telegram'`))?.valor;
  return v?.token ? v : null;
}

export async function avisoExterno(
  evento: (typeof EVENTOS_EXTERNOS)[number] | "prueba",
  icono: string,
  titulo: string,
  renglones: (string | null | undefined | false)[] = [],
  botones?: BotonTelegram[][],
) {
  try {
    const v = await configBot();
    if (!v?.token || !v.chat_id) return { ok: false, motivo: "Falta configurar el bot y el chat" };
    if (evento !== "prueba" && Array.isArray(v.eventos) && !v.eventos.includes(evento)) return { ok: false, motivo: "Evento apagado" };
    return await enviarTelegram(v, v.chat_id, evento, mensajeBot(icono, titulo, renglones), [titulo, ...renglones.filter(Boolean)].join(" · "), botones, evento === "prueba");
  } catch (error) {
    console.error("No se pudo enviar el aviso externo", error);
    return { ok: false, motivo: error instanceof Error ? error.message : "Sin conexión con Telegram" };
  }
}

const ICONO_PERSONAL: Record<string, string> = { ticket: "🎫", comentario: "💬", pedido: "🛒", clave: "🔑", actualizacion: "🆕", guardia: "🌙", toner: "🖨️", activo: "🖥️", doc: "📘" };

/** Copia por privado en Telegram de las notificaciones de cada usuario que vinculó su cuenta. */
async function avisosPersonales(items: Nueva[]) {
  try {
    const ids = [...new Set(items.map((n) => n.userId).filter(Boolean))];
    if (!ids.length) return;
    const v = await configBot();
    if (!v?.token) return;
    const vinc = await query<{ user_id: string; telegram_id: string }>(`select user_id, telegram_id from telegram_vinculos where avisos_personales and user_id = any($1::uuid[])`, [ids]);
    if (!vinc.rows.length) return;
    const destino = new Map(vinc.rows.map((r) => [r.user_id, r.telegram_id]));
    for (const n of items) {
      const chat = destino.get(n.userId);
      if (!chat) continue;
      const html = mensajeBot(ICONO_PERSONAL[n.tipo] ?? "🔔", n.titulo, [n.cuerpo, n.actorNombre && `Por: ${n.actorNombre}`]);
      await enviarTelegram(v, chat, "personal", html, `${n.titulo}${n.cuerpo ? ` · ${n.cuerpo}` : ""}`, n.botones);
    }
  } catch (error) {
    console.error("No se pudo enviar el aviso personal", error);
  }
}

/** Reglas de notificación según lo que cambió en la base. */
const palabras = (t: unknown) =>
  new Set(
    String(t ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((w) => w.length > 1),
  );

/**
 * Usuario del sistema de un empleado de la planilla de guardias: el vinculado a mano o, si no,
 * el que tiene el mismo nombre (en cualquier orden: "CELIZ AGUSTIN" = "Agustín Celiz").
 */
export async function usuarioDeOperario(nombre: unknown): Promise<string | null> {
  const fijo = await one<{ user_id: string }>(
    `select user_id from guardia_operarios where upper(nombre) = upper($1) and user_id is not null limit 1`,
    [String(nombre ?? "")],
  ).catch(() => null);
  if (fijo?.user_id) return fijo.user_id;
  const buscadas = palabras(nombre);
  if (buscadas.size < 2) return null;
  const perfiles = await query<{ id: string; full_name: string }>(`select id, full_name from profiles`).catch(() => ({ rows: [] as { id: string; full_name: string }[] }));
  const candidatos = perfiles.rows.filter((p) => {
    const w = palabras(p.full_name);
    return [...buscadas].every((x) => w.has(x)) || [...w].every((x) => w.size > 1 && buscadas.has(x));
  });
  return candidatos.length === 1 ? candidatos[0].id : null;
}

export type GuardiaMia = { id: string; desde: string; hasta: string; operador_nombre: string };

/**
 * Próximas guardias de un usuario (incluida la que está en curso), en los próximos `dias`.
 * Reconoce el nombre de la planilla aunque esté escrito distinto ("CELIZ AGUSTIN" = "Agustín Celiz").
 */
export async function guardiasDeUsuario(userId: string, dias = 60, limite = 6): Promise<GuardiaMia[]> {
  const filas = await query<GuardiaMia & { operador_id: string | null }>(
    `select id, desde, hasta, operador_nombre, operador_id from guardias
      where hasta > now() and desde < now() + $1 * interval '1 day'
        and coalesce(notas, '') not ilike '%vacacion%'
      order by desde limit 400`,
    [dias],
  ).catch(() => ({ rows: [] as (GuardiaMia & { operador_id: string | null })[] }));
  const deQuien = new Map<string, string | null>();
  for (const nombre of new Set(filas.rows.filter((g) => !g.operador_id).map((g) => g.operador_nombre)))
    deQuien.set(nombre, await usuarioDeOperario(nombre));
  return filas.rows
    .filter((g) => (g.operador_id ? g.operador_id === userId : deQuien.get(g.operador_nombre) === userId))
    .slice(0, limite)
    .map(({ id, desde, hasta, operador_nombre }) => ({ id, desde, hasta, operador_nombre }));
}

const fechaCortaAr = (f: unknown) => {
  const s = f instanceof Date ? f.toISOString().slice(0, 10) : String(f ?? "").slice(0, 10);
  const [a, m, d] = s.split("-");
  return d && m ? `${d}/${m}${a ? `/${a.slice(2)}` : ""}` : s;
};

export async function notificarCambios(
  table: string,
  accion: "insert" | "update",
  actorId: string,
  filas: Record<string, unknown>[],
  antes: Record<string, unknown>[] = [],
) {
  try {
    if (!filas.length) return;
    const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [actorId]);
    const actorNombre = actor?.full_name ?? "";

    if (table === "sistema_actualizaciones") {
      const previo = new Map(antes.map((r) => [String(r.id), r]));
      const ESTADOS: Record<string, string> = {
        pendiente: "Recibida",
        programada: "Programada",
        en_curso: "Actualizando",
        subido: "Terminada",
        con_problemas: "Con problemas",
        revertido: "Revertida",
        cancelada: "Cancelada",
      };
      const avisos: Nueva[] = [];
      for (const a of filas) {
        const nombre = `${String(a.sistema)}${a.version ? ` v${String(a.version)}` : ""}`;
        const p = previo.get(String(a.id));
        // Registro de cada paso: lo escribe el servidor, con quién lo hizo y cuándo.
        const eventos: [string, string][] = [];
        if (accion === "update" && p && p.estado !== a.estado)
          eventos.push(["estado", `${ESTADOS[String(p.estado)] ?? String(p.estado)} → ${ESTADOS[String(a.estado)] ?? String(a.estado)}`]);
        if ((accion === "insert" ? !!a.responsable_id : p && p.responsable_id !== a.responsable_id))
          eventos.push(["responsable", a.responsable_nombre ? `Responsable: ${String(a.responsable_nombre)}` : "Sin responsable"]);
        for (const [tipo, texto] of eventos)
          await query(
            `insert into sistema_actualizacion_eventos (actualizacion_id, tipo, texto, autor_id, autor_nombre) values ($1, $2, $3, $4, $5)`,
            [a.id, tipo, texto, actorId, actorNombre],
          ).catch(() => null);
        if (a.responsable_id && a.responsable_id !== actorId && (accion === "insert" || p?.responsable_id !== a.responsable_id))
          avisos.push({
            userId: String(a.responsable_id),
            tipo: "actualizacion",
            titulo: `Te asignaron la actualización de ${nombre}`,
            cuerpo: a.programada_para ? `Programada para el ${new Date(String(a.programada_para)).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" })}` : String(a.titulo ?? ""),
            link: `/oficina?tab=actualizaciones&act=${String(a.id)}`,
            actorNombre,
          });
        if (accion === "update" && a.estado === "con_problemas" && p?.estado !== "con_problemas")
          void avisoExterno("version_problemas", "⚠️", "Versión con problemas", [
            `Sistema: ${String(a.sistema)}${a.version ? ` v${String(a.version)}` : ""}`,
            a.titulo ? `Cambio: ${String(a.titulo)}` : null,
            `Lo marcó: ${actorNombre}`,
            "Se abrió un ticket para seguirlo.",
          ]);
      }
      await notificar(avisos);
      return;
    }

    if (table === "guardia_intercambios") {
      // Pedido de intercambio: avisa a quien tiene que cubrir y a los administradores (que lo aprueban);
      // cuando se resuelve, a quien lo pidió y a quien cubre. La copia por Telegram sale sola si vincularon su cuenta.
      const previo = new Map(antes.map((r) => [String(r.id), r]));
      const avisos: Nueva[] = [];
      for (const it of filas) {
        const cubre = await usuarioDeOperario(it.a_nombre);
        const detalle = `${String(it.a_nombre)} cubre a ${String(it.de_nombre)} el ${fechaCortaAr(it.fecha)}${it.devuelve_fecha ? ` (devuelve el ${fechaCortaAr(it.devuelve_fecha)})` : ""}`;
        if (accion === "insert") {
          if (cubre && cubre !== actorId)
            avisos.push({ userId: cubre, tipo: "guardia", titulo: "Te pidieron cubrir una guardia", cuerpo: detalle, link: "/guardias", actorNombre });
          const admins = await query<{ user_id: string }>(`select distinct user_id from user_roles where role::text = 'administrador'`);
          for (const a of admins.rows)
            if (a.user_id !== actorId && a.user_id !== cubre)
              avisos.push({ userId: a.user_id, tipo: "guardia", titulo: "Intercambio de guardia para aprobar", cuerpo: detalle, link: "/guardias", actorNombre });
        } else if (it.estado !== previo.get(String(it.id))?.estado && (it.estado === "aprobado" || it.estado === "rechazado")) {
          const titulo = it.estado === "aprobado" ? "Intercambio de guardia aprobado" : "Intercambio de guardia rechazado";
          const destinos = new Set([String(it.pedido_por ?? ""), cubre ?? ""].filter((x) => x && x !== actorId));
          for (const u of destinos) avisos.push({ userId: u, tipo: "guardia", titulo, cuerpo: detalle, link: "/guardias", actorNombre });
        }
      }
      if (avisos.length) await notificar(avisos);
      return;
    }

    if (table === "tareas") {
      if (accion === "insert")
        for (const t of filas)
          if (t.prioridad === "critica")
            void avisoExterno("ticket_critico", "🔴", `Ticket crítico ${ticketLabel(t)}`, [
              String(t.titulo ?? ""),
              t.sector ? `📍 ${String(t.sector)}` : null,
              t.solicitante_nombre ? `👤 Pide: ${String(t.solicitante_nombre)}` : null,
              `Cargó: ${actorNombre}`,
            ], botonesTicket(t.id));
      const previo = new Map(antes.map((r) => [String(r.id), r]));
      const nuevas: Nueva[] = [];
      for (const t of filas) {
        const asignado = t.asignado_a ? String(t.asignado_a) : "";
        const anterior = previo.get(String(t.id));
        const cambioAsignado = accion === "insert" ? !!asignado : asignado && asignado !== String(anterior?.asignado_a ?? "");
        if (cambioAsignado && asignado !== actorId) {
          nuevas.push({
            userId: asignado,
            tipo: "ticket",
            titulo: `${ticketLabel(t)} asignado a vos`,
            cuerpo: `${String(t.titulo ?? "")}${t.prioridad ? ` · prioridad ${t.prioridad}` : ""}`,
            link: "/tareas",
            actorNombre,
            botones: [[{ text: "✅ Marcar resuelto", callback_data: `resolver:${String(t.id)}` }]],
          });
        }
        // Avisar al creador cuando su ticket se resuelve o se cierra.
        const creador = t.created_by ? String(t.created_by) : t.solicitante_id ? String(t.solicitante_id) : "";
        const estadoAntes = String(anterior?.estado ?? "");
        if (accion === "update" && creador && creador !== actorId && t.estado !== estadoAntes && (t.estado === "resuelto" || t.estado === "cerrado")) {
          nuevas.push({
            userId: creador,
            tipo: "ticket",
            titulo: `${ticketLabel(t)} ${t.estado === "resuelto" ? "resuelto" : "cerrado"}`,
            cuerpo: String(t.titulo ?? ""),
            link: "/tareas",
            actorNombre,
          });
        }
      }
      await notificar(nuevas);
    }

    if (table === "tarea_comentarios" && accion === "insert") {
      for (const c of filas) {
        const t = await one<Record<string, unknown>>(`select id, numero, titulo, asignado_a, created_by, solicitante_id from tareas where id = $1`, [c.tarea_id]);
        if (!t) continue;
        const destinos = new Set([t.asignado_a, t.created_by, t.solicitante_id].filter(Boolean).map(String));
        destinos.delete(actorId);
        await notificar(
          [...destinos].map((userId) => ({
            userId,
            tipo: "comentario",
            titulo: `Nuevo comentario en ${ticketLabel(t)}`,
            cuerpo: String(c.contenido ?? "").slice(0, 140),
            link: "/tareas",
            actorNombre,
          })),
        );
      }
    }
  } catch (error) {
    console.error("Error al generar notificaciones", error);
  }
}

export type Alerta = { id: string; tipo: string; tono: "crit" | "warn" | "info"; titulo: string; cuerpo: string; link: string };

// Caché corta por usuario: la campanita las pide cada minuto en cada pestaña y cada cálculo son ~20 consultas.
const cacheAlertas = new Map<string, { hasta: number; alertas: Promise<Alerta[]> }>();

/** Alertas del área (se recalculan como mucho cada 30 s por usuario). */
export function alertasArea(userId: string): Promise<Alerta[]> {
  const ahora = Date.now();
  const c = cacheAlertas.get(userId);
  if (c && c.hasta > ahora) return c.alertas;
  const alertas = calcularAlertas(userId).catch((e) => {
    cacheAlertas.delete(userId);
    throw e;
  });
  if (cacheAlertas.size > 500) cacheAlertas.clear();
  cacheAlertas.set(userId, { hasta: ahora + 30_000, alertas });
  return alertas;
}

/** Alertas del área calculadas en el momento (no se guardan). */
async function calcularAlertas(userId: string): Promise<Alerta[]> {
  const alertas: Alerta[] = [];
  const seguro = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch {
      return null;
    }
  };

  const toners = await seguro(() => query<{ nombre: string; stock: number; stock_minimo: number }>(`select nombre, stock, stock_minimo from toner_modelos where stock <= stock_minimo order by stock asc limit 6`));
  if (toners?.rows.length) {
    alertas.push({
      id: "toners",
      tipo: "toner",
      tono: toners.rows.some((t) => t.stock === 0) ? "crit" : "warn",
      titulo: `${toners.rows.length} tóner${toners.rows.length === 1 ? "" : "s"} bajo el mínimo`,
      cuerpo: toners.rows.map((t) => `${t.nombre} (${t.stock})`).join(", "),
      link: "/toners",
    });
  }

  const paraLeer = await seguro(() =>
    query<{ title: string }>(
      `select d.title from wiki_docs d
         left join wiki_lecturas l on l.doc_id = d.id and l.user_id = $1
        where d.lectura_obligatoria
          and (d.obligatorio_roles is null or cardinality(d.obligatorio_roles) = 0
               or exists (select 1 from user_roles ur where ur.user_id = $1 and ur.role::text = any(d.obligatorio_roles)))
          and (l.version is null or l.version < d.version)
        order by d.title limit 8`,
      [userId],
    ),
  );
  if (paraLeer?.rows.length)
    alertas.push({
      id: "instructivos-leer",
      tipo: "doc",
      tono: "warn",
      titulo: `${paraLeer.rows.length} instructivo${paraLeer.rows.length === 1 ? "" : "s"} para leer`,
      cuerpo: paraLeer.rows.map((d) => d.title).join(", "),
      link: "/instructivos",
    });

  const claves = await seguro(() =>
    query<{ servicio: string }>(
      `select servicio from credenciales
        where responsable_id = $1
          and ((rotar_cada_dias is not null and coalesce(last_rotated_at, updated_at, created_at) < now() - rotar_cada_dias * interval '1 day')
            or (vence_el is not null and vence_el <= current_date + 15))
        order by servicio limit 8`,
      [userId],
    ),
  );
  if (claves?.rows.length)
    alertas.push({
      id: "claves-rotar",
      tipo: "clave",
      tono: "warn",
      titulo: `${claves.rows.length} clave${claves.rows.length === 1 ? "" : "s"} a tu cargo para cambiar o por vencer`,
      cuerpo: claves.rows.map((c) => c.servicio).join(", "),
      link: "/credenciales",
    });

  const esAdmin = await seguro(() => one<{ ok: boolean }>(`select exists(select 1 from user_roles where user_id = $1 and role = 'administrador') ok`, [userId]));
  if (esAdmin?.ok) {
    // Primera semana del mes: el reporte del mes anterior ya se puede presentar.
    const hoy = new Date();
    if (hoy.getDate() <= 7) {
      const mesAnterior = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
      alertas.push({
        id: `reporte-${hoy.getFullYear()}-${hoy.getMonth()}`,
        tipo: "doc",
        tono: "info",
        titulo: `Reporte de ${mesAnterior} listo`,
        cuerpo: "Tickets, compras, tóners, actualizaciones y horas extras del mes, en PDF.",
        link: "/configuracion?seccion=reportes",
      });
    }
    const intercambios = await seguro(() => one<{ n: number }>(`select count(*)::int n from guardia_intercambios where estado = 'pendiente'`));
    if (intercambios?.n)
      alertas.push({
        id: "intercambios",
        tipo: "guardia",
        tono: "info",
        titulo: `${intercambios.n} intercambio${intercambios.n === 1 ? "" : "s"} de guardia para aprobar`,
        cuerpo: "Pedidos entre compañeros esperando tu aprobación.",
        link: "/guardias",
      });
  }

  const versiones = await seguro(() =>
    query<{ sistema: string; version: string | null; dias: number }>(
      `select sistema, version, (current_date - coalesce(aviso_fecha, fecha))::int dias from sistema_actualizaciones
        where estado = 'pendiente' and coalesce(aviso_fecha, fecha) <= current_date - 2 order by fecha limit 5`,
    ),
  );
  if (versiones?.rows.length)
    alertas.push({
      id: "versiones",
      tipo: "actualizacion",
      tono: "warn",
      titulo: `${versiones.rows.length} versión${versiones.rows.length === 1 ? "" : "es"} sin subir hace más de 2 días`,
      cuerpo: versiones.rows.map((v) => `${v.sistema}${v.version ? ` v${v.version}` : ""} (${v.dias} d)`).join(", "),
      link: "/oficina?tab=actualizaciones",
    });

  const tonerDemorados = await seguro(() =>
    query<{ numero: number; proveedor: string | null }>(
      `select numero, proveedor from toner_pedidos
        where estado in ('enviado', 'confirmado', 'parcial') and fecha_estimada < current_date order by fecha_estimada limit 6`,
    ),
  );
  if (tonerDemorados?.rows.length)
    alertas.push({
      id: "toner-demorados",
      tipo: "toner",
      tono: "warn",
      titulo: `${tonerDemorados.rows.length} pedido${tonerDemorados.rows.length === 1 ? "" : "s"} de tóner demorado${tonerDemorados.rows.length === 1 ? "" : "s"}`,
      cuerpo: tonerDemorados.rows.map((p) => `PED-${p.numero}${p.proveedor ? ` (${p.proveedor})` : ""}`).join(", "),
      link: "/toners?tab=pedidos",
    });

  const mant = await seguro(() =>
    one<{ n: number; vencidos: number }>(
      `select count(*)::int n, count(*) filter (where mant_proximo < current_date)::int vencidos from inventario where mant_proximo is not null and mant_proximo <= current_date + 7`,
    ),
  );
  if (mant?.n)
    alertas.push({
      id: "mantenimiento",
      tipo: "activo",
      tono: mant.vencidos ? "warn" : "info",
      titulo: mant.vencidos ? `${mant.vencidos} mantenimiento${mant.vencidos === 1 ? "" : "s"} preventivo${mant.vencidos === 1 ? "" : "s"} vencido${mant.vencidos === 1 ? "" : "s"}` : `${mant.n} mantenimiento${mant.n === 1 ? "" : "s"} esta semana`,
      cuerpo: "Equipos con el preventivo programado.",
      link: "/inventario",
    });

  const vencidos = await seguro(() =>
    one<{ n: number }>(
      `select count(*)::int n from tareas where asignado_a = $1 and estado not in ('resuelto','cerrado','cancelado') and vence_el < current_date`,
      [userId],
    ),
  );
  if (vencidos?.n) alertas.push({ id: "vencidos", tipo: "ticket", tono: "crit", titulo: `${vencidos.n} ticket${vencidos.n === 1 ? "" : "s"} tuyo${vencidos.n === 1 ? "" : "s"} vencido${vencidos.n === 1 ? "" : "s"}`, cuerpo: "Pasaron su fecha límite.", link: "/tareas" });

  const sinAsignar = await seguro(() => one<{ n: number; criticos: number }>(`select count(*)::int n, count(*) filter (where prioridad in ('critica','alta'))::int criticos from tareas where asignado_a is null and estado not in ('resuelto','cerrado','cancelado')`));
  if (sinAsignar?.criticos) alertas.push({ id: "sin-asignar", tipo: "ticket", tono: "warn", titulo: `${sinAsignar.criticos} ticket${sinAsignar.criticos === 1 ? "" : "s"} urgente${sinAsignar.criticos === 1 ? "" : "s"} sin asignar`, cuerpo: `${sinAsignar.n} en total esperan a alguien.`, link: "/tareas" });

  // SLA por prioridad (mismas horas que en Tickets): sin tomar y sin resolver a tiempo.
  const fueraSla = await seguro(() =>
    one<{ sin_tomar: number; sin_resolver: number }>(
      `select count(*) filter (where asignado_a is null and created_at + (case prioridad when 'critica' then 1 when 'alta' then 4 when 'media' then 8 else 24 end) * interval '1 hour' < now())::int sin_tomar,
              count(*) filter (where asignado_a is not null and estado <> 'esperando' and created_at + (case prioridad when 'critica' then 4 when 'alta' then 24 when 'media' then 72 else 168 end) * interval '1 hour' < now())::int sin_resolver
         from tareas where estado not in ('resuelto','cerrado','cancelado')`,
    ),
  );
  if (fueraSla && fueraSla.sin_tomar + fueraSla.sin_resolver > 0) {
    const partes = [
      fueraSla.sin_tomar ? `${fueraSla.sin_tomar} sin tomar` : "",
      fueraSla.sin_resolver ? `${fueraSla.sin_resolver} sin resolver a tiempo` : "",
    ].filter(Boolean);
    alertas.push({ id: "sla", tipo: "ticket", tono: "crit", titulo: `${fueraSla.sin_tomar + fueraSla.sin_resolver} ticket${fueraSla.sin_tomar + fueraSla.sin_resolver === 1 ? "" : "s"} fuera de SLA`, cuerpo: partes.join(" · "), link: "/tareas" });
  }

  const reparaciones = await seguro(() => one<{ n: number }>(`select count(*)::int n from inventario_reparaciones where fecha_fin is null and fecha_inicio < current_date - 7`));
  if (reparaciones?.n) alertas.push({ id: "reparaciones", tipo: "activo", tono: "warn", titulo: `${reparaciones.n} reparación${reparaciones.n === 1 ? "" : "es"} abierta${reparaciones.n === 1 ? "" : "s"} hace más de 7 días`, cuerpo: "Revisá el estado con el servicio técnico.", link: "/inventario" });

  const garantias = await seguro(() => one<{ n: number }>(`select count(*)::int n from inventario where garantia_hasta between current_date and current_date + 30 and estado <> 'baja'`));
  if (garantias?.n) alertas.push({ id: "garantias", tipo: "activo", tono: "info", titulo: `${garantias.n} garantía${garantias.n === 1 ? "" : "s"} vence${garantias.n === 1 ? "" : "n"} este mes`, cuerpo: "Equipos con garantía en los próximos 30 días.", link: "/inventario" });

  const clavesViejas = await seguro(() =>
    one<{ n: number }>(
      `select count(*)::int n from oficina_contactos c
        where coalesce(c.secreto, '') <> '' and coalesce(c.vigente, true) and coalesce(c.activo, true)
          and coalesce((select max(h.created_at) from oficina_contactos_historial h where h.contacto_id = c.id and h.campo = 'secreto'), c.created_at)
              < now() - interval '6 months'`,
    ),
  );
  if (clavesViejas?.n) alertas.push({ id: "claves-viejas", tipo: "clave", tono: "info", titulo: `${clavesViejas.n} clave${clavesViejas.n === 1 ? "" : "s"} de la agenda sin cambiar hace más de 6 meses`, cuerpo: "Revisalas en Oficina → Agenda → Emails de la empresa.", link: "/oficina" });

  const revisar = await seguro(() => one<{ n: number }>(`select count(*)::int n from wiki_docs where review_by is not null and review_by <= current_date`));
  if (revisar?.n) alertas.push({ id: "instructivos-revisar", tipo: "doc", tono: "warn", titulo: `${revisar.n} instructivo${revisar.n === 1 ? "" : "s"} para revisar`, cuerpo: "Llegó la fecha de revisión: confirmá que siguen vigentes.", link: "/instructivos" });

  const instructivos = await seguro(() => one<{ n: number }>(`select count(*)::int n from wiki_docs d where not exists (select 1 from wiki_attachments a where a.doc_id = d.id)`));
  if (instructivos?.n) alertas.push({ id: "instructivos", tipo: "doc", tono: "info", titulo: `${instructivos.n} instructivo${instructivos.n === 1 ? "" : "s"} sin PDF`, cuerpo: "Cargá el documento para que se pueda consultar.", link: "/instructivos" });

  return alertas;
}
