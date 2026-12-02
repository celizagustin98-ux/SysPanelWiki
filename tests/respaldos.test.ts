import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
// @ts-expect-error módulo JS del servidor, sin tipos
import { ajustarVolcado } from "../scripts/respaldos.mjs";

/** Pasa el texto por el ajuste en pedazos chicos (como llega desde el .gz) y devuelve el resultado. */
async function ajustar(texto: string, pedazo = 7) {
  const partes: string[] = [];
  for (let i = 0; i < texto.length; i += pedazo) partes.push(texto.slice(i, i + pedazo));
  let salida = "";
  for await (const c of Readable.from(partes).pipe(ajustarVolcado())) salida += c.toString();
  return salida;
}

describe("ajuste del volcado para restaurar", () => {
  it("no vuelve a borrar ni a crear el esquema public (ya se hace antes, en la misma transacción)", async () => {
    const r = await ajustar("DROP SCHEMA IF EXISTS public;\nCREATE SCHEMA public;\nCREATE TABLE public.t (id int);\n");
    expect(r).not.toContain("DROP SCHEMA");
    expect(r).toContain("CREATE SCHEMA IF NOT EXISTS public;");
    expect(r).toContain("CREATE TABLE public.t (id int);");
  });

  it("saltea transaction_timeout (pg_dump 17 sobre un servidor más viejo)", async () => {
    const r = await ajustar("SET statement_timeout = 0;\nSET transaction_timeout = 0;\nSET lock_timeout = 0;\n");
    expect(r).toBe("SET statement_timeout = 0;\nSET lock_timeout = 0;\n");
  });

  it("respeta líneas cortadas entre pedazos y la última sin salto de línea", async () => {
    const texto = "COPY public.t (id) FROM stdin;\n1\n2\n\\.\n-- PostgreSQL database dump complete";
    expect(await ajustar(texto, 3)).toBe(`${texto}\n`);
  });
});
