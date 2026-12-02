#!/usr/bin/env node
// Vuelve a cifrar con SECRETS_ENCRYPTION_KEY los secretos guardados con la clave provisoria
// (la que se deriva de DATABASE_URL). Es idempotente: lo que ya está con la clave buena no se toca.
// El servidor también lo hace solo al arrancar; este script queda para usarlo a mano.
//
//   DATABASE_URL=... SECRETS_ENCRYPTION_KEY=... node scripts/recifrar-secretos.mjs
import pg from "pg";
import { recifrarSecretos } from "./clave-cifrado.mjs";

if (String(process.env.SECRETS_ENCRYPTION_KEY || "").trim().length < 16) {
  console.error("SECRETS_ENCRYPTION_KEY falta o es demasiado corta: no se recifra nada.");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
});

try {
  const { cambiados, fallidos } = await recifrarSecretos((sql, params) => pool.query(sql, params));
  console.log(
    `Secretos recifrados: ${cambiados}${fallidos ? ` · no se pudieron leer: ${fallidos}` : ""}`,
  );
} finally {
  await pool.end();
}
