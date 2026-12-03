// Envío de correo por SMTP sin dependencias: TLS directo (puerto 465) o STARTTLS (587/25), con AUTH LOGIN.
// Lo usa el informe mensual. La configuración se guarda en Configuración → Reportes → Informe mensual.
import { randomBytes } from "node:crypto";
import net from "node:net";
import tls from "node:tls";

/** Conversación SMTP: manda una línea y espera el código esperado (o tira el error del servidor). */
function sesion(socket) {
  let buffer = "";
  let espera = null;
  const alLlegar = () => {
    // Respuesta completa: la última línea tiene "NNN " (sin guion).
    const lineas = buffer.split("\r\n").filter(Boolean);
    const ultima = lineas[lineas.length - 1];
    if (!espera || !ultima || !/^\d{3} /.test(ultima)) return;
    const r = { codigo: Number(ultima.slice(0, 3)), texto: lineas.join("\n") };
    buffer = "";
    const e = espera;
    espera = null;
    e(r);
  };
  const conectar = (s) => {
    s.setEncoding("utf8");
    s.on("data", (d) => {
      buffer += d;
      alLlegar();
    });
  };
  conectar(socket);
  const leer = () => new Promise((ok) => ((espera = ok), alLlegar()));
  const pedir = async (linea, esperado) => {
    if (linea !== null) socket.write(`${linea}\r\n`);
    const r = await leer();
    if (!esperado.includes(r.codigo))
      throw new Error(`El servidor de correo respondió: ${r.texto.split("\n").pop()}`);
    return r;
  };
  return { pedir, conectar, cambiar: (s) => ((socket = s), conectar(s)) };
}

const b64 = (t) => Buffer.from(t, "utf8").toString("base64");
const encabezado = (t) => (/^[\x20-\x7e]*$/.test(t) ? t : `=?UTF-8?B?${b64(t)}?=`);

/**
 * Envía un correo HTML (con versión de texto). cfg: { host, puerto, usuario, clave, remitente, tls? }
 * para: lista de direcciones.
 */
export async function enviarCorreo(cfg, { para, asunto, html, texto }) {
  const puerto = Number(cfg.puerto) || 587;
  const directo = puerto === 465;
  const destinos = (Array.isArray(para) ? para : String(para).split(/[,;\s]+/))
    .map((x) => x.trim())
    .filter((x) => /.+@.+\..+/.test(x));
  if (!cfg.host) throw new Error("Falta el servidor SMTP");
  if (!destinos.length) throw new Error("No hay destinatarios válidos");
  const remitente = cfg.remitente || cfg.usuario;
  let socket = await new Promise((ok, falla) => {
    const s = directo
      ? tls.connect({ host: cfg.host, port: puerto, servername: cfg.host }, () => ok(s))
      : net.connect({ host: cfg.host, port: puerto }, () => ok(s));
    s.setTimeout(20_000, () => s.destroy(new Error("El servidor de correo no responde")));
    s.on("error", falla);
  });
  const smtp = sesion(socket);
  try {
    await smtp.pedir(null, [220]);
    let ehlo = await smtp.pedir(`EHLO nodara`, [250]);
    if (!directo && /STARTTLS/i.test(ehlo.texto)) {
      await smtp.pedir("STARTTLS", [220]);
      socket = await new Promise((ok, falla) => {
        const s = tls.connect({ socket, servername: cfg.host }, () => ok(s));
        s.on("error", falla);
      });
      smtp.cambiar(socket);
      ehlo = await smtp.pedir(`EHLO nodara`, [250]);
    }
    if (cfg.usuario) {
      await smtp.pedir("AUTH LOGIN", [334]);
      await smtp.pedir(b64(cfg.usuario), [334]);
      await smtp.pedir(b64(cfg.clave || ""), [235]);
    }
    await smtp.pedir(`MAIL FROM:<${String(remitente).replace(/.*<|>.*/g, "")}>`, [250]);
    for (const d of destinos) await smtp.pedir(`RCPT TO:<${d}>`, [250, 251]);
    await smtp.pedir("DATA", [354]);
    const limite = `nodara-${randomBytes(8).toString("hex")}`;
    const cuerpo = [
      `From: ${remitente}`,
      `To: ${destinos.join(", ")}`,
      `Subject: ${encabezado(asunto)}`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${limite}"`,
      "",
      `--${limite}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      b64(texto || "").replace(/.{76}/g, "$&\r\n"),
      `--${limite}`,
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      b64(html).replace(/.{76}/g, "$&\r\n"),
      `--${limite}--`,
      ".",
    ].join("\r\n");
    await smtp.pedir(cuerpo, [250]);
    await smtp.pedir("QUIT", [221]).catch(() => {});
    return { ok: true, destinos: destinos.length };
  } finally {
    socket.end();
  }
}
