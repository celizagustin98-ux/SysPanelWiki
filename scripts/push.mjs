// ─────────────────────────────────────────────────────────────────────────
// Notificaciones push (navegador / celular).
//
// Toda notificación nueva (tabla `notificaciones`, venga de donde venga) se manda a los
// dispositivos donde su usuario activó las notificaciones. Las claves VAPID se generan
// solas la primera vez y se guardan en `ajustes` (la privada, cifrada).
// ─────────────────────────────────────────────────────────────────────────
import webpush from "web-push";
import { cifrarTexto, descifrarTexto } from "./clave-cifrado.mjs";

const CADA_MS = 10_000;

export function iniciarPush({ one, query }) {
  let listo = false;
  let ocupado = false;

  async function prepararClaves() {
    let fila = await one(`select valor from ajustes where clave = 'push_vapid'`).catch(() => null);
    if (!fila?.valor?.publica) {
      const k = webpush.generateVAPIDKeys();
      await query(
        `insert into ajustes (clave, valor, updated_at) values ('push_vapid', $1, now())
         on conflict (clave) do nothing`,
        [{ publica: k.publicKey, privada: cifrarTexto(k.privateKey) }],
      );
      fila = await one(`select valor from ajustes where clave = 'push_vapid'`);
      console.log("[push] claves generadas");
    }
    let privada;
    try {
      privada = descifrarTexto(fila.valor.privada);
    } catch {
      // Cambió la clave de cifrado: se generan claves nuevas y cada uno vuelve a activar las notificaciones.
      console.warn("[push] no se pudo leer la clave guardada: se generan claves nuevas");
      await query(`delete from push_suscripciones`);
      await query(`delete from ajustes where clave = 'push_vapid'`);
      return prepararClaves();
    }
    const contacto = process.env.PUSH_CONTACTO || "mailto:nodara@localhost";
    webpush.setVapidDetails(contacto, fila.valor.publica, privada);
    listo = true;
  }

  async function enviarPendientes() {
    if (ocupado) return;
    ocupado = true;
    try {
      if (!listo) await prepararClaves();
      // Se marcan antes de mandar: si algo falla no se repiten avisos viejos.
      const nuevas = (
        await query(
          `update notificaciones set push_at = now()
            where id in (select id from notificaciones where push_at is null order by created_at limit 50)
            returning id, user_id, tipo, titulo, cuerpo, link, created_at`,
        )
      ).rows.filter((n) => Date.now() - new Date(n.created_at).getTime() < 30 * 60_000);
      if (!nuevas.length) return;
      const usuarios = [...new Set(nuevas.map((n) => n.user_id))];
      const subs = (
        await query(`select id, user_id, endpoint, p256dh, auth from push_suscripciones where user_id = any($1::uuid[])`, [usuarios])
      ).rows;
      if (!subs.length) return;
      const noLeidas = new Map(
        (
          await query(`select user_id, count(*)::int n from notificaciones where not leida and user_id = any($1::uuid[]) group by user_id`, [usuarios])
        ).rows.map((r) => [r.user_id, r.n]),
      );
      for (const n of nuevas) {
        const payload = JSON.stringify({
          titulo: n.titulo,
          cuerpo: n.cuerpo ?? "",
          link: n.link || "/dashboard",
          tag: n.id,
          tipo: n.tipo,
          sinLeer: noLeidas.get(n.user_id) ?? 1,
        });
        for (const s of subs.filter((x) => x.user_id === n.user_id)) {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
              TTL: 12 * 3600,
              urgency: n.tipo === "ticket" || n.tipo === "guardia" ? "high" : "normal",
            });
            await query(`update push_suscripciones set ultimo_ok = now() where id = $1`, [s.id]);
          } catch (e) {
            // 404/410: el dispositivo se dio de baja (desinstaló, borró datos o venció): se quita.
            if (e?.statusCode === 404 || e?.statusCode === 410) await query(`delete from push_suscripciones where id = $1`, [s.id]);
            else console.error("[push]", e?.statusCode ?? "", String(e?.body || e?.message || e).slice(0, 200));
          }
        }
      }
    } catch (e) {
      console.error("[push]", e.message);
    } finally {
      ocupado = false;
    }
  }

  setTimeout(() => void enviarPendientes(), 5_000).unref();
  setInterval(() => void enviarPendientes(), CADA_MS).unref();
}
