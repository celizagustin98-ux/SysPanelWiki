// ─────────────────────────────────────────────────────────────────────────
// Recordatorios periódicos personales.
//
// Cada 5 minutos (de 7 a 22 h) revisa lo pendiente de cada persona y le deja una notificación
// (campanita + push en el celular). Los importantes salen también por Telegram privado a quien
// vinculó su cuenta. Cada recordatorio tiene una clave en `recordatorios_enviados`: no se repite.
//
//   · Ticket asignado sin empezar hace 2 h  → al asignado (una vez por ticket).
//   · Resumen personal a las 8 (días hábiles): tickets, vencidos, sin empezar y guardia.
//   · Tickets vencidos hace más de un día   → a los administradores, una vez por día (9 h).
//   · Guardia: el día anterior, el mismo día a la tarde, el resumen de la semana (lunes)
//     y al día siguiente, el recordatorio de cargar las horas extras.
// ─────────────────────────────────────────────────────────────────────────

const CADA_MS = 5 * 60_000;
const ABIERTO = `estado not in ('resuelto', 'cerrado', 'cancelado')`;

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hhmm = (d) => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
const diaLargo = (d) => d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric" });
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Palabras de un nombre sin acentos, para reconocer "CELIZ AGUSTIN" = "Agustín Celiz". */
const palabras = (t) =>
  new Set(
    String(t ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((w) => w.length > 1),
  );

export function iniciarRecordatorios({ one, query }) {
  let ocupado = false;

  /** Marca la clave como enviada; true si es la primera vez. */
  async function primeraVez(clave, userId) {
    const r = await query(`insert into recordatorios_enviados (clave, user_id) values ($1, $2) on conflict (clave) do nothing returning clave`, [clave, userId ?? null]);
    return r.rows.length > 0;
  }

  /** Notificación en el sistema (y push); opcionalmente copia por Telegram privado. */
  async function avisar(userId, { tipo, titulo, cuerpo, link }, { telegram = false, clave } = {}) {
    await query(`insert into notificaciones (user_id, tipo, titulo, cuerpo, link, actor_nombre) values ($1, $2, $3, $4, $5, 'Recordatorio')`, [
      userId,
      tipo,
      titulo,
      cuerpo ?? null,
      link ?? null,
    ]);
    if (!telegram) return;
    const v = await one(`select telegram_id from telegram_vinculos where user_id = $1 and avisos_personales`, [userId]).catch(() => null);
    if (!v?.telegram_id) return;
    // Queda en la cola del Bot Sistema: lo manda dentro de su horario (si el bot está configurado).
    const html = `🔔 <b>${esc(titulo)}</b>${cuerpo ? `\n\n${esc(cuerpo)}` : ""}`;
    await query(
      `insert into bot_envios (clave, evento, texto, destino, html, pendiente) values ($1, 'recordatorio', $2, $3, $4, true) on conflict (clave) do nothing`,
      [`rec:${clave ?? `${userId}:${Date.now()}`}`, `${titulo}${cuerpo ? ` · ${cuerpo}` : ""}`.slice(0, 500), v.telegram_id, html],
    ).catch(() => null);
  }

  // ── Guardias de cada usuario ──
  async function mapaOperarios() {
    const fijos = new Map(
      (await query(`select upper(nombre) nombre, user_id from guardia_operarios where user_id is not null`).catch(() => ({ rows: [] }))).rows.map((r) => [r.nombre, r.user_id]),
    );
    const perfiles = (await query(`select id, full_name from profiles`).catch(() => ({ rows: [] }))).rows.map((p) => ({ id: p.id, w: palabras(p.full_name) }));
    const cache = new Map();
    return (nombre) => {
      const k = String(nombre ?? "").toUpperCase();
      if (cache.has(k)) return cache.get(k);
      let uid = fijos.get(k) ?? null;
      if (!uid) {
        const buscadas = palabras(nombre);
        if (buscadas.size >= 2) {
          const c = perfiles.filter((p) => [...buscadas].every((x) => p.w.has(x)) || (p.w.size > 1 && [...p.w].every((x) => buscadas.has(x))));
          uid = c.length === 1 ? c[0].id : null;
        }
      }
      cache.set(k, uid);
      return uid;
    };
  }

  async function guardiasCercanas() {
    const filas = (
      await query(
        `select id, operador_id, operador_nombre, desde, hasta from guardias
          where hasta > now() - interval '1 day' and desde < now() + interval '8 days'
            and coalesce(notas, '') not ilike '%vacacion%'
          order by desde`,
      ).catch(() => ({ rows: [] }))
    ).rows;
    const deQuien = await mapaOperarios();
    return filas.map((g) => ({ ...g, desde: new Date(g.desde), hasta: new Date(g.hasta), uid: g.operador_id || deQuien(g.operador_nombre) })).filter((g) => g.uid);
  }

  // ── Reglas ──
  async function ticketsSinEmpezar() {
    const filas = (
      await query(
        `select id, numero, titulo, asignado_a from tareas
          where estado = 'asignado' and asignado_a is not null
            and updated_at < now() - interval '2 hours' and updated_at > now() - interval '7 days'`,
      )
    ).rows;
    const porUsuario = new Map();
    for (const t of filas) {
      if (!(await primeraVez(`sintomar:${t.id}`, t.asignado_a))) continue;
      porUsuario.set(t.asignado_a, [...(porUsuario.get(t.asignado_a) ?? []), t]);
    }
    for (const [uid, ts] of porUsuario) {
      const titulo = ts.length === 1 ? `Ticket${ts[0].numero ? ` #${ts[0].numero}` : ""} sin empezar` : `${ts.length} tickets asignados sin empezar`;
      const cuerpo = ts.length === 1 ? `${ts[0].titulo} · Te lo asignaron hace más de 2 horas.` : ts.slice(0, 5).map((t) => `${t.numero ? `#${t.numero} ` : ""}${t.titulo}`).join(" · ");
      await avisar(uid, { tipo: "ticket", titulo, cuerpo, link: "/tareas" }, { telegram: true, clave: `sintomar:${ts.map((t) => t.id).join(",").slice(0, 120)}` });
    }
  }

  async function resumenPersonal(ahora, guardias) {
    const dia = iso(ahora);
    const tickets = (
      await query(
        `select asignado_a uid, count(*)::int abiertos,
                count(*) filter (where vence_el < current_date)::int vencidos,
                count(*) filter (where vence_el = current_date)::int hoy,
                count(*) filter (where estado = 'asignado')::int sin_empezar
           from tareas where asignado_a is not null and ${ABIERTO} group by asignado_a`,
      )
    ).rows;
    const porUsuario = new Map(tickets.map((t) => [t.uid, { t }]));
    const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
    for (const g of guardias) {
      const cuando = iso(g.desde) === dia ? "hoy" : iso(g.desde) === iso(manana) ? "mañana" : null;
      if (!cuando || (g.desde <= ahora && g.hasta <= ahora)) continue;
      const e = porUsuario.get(g.uid) ?? {};
      if (!e.g) porUsuario.set(g.uid, { ...e, g: { cuando, g } });
    }
    for (const [uid, { t, g }] of porUsuario) {
      if (!(await primeraVez(`resumen:${uid}:${dia}`, uid))) continue;
      const partes = [];
      if (t?.abiertos) {
        const extra = [t.vencidos && `${t.vencidos} vencido${t.vencidos === 1 ? "" : "s"}`, t.hoy && `${t.hoy} vence${t.hoy === 1 ? "" : "n"} hoy`, t.sin_empezar && `${t.sin_empezar} sin empezar`].filter(Boolean);
        partes.push(`${plural(t.abiertos, "ticket asignado", "tickets asignados")}${extra.length ? ` (${extra.join(", ")})` : ""}`);
      }
      if (g) partes.push(`Guardia ${g.cuando} de ${hhmm(g.g.desde)} a ${hhmm(g.g.hasta)}`);
      if (!partes.length) continue;
      await avisar(uid, { tipo: t?.vencidos ? "ticket" : g ? "guardia" : "ticket", titulo: "☀️ Tu día", cuerpo: partes.join(" · "), link: "/dashboard" }, { telegram: true, clave: `resumen:${uid}:${dia}` });
    }
  }

  async function escalarVencidos(ahora) {
    const dia = iso(ahora);
    const vencidos = (
      await query(
        `select t.numero, t.titulo, coalesce(p.full_name, 'sin nombre') asignado, (current_date - t.vence_el)::int dias
           from tareas t left join profiles p on p.id = t.asignado_a
          where t.asignado_a is not null and t.${ABIERTO} and t.vence_el < current_date - 1
          order by t.vence_el limit 6`,
      )
    ).rows;
    if (!vencidos.length) return;
    const total = (await one(`select count(*)::int n from tareas where asignado_a is not null and ${ABIERTO} and vence_el < current_date - 1`))?.n ?? vencidos.length;
    const admins = (await query(`select distinct user_id from user_roles where role = 'administrador'`)).rows.map((r) => r.user_id);
    const cuerpo = vencidos
      .slice(0, 6)
      .map((v) => `${v.numero ? `#${v.numero} ` : ""}${v.asignado} (${v.dias} d)`)
      .join(" · ");
    for (const uid of admins) {
      if (!(await primeraVez(`escala:${uid}:${dia}`, uid))) continue;
      await avisar(
        uid,
        { tipo: "ticket", titulo: `${plural(total, "ticket vencido", "tickets vencidos")} hace más de un día`, cuerpo, link: "/tareas" },
        { telegram: true, clave: `escala:${uid}:${dia}` },
      );
    }
  }

  async function recordatoriosGuardia(ahora, guardias) {
    const hoy = iso(ahora);
    const manana = iso(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1));
    const h = ahora.getHours();
    for (const g of guardias) {
      const horario = `${hhmm(g.desde)} a ${hhmm(g.hasta)}`;
      // El día anterior, desde el mediodía.
      if (iso(g.desde) === manana && h >= 12 && (await primeraVez(`g-man:${g.id}`, g.uid)))
        await avisar(g.uid, { tipo: "guardia", titulo: "🌙 Mañana estás de guardia", cuerpo: `${diaLargo(g.desde)}, de ${horario}.`, link: "/guardias" });
      // El mismo día, desde las 17 (si todavía no empezó).
      if (iso(g.desde) === hoy && h >= 17 && ahora < g.desde && (await primeraVez(`g-hoy:${g.id}`, g.uid)))
        await avisar(g.uid, { tipo: "guardia", titulo: "🌙 Hoy estás de guardia", cuerpo: `Empieza a las ${hhmm(g.desde)} y termina a las ${hhmm(g.hasta)}.`, link: "/guardias" });
      // Al terminar, desde las 9: cargar las horas extras si no hay ninguna de esa guardia.
      if (iso(g.hasta) === hoy && ahora > g.hasta && h >= 9) {
        const cargadas = await one(
          `select 1 from guardia_horas_extras where fecha between $1::date and $2::date and upper(operador_nombre) = upper($3) limit 1`,
          [iso(g.desde), iso(g.hasta), g.operador_nombre],
        ).catch(() => null);
        if (!cargadas && (await primeraVez(`g-horas:${g.id}`, g.uid)))
          await avisar(
            g.uid,
            { tipo: "guardia", titulo: "¿Hiciste horas extras en la guardia?", cuerpo: "Si te llamaron o tuviste que ir, cargalas ahora que lo tenés fresco.", link: "/guardias?tab=horarios" },
            { telegram: true, clave: `g-horas:${g.id}` },
          );
      }
    }
    // Los lunes desde las 8: las guardias de la semana.
    if (ahora.getDay() === 1 && h >= 8) {
      const domingo = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 7);
      const semana = new Map();
      for (const g of guardias) if (g.desde >= new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()) && g.desde < domingo) semana.set(g.uid, [...(semana.get(g.uid) ?? []), g]);
      for (const [uid, gs] of semana) {
        if (!(await primeraVez(`g-sem:${uid}:${hoy}`, uid))) continue;
        await avisar(
          uid,
          { tipo: "guardia", titulo: `Esta semana tenés ${plural(gs.length, "guardia", "guardias")}`, cuerpo: gs.map((g) => `${diaLargo(g.desde)} ${hhmm(g.desde)}`).join(" · "), link: "/guardias" },
          { telegram: true, clave: `g-sem:${uid}:${hoy}` },
        );
      }
    }
  }

  async function revisar() {
    if (ocupado) return;
    const ahora = new Date();
    const h = ahora.getHours();
    if (h < 7 || h >= 22) return;
    ocupado = true;
    const habil = ahora.getDay() !== 0 && ahora.getDay() !== 6;
    const paso = async (nombre, fn) => {
      try {
        await fn();
      } catch (e) {
        console.error(`[recordatorios] ${nombre}:`, e.message);
      }
    };
    try {
      const guardias = await guardiasCercanas();
      await paso("guardias", () => recordatoriosGuardia(ahora, guardias));
      await paso("sin empezar", () => ticketsSinEmpezar());
      if (habil && h >= 8 && h < 12) await paso("resumen", () => resumenPersonal(ahora, guardias));
      if (habil && h >= 9 && h < 13) await paso("vencidos", () => escalarVencidos(ahora));
    } finally {
      ocupado = false;
    }
  }

  setTimeout(() => void revisar(), 60_000).unref();
  setInterval(() => void revisar(), CADA_MS).unref();
}
