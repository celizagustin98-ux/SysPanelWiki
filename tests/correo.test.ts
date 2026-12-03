import net from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error módulo JS del servidor, sin tipos
import { enviarCorreo } from "../scripts/correo.mjs";

/** Servidor SMTP de mentira: responde lo mínimo y guarda la conversación. */
let servidor: net.Server;
let puerto = 0;
const recibido: string[] = [];

beforeAll(async () => {
  servidor = net.createServer((s) => {
    let enDatos = false;
    let datos = "";
    s.write("220 prueba ESMTP\r\n");
    s.on("data", (b) => {
      const t = b.toString();
      if (enDatos) {
        datos += t;
        if (datos.includes("\r\n.\r\n")) {
          recibido.push(datos);
          enDatos = false;
          s.write("250 OK\r\n");
        }
        return;
      }
      for (const linea of t.split("\r\n").filter(Boolean)) {
        recibido.push(linea);
        if (linea.startsWith("EHLO")) s.write("250-prueba\r\n250 AUTH LOGIN\r\n");
        else if (linea === "AUTH LOGIN") s.write("334 VXNlcm5hbWU6\r\n");
        else if (recibido.at(-2) === "AUTH LOGIN") s.write("334 UGFzc3dvcmQ6\r\n");
        else if (recibido.at(-3) === "AUTH LOGIN") s.write("235 OK\r\n");
        else if (linea.startsWith("MAIL FROM") || linea.startsWith("RCPT TO")) s.write("250 OK\r\n");
        else if (linea === "DATA") {
          enDatos = true;
          datos = "";
          s.write("354 Enviá\r\n");
        } else if (linea === "QUIT") s.end("221 Chau\r\n");
      }
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", () => ok()));
  puerto = (servidor.address() as net.AddressInfo).port;
});
afterAll(() => servidor.close());

describe("envío de correo (SMTP)", () => {
  it("se autentica y manda el mail con asunto con acentos y los destinatarios válidos", async () => {
    const r = await enviarCorreo(
      { host: "127.0.0.1", puerto, usuario: "u@x.com", clave: "secreta", remitente: "Sistemas <u@x.com>" },
      { para: "a@x.com, no-es-mail, b@x.com", asunto: "Informe de diciembre", html: "<p>Hola</p>", texto: "Hola" },
    );
    expect(r).toEqual({ ok: true, destinos: 2 });
    expect(recibido).toContain("MAIL FROM:<u@x.com>");
    expect(recibido).toContain("RCPT TO:<a@x.com>");
    expect(recibido).toContain("RCPT TO:<b@x.com>");
    const mail = recibido.find((x) => x.includes("Subject:")) ?? "";
    expect(mail).toContain("Subject: Informe de diciembre");
    expect(mail).toContain("multipart/alternative");
  });

  it("rechaza si no hay destinatarios válidos", async () => {
    await expect(enviarCorreo({ host: "127.0.0.1", puerto }, { para: "nadie", asunto: "x", html: "x" })).rejects.toThrow(/destinatarios/);
  });
});
