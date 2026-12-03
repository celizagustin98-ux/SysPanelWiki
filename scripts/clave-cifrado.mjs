// Clave de cifrado de las credenciales (SECRETS_ENCRYPTION_KEY).
//
// Si la instalación no la configuró, se genera una propia la primera vez y se guarda en un archivo
// privado dentro del almacenamiento (que en Docker es un volumen y en el servidor no se borra al actualizar).
// Ese archivo NUNCA entra en los respaldos: la clave tiene que guardarse aparte, fuera del servidor.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const PREFIX = "enc:v1";
/** Carpeta privada del sistema dentro del almacenamiento (no se sirve por web ni entra en los respaldos). */
export const DIR_SISTEMA = resolve(process.env.FILE_STORAGE_DIR || "storage", ".sistema");
export const ARCHIVO_CLAVE = resolve(
  process.env.SECRETS_KEY_FILE || join(DIR_SISTEMA, "clave-cifrado.key"),
);
const ARCHIVO_CONFIRMADA = join(DIR_SISTEMA, "clave-confirmada.json");

let info = { origen: "provisoria", generadaEn: null, error: null };

/**
 * Deja SECRETS_ENCRYPTION_KEY lista antes de atender pedidos.
 * origen: "variable" (la configuró el administrador) · "archivo" (generada antes) · "generada" (recién ahora) · "provisoria".
 */
export function asegurarClave() {
  const env = String(process.env.SECRETS_ENCRYPTION_KEY || "").trim();
  if (env.length >= 16) {
    info = { origen: "variable", generadaEn: null, error: null };
    return info;
  }
  if (process.env.SECRETS_KEY_AUTO === "false") return info;
  try {
    if (existsSync(ARCHIVO_CLAVE)) {
      const guardada = readFileSync(ARCHIVO_CLAVE, "utf8").trim();
      if (guardada.length >= 32) {
        process.env.SECRETS_ENCRYPTION_KEY = guardada;
        info = { origen: "archivo", generadaEn: null, error: null };
        return info;
      }
    }
    mkdirSync(dirname(ARCHIVO_CLAVE), { recursive: true, mode: 0o700 });
    const nueva = randomBytes(48).toString("base64");
    // "wx": si otro proceso la creó recién, no se pisa.
    writeFileSync(ARCHIVO_CLAVE, `${nueva}\n`, { mode: 0o600, flag: "wx" });
    process.env.SECRETS_ENCRYPTION_KEY = nueva;
    info = { origen: "generada", generadaEn: new Date().toISOString(), error: null };
    console.warn(
      `[seguridad] Se generó una clave de cifrado propia en ${ARCHIVO_CLAVE}. Descargá una copia desde Configuración → Salud y respaldos y guardala fuera del servidor.`,
    );
  } catch (e) {
    info = {
      origen: "provisoria",
      generadaEn: null,
      error: e instanceof Error ? e.message : String(e),
    };
    console.error("[seguridad] No se pudo preparar la clave de cifrado:", info.error);
  }
  return info;
}

const clavePropia = () => String(process.env.SECRETS_ENCRYPTION_KEY || "").trim();
const claveDerivada = () =>
  createHash("sha256")
    .update(`syswiki-secrets:${process.env.DATABASE_URL || "syswiki-dev-insecure-key"}`)
    .digest();

/** Huella corta de la clave: sirve para comprobar que una copia es la misma clave (no permite reconstruirla). */
export function huellaClave() {
  const k = clavePropia();
  const base = k.length >= 16 ? `clave:${k}` : `derivada:${process.env.DATABASE_URL || ""}`;
  return createHash("sha256").update(base).digest("hex").slice(0, 12);
}

function leerConfirmacion() {
  try {
    return JSON.parse(readFileSync(ARCHIVO_CONFIRMADA, "utf8"));
  } catch {
    return null;
  }
}

export function estadoClave() {
  const k = clavePropia();
  const huella = huellaClave();
  const conf = leerConfirmacion();
  return {
    origen:
      k.length >= 16 ? (info.origen === "provisoria" ? "variable" : info.origen) : "provisoria",
    corta: k.length >= 16 && k.length < 32,
    generadaEn: info.generadaEn,
    error: info.error,
    huella,
    archivo: info.origen === "archivo" || info.origen === "generada" ? ARCHIVO_CLAVE : null,
    // La confirmación vale para esta clave: si cambia, hay que volver a guardar la copia.
    confirmada:
      conf && conf.huella === huella ? { fecha: conf.fecha, usuario: conf.usuario } : null,
  };
}

export function confirmarCopiaClave(usuario) {
  mkdirSync(DIR_SISTEMA, { recursive: true, mode: 0o700 });
  writeFileSync(
    ARCHIVO_CONFIRMADA,
    JSON.stringify({ huella: huellaClave(), fecha: new Date().toISOString(), usuario }),
    {
      mode: 0o600,
    },
  );
}

/** Texto del archivo de copia que descarga el administrador. */
export function textoCopiaClave(nombreSistema = "Nodara") {
  const k = clavePropia();
  if (k.length < 16) throw new Error("Todavía no hay una clave propia configurada.");
  return [
    `# Clave de cifrado de ${nombreSistema}`,
    `# Descargada el ${new Date().toLocaleString("es-AR")} · huella ${huellaClave()}`,
    "#",
    "# Guardala FUERA del servidor (pendrive, gestor de contraseñas o caja fuerte) y NO junto a los respaldos.",
    "# Sin esta clave, las contraseñas guardadas en Credenciales no se pueden leer, aunque tengas el respaldo.",
    "# Para usarla en otro servidor: agregá esta línea al archivo de entorno del servicio y reiniciá.",
    "",
    `SECRETS_ENCRYPTION_KEY=${k}`,
    "",
  ].join("\n");
}

// ── Recifrado: pasa a la clave propia lo que quedó guardado con la clave provisoria (o en texto plano). ──
const COLUMNAS = [
  { tabla: "credenciales", columnas: ["secreto"] },
  { tabla: "credenciales_historial", columnas: ["secreto_anterior"] },
  { tabla: "oficina_contactos", columnas: ["secreto"] },
  { tabla: "oficina_contactos_historial", columnas: ["antes", "despues"], donde: "cifrado" },
];

function descifrar(valor, clave) {
  const [, , iv, tag, datos] = valor.split(":");
  const d = createDecipheriv("aes-256-gcm", clave, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(datos, "base64url")), d.final()]).toString("utf8");
}

function cifrar(texto, clave) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave, iv);
  const datos = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return `${PREFIX}:${iv.toString("base64url")}:${c.getAuthTag().toString("base64url")}:${datos.toString("base64url")}`;
}

/** Idempotente: lo que ya está con la clave propia no se toca. Devuelve { cambiados, fallidos }. */
export async function recifrarSecretos(query) {
  const raw = clavePropia();
  if (raw.length < 16) return { cambiados: 0, fallidos: 0 };
  const nueva = createHash("sha256").update(raw).digest();
  const vieja = claveDerivada();
  const recifrar = (valor) => {
    if (typeof valor !== "string" || !valor) return null;
    if (!valor.startsWith(`${PREFIX}:`)) return cifrar(valor, nueva);
    try {
      descifrar(valor, nueva);
      return null;
    } catch {
      return cifrar(descifrar(valor, vieja), nueva);
    }
  };
  let cambiados = 0;
  let fallidos = 0;
  for (const { tabla, columnas, donde } of COLUMNAS) {
    const existe = await query(`select to_regclass($1) as t`, [tabla]);
    if (!existe.rows[0]?.t) continue;
    const { rows } = await query(
      `select id, ${columnas.join(", ")} from ${tabla}${donde ? ` where ${donde}` : ""}`,
    );
    for (const fila of rows) {
      for (const col of columnas) {
        try {
          const nuevo = recifrar(fila[col]);
          if (nuevo === null) continue;
          await query(`update ${tabla} set ${col} = $1 where id = $2`, [nuevo, fila.id]);
          cambiados += 1;
        } catch {
          fallidos += 1;
        }
      }
    }
  }
  return { cambiados, fallidos };
}

/** Cifra un texto con la clave propia (o la provisoria si todavía no hay). Mismo formato que las credenciales. */
export function cifrarTexto(texto) {
  if (!texto) return "";
  const raw = clavePropia();
  return cifrar(String(texto), raw.length >= 16 ? createHash("sha256").update(raw).digest() : claveDerivada());
}

/** Descifra un texto guardado con cifrarTexto (o lo devuelve tal cual si no estaba cifrado). */
export function descifrarTexto(valor) {
  if (!valor || !String(valor).startsWith(`${PREFIX}:`)) return String(valor || "");
  const raw = clavePropia();
  for (const k of [raw.length >= 16 ? createHash("sha256").update(raw).digest() : null, claveDerivada()].filter(Boolean)) {
    try {
      return descifrar(String(valor), k);
    } catch {
      /* probar con la otra clave */
    }
  }
  throw new Error("No se pudo descifrar (¿cambió la clave de cifrado?)");
}
