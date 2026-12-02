// Respaldos de la base (pg_dump) y de los archivos adjuntos, con verificación, copia a otra carpeta,
// subida de un respaldo de otro servidor y restauración guiada.
// Lo usa scripts/serve.mjs (Configuración → Salud y respaldos) y el bot (avisa si falla).
//
// Cada respaldo son hasta tres archivos con la misma marca de tiempo:
//   nodara-AAAAMMDD-HHMMSS.sql.gz            la base (con DROP … IF EXISTS para poder restaurar)
//   nodara-AAAAMMDD-HHMMSS.archivos.tar.gz   los adjuntos (PDFs, fotos…), sin la carpeta privada .sistema
//   nodara-AAAAMMDD-HHMMSS.json              datos: motivo, verificado, tamaños, versión, huella de la clave
import { spawn } from "node:child_process";
import {
  accessSync,
  constants as fsC,
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  statfsSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { huellaClave } from "./clave-cifrado.mjs";

export const DIR_RESPALDOS = resolve(process.env.BACKUP_DIR_APP || "backups");
const DIR_ARCHIVOS = resolve(process.env.FILE_STORAGE_DIR || "storage");
const NOMBRE = /^nodara-(\d{8}-\d{6})\.sql\.gz$/;
const FIN_DUMP = "PostgreSQL database dump complete";
const ARCHIVO_CONFIG = join(DIR_RESPALDOS, "config.json");

const entre = (n, min, max, def) =>
  Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : def;
const CONFIG_DEFECTO = {
  activo: process.env.BACKUP_DIARIO !== "false",
  hora: 2,
  conservar: entre(Number(process.env.BACKUP_KEEP || 14), 3, 90, 14),
  incluirArchivos: true,
  copiaDir: "",
};

let enCurso = null;
let fase = null;
let ultimoError = null;
let restaurando = null;
let ultimaRestauracion = null;

// ── Configuración ────────────────────────────────────────────────────────
export function leerConfig() {
  try {
    return { ...CONFIG_DEFECTO, ...JSON.parse(readFileSync(ARCHIVO_CONFIG, "utf8")) };
  } catch {
    return { ...CONFIG_DEFECTO };
  }
}

export function guardarConfig(cambios) {
  const actual = leerConfig();
  const copiaDir =
    cambios.copiaDir === undefined ? actual.copiaDir : String(cambios.copiaDir || "").trim();
  if (copiaDir) probarCarpeta(copiaDir);
  const nueva = {
    activo: cambios.activo === undefined ? actual.activo : !!cambios.activo,
    hora: entre(Number(cambios.hora ?? actual.hora), 0, 23, actual.hora),
    conservar: entre(Number(cambios.conservar ?? actual.conservar), 3, 90, actual.conservar),
    incluirArchivos:
      cambios.incluirArchivos === undefined ? actual.incluirArchivos : !!cambios.incluirArchivos,
    copiaDir,
  };
  mkdirSync(DIR_RESPALDOS, { recursive: true, mode: 0o700 });
  writeFileSync(ARCHIVO_CONFIG, JSON.stringify(nueva, null, 2), { mode: 0o600 });
  return nueva;
}

/** Comprueba que la carpeta externa exista y se pueda escribir. Tira un error claro si no. */
export function probarCarpeta(dir) {
  if (!isAbsolute(dir))
    throw new Error("Escribí la ruta completa de la carpeta (por ejemplo /mnt/respaldos).");
  if (resolve(dir) === DIR_RESPALDOS)
    throw new Error(
      "Esa es la misma carpeta de los respaldos: elegí otra (idealmente otro disco).",
    );
  if (!existsSync(dir))
    throw new Error(`La carpeta ${dir} no existe en el servidor. Creala o montá el disco primero.`);
  try {
    accessSync(dir, fsC.W_OK);
    const prueba = join(dir, `.prueba-nodara-${Date.now()}`);
    writeFileSync(prueba, "ok");
    unlinkSync(prueba);
  } catch {
    throw new Error(`El sistema no tiene permiso para escribir en ${dir}.`);
  }
  return true;
}

// ── Herramientas del servidor (pg_dump, psql, tar) ───────────────────────
let herramientas = null;
let herramientasEn = 0;
function existeComando(cmd) {
  return new Promise((ok) => {
    try {
      const p = spawn(cmd, ["--version"], { stdio: "ignore" });
      p.on("error", () => ok(false));
      p.on("close", (c) => ok(c === 0));
    } catch {
      ok(false);
    }
  });
}
export async function revisarHerramientas() {
  if (herramientas && Date.now() - herramientasEn < 10 * 60_000) return herramientas;
  const [pg_dump, psql, tar] = await Promise.all([
    existeComando("pg_dump"),
    existeComando("psql"),
    existeComando("tar"),
  ]);
  herramientas = { pg_dump, psql, tar };
  herramientasEn = Date.now();
  return herramientas;
}

// ── Utilidades ───────────────────────────────────────────────────────────
function marca(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
const rutas = (base, dir = DIR_RESPALDOS) => ({
  sql: join(dir, `${base}.sql.gz`),
  tar: join(dir, `${base}.archivos.tar.gz`),
  meta: join(dir, `${base}.json`),
});
function borrar(f) {
  try {
    unlinkSync(f);
  } catch {
    /* no existía */
  }
}
function versionApp() {
  try {
    return JSON.parse(readFileSync(resolve("package.json"), "utf8")).version || null;
  } catch {
    return null;
  }
}
function leerMeta(ruta) {
  try {
    return JSON.parse(readFileSync(ruta, "utf8"));
  } catch {
    return null;
  }
}
const faltaComando = (cmd) =>
  new Error(
    cmd === "tar"
      ? "Falta la herramienta tar en el servidor."
      : `Falta ${cmd} en el servidor. Instalalo con: sudo apt install postgresql-client`,
  );

/** Corre un comando y espera que termine bien. */
function correr(cmd, args, { entrada, salida } = {}) {
  return new Promise((ok, falla) => {
    const p = spawn(cmd, args, {
      stdio: [entrada ? "pipe" : "ignore", salida ? "pipe" : "ignore", "pipe"],
    });
    let errores = "";
    p.stderr.on("data", (d) => (errores += d.toString()));
    p.on("error", (e) => falla(e.code === "ENOENT" ? faltaComando(cmd) : e));
    p.on("close", (codigo) => {
      if (codigo === 0) ok(errores);
      else
        falla(
          new Error(
            errores.split("\n").find((l) => /error|fatal|falló/i.test(l)) ||
              errores.split("\n")[0] ||
              `${cmd} terminó con código ${codigo}`,
          ),
        );
    });
    if (entrada) entrada(p.stdin);
    if (salida) salida(p.stdout);
  });
}

// ── Hacer un respaldo ────────────────────────────────────────────────────
async function volcarBase(destino) {
  const archivo = createWriteStream(destino, { mode: 0o600 });
  let escritura = Promise.resolve();
  let errorEscritura = null;
  await correr(
    "pg_dump",
    ["--clean", "--if-exists", "--no-owner", "--no-privileges", process.env.DATABASE_URL || ""],
    {
      salida: (stdout) => {
        escritura = pipeline(stdout, createGzip(), archivo).catch((e) => {
          errorEscritura = e;
        });
      },
    },
  );
  await escritura;
  if (errorEscritura) throw new Error(`No se pudo escribir el respaldo: ${errorEscritura.message}`);
}

/** Recorre todo el .gz (así se detecta si está dañado) y comprueba que el volcado terminó completo. */
export async function verificarVolcado(ruta) {
  let cola = "";
  const revisar = new Transform({
    transform(chunk, _enc, cb) {
      cola = (cola + chunk.toString("utf8")).slice(-4096);
      cb();
    },
  });
  try {
    await pipeline(createReadStream(ruta), createGunzip(), revisar);
  } catch {
    throw new Error("El archivo del respaldo está dañado (no se pudo descomprimir).");
  }
  if (!cola.includes(FIN_DUMP))
    throw new Error("El respaldo está incompleto: no es un volcado completo de la base.");
}

async function verificarGzip(ruta) {
  const descartar = new Transform({ transform: (_c, _e, cb) => cb() });
  try {
    await pipeline(createReadStream(ruta), createGunzip(), descartar);
  } catch {
    throw new Error("El paquete de archivos adjuntos está dañado.");
  }
}

function copiarAfuera(dir, base, conArchivos) {
  try {
    probarCarpeta(dir);
    const origen = rutas(base);
    const destino = rutas(base, dir);
    copyFileSync(origen.sql, destino.sql);
    if (conArchivos) copyFileSync(origen.tar, destino.tar);
    return { ok: true, dir, fecha: new Date().toISOString() };
  } catch (e) {
    return { ok: false, dir, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Respaldos (de más nuevo a más viejo) de una carpeta. */
function respaldosEn(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((f) => NOMBRE.exec(f))
    .filter(Boolean)
    .map((m) => `nodara-${m[1]}`)
    .sort()
    .reverse();
}

function podar(dir, conservar) {
  for (const base of respaldosEn(dir).slice(conservar)) {
    const r = rutas(base, dir);
    borrar(r.sql);
    borrar(r.tar);
    borrar(r.meta);
  }
}

/** Hace un respaldo ahora. Devuelve el nombre del archivo de la base. Si ya hay uno en curso, espera ese. */
export function hacerRespaldo(motivo = "manual") {
  if (restaurando && motivo !== "antes de restaurar")
    return Promise.reject(new Error("Hay una restauración en curso: esperá a que termine."));
  if (enCurso) return enCurso;
  enCurso = (async () => {
    const inicio = Date.now();
    const cfg = leerConfig();
    mkdirSync(DIR_RESPALDOS, { recursive: true, mode: 0o700 });
    const base = `nodara-${marca()}`;
    const r = rutas(base);
    try {
      fase = "Copiando la base de datos";
      await volcarBase(r.sql);
      let bytesArchivos = null;
      if (cfg.incluirArchivos && existsSync(DIR_ARCHIVOS)) {
        fase = "Empaquetando los archivos adjuntos";
        // La carpeta .sistema (clave de cifrado) nunca va en el respaldo.
        await correr("tar", ["-czf", r.tar, "--exclude=./.sistema", "-C", DIR_ARCHIVOS, "."]);
        bytesArchivos = statSync(r.tar).size;
      }
      fase = "Verificando que el respaldo se pueda leer";
      await verificarVolcado(r.sql);
      if (bytesArchivos != null) await verificarGzip(r.tar);
      const meta = {
        motivo,
        fecha: new Date().toISOString(),
        verificado: true,
        bytesBase: statSync(r.sql).size,
        bytesArchivos,
        version: versionApp(),
        clave: huellaClave(),
        duracionMs: Date.now() - inicio,
        copia: null,
      };
      if (cfg.copiaDir) {
        fase = "Copiando a la carpeta externa";
        meta.copia = copiarAfuera(cfg.copiaDir, base, bytesArchivos != null);
      }
      writeFileSync(r.meta, JSON.stringify(meta, null, 2), { mode: 0o600 });
      if (meta.copia?.ok) {
        try {
          copyFileSync(r.meta, rutas(base, cfg.copiaDir).meta);
          podar(cfg.copiaDir, cfg.conservar);
        } catch {
          /* la copia de datos ya quedó; esto es accesorio */
        }
      }
      podar(DIR_RESPALDOS, cfg.conservar);
      if (meta.copia && !meta.copia.ok)
        console.error("[respaldo] no se pudo copiar a la carpeta externa:", meta.copia.error);
      return `${base}.sql.gz`;
    } catch (e) {
      borrar(r.sql);
      borrar(r.tar);
      borrar(r.meta);
      throw e;
    }
  })()
    .then((n) => {
      ultimoError = null;
      return n;
    })
    .catch((e) => {
      ultimoError = { mensaje: e.message, fecha: new Date().toISOString() };
      throw e;
    })
    .finally(() => {
      enCurso = null;
      fase = null;
    });
  return enCurso;
}

// ── Listado, descarga y estado ───────────────────────────────────────────
export function listarRespaldos() {
  const huella = huellaClave();
  return respaldosEn(DIR_RESPALDOS).map((base) => {
    const r = rutas(base);
    const st = statSync(r.sql);
    const meta = leerMeta(r.meta);
    const tar = existsSync(r.tar) ? statSync(r.tar).size : null;
    return {
      nombre: `${base}.sql.gz`,
      bytes: st.size,
      fecha: meta?.fecha || st.mtime.toISOString(),
      motivo: meta?.motivo || "automático",
      // Sin datos y casi vacío: es un intento fallido de una versión anterior (no sirve para restaurar).
      verificado: meta ? !!meta.verificado : st.size < 1024 ? false : null,
      archivos: tar,
      copia: meta?.copia ?? null,
      version: meta?.version ?? null,
      nombreOriginal: meta?.nombreOriginal ?? null,
      // null = no se sabe (respaldo viejo o subido de otro servidor).
      claveCoincide: meta?.clave ? meta.clave === huella : null,
    };
  });
}

export function streamRespaldo(nombre, tipo = "base") {
  const m = NOMBRE.exec(nombre);
  if (!m) return null;
  const r = rutas(`nodara-${m[1]}`);
  const ruta = tipo === "archivos" ? r.tar : r.sql;
  if (!existsSync(ruta)) return null;
  return {
    stream: createReadStream(ruta),
    bytes: statSync(ruta).size,
    nombre: ruta.split(/[/\\]/).pop(),
  };
}

/** Cuándo toca el próximo respaldo automático. */
function proximo(cfg, ultimo) {
  if (!cfg.activo) return null;
  const hoy = new Date();
  hoy.setHours(cfg.hora, 0, 0, 0);
  if (Date.now() < hoy.getTime()) return hoy.toISOString();
  const hechoHoy = ultimo && new Date(ultimo) >= hoy;
  // Si ya pasó la hora y hoy no hubo, sale en la próxima revisión (cada 10 minutos).
  return new Date(
    hechoHoy ? hoy.getTime() + 24 * 3600_000 : Date.now() + 10 * 60_000,
  ).toISOString();
}

export function estadoRespaldos() {
  const cfg = leerConfig();
  const respaldos = listarRespaldos();
  return {
    dir: DIR_RESPALDOS,
    dirArchivos: DIR_ARCHIVOS,
    enCurso: !!enCurso,
    fase,
    ultimoError,
    restaurando,
    ultimaRestauracion,
    config: cfg,
    proximo: proximo(cfg, respaldos[0]?.fecha),
    herramientas,
    respaldos,
  };
}

/** Estado mínimo de una restauración (se consulta sin sesión: al restaurar se reemplazan también las sesiones). */
export function estadoRestauracion() {
  return {
    restaurando: restaurando ? { fase: restaurando.fase, inicio: restaurando.inicio } : null,
    ultima: ultimaRestauracion
      ? {
          ok: ultimaRestauracion.ok,
          fecha: ultimaRestauracion.fecha,
          error: ultimaRestauracion.error ?? null,
        }
      : null,
  };
}

export const hayRestauracion = () => !!restaurando;

// ── Respaldo automático ──────────────────────────────────────────────────
/** Cada 10 minutos: si pasó la hora elegida y hoy todavía no hubo respaldo, hace uno. Si hace más de 26 h que no hay, también. */
export function iniciarRespaldoDiario() {
  const revisar = () => {
    const cfg = leerConfig();
    if (!cfg.activo || enCurso || restaurando) return;
    const ultimo = respaldosEn(DIR_RESPALDOS)[0];
    const fechaUltimo = ultimo
      ? leerMeta(rutas(ultimo).meta)?.fecha || statSync(rutas(ultimo).sql).mtime.toISOString()
      : null;
    const hora = new Date();
    hora.setHours(cfg.hora, 0, 0, 0);
    const tocaHoy = Date.now() >= hora.getTime() && (!fechaUltimo || new Date(fechaUltimo) < hora);
    const atrasado = !fechaUltimo || Date.now() - new Date(fechaUltimo).getTime() > 26 * 3600_000;
    if (tocaHoy || atrasado)
      hacerRespaldo("automático").catch((e) => console.error("[respaldo]", e.message));
  };
  void revisarHerramientas();
  setTimeout(revisar, 60_000).unref();
  setInterval(revisar, 10 * 60_000).unref();
}

// ── Subir un respaldo (de otro servidor o descargado antes) ──────────────
export async function guardarRespaldoSubido(origen, nombreOriginal = "") {
  mkdirSync(DIR_RESPALDOS, { recursive: true, mode: 0o700 });
  const temporal = join(DIR_RESPALDOS, `.subiendo-${Date.now()}.sql.gz`);
  try {
    await pipeline(origen, createWriteStream(temporal, { mode: 0o600 }));
    await verificarVolcado(temporal);
    const base = `nodara-${marca()}`;
    const r = rutas(base);
    renameSync(temporal, r.sql);
    writeFileSync(
      r.meta,
      JSON.stringify(
        {
          motivo: "subido",
          fecha: new Date().toISOString(),
          verificado: true,
          bytesBase: statSync(r.sql).size,
          bytesArchivos: null,
          nombreOriginal: String(nombreOriginal).slice(0, 120),
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    return `${base}.sql.gz`;
  } catch (e) {
    borrar(temporal);
    throw e;
  }
}

// ── Restaurar ────────────────────────────────────────────────────────────
/**
 * Ajusta el volcado para cargarlo sobre una base limpia en UNA sola transacción:
 * el esquema public ya se borra y se crea antes, y se saltean líneas que una versión más nueva de pg_dump
 * escribe y un servidor más viejo no entiende.
 */
export function ajustarVolcado() {
  let resto = "";
  const linea = (l) => {
    if (l === "DROP SCHEMA IF EXISTS public;" || l === "DROP SCHEMA public;") return null;
    if (l === "CREATE SCHEMA public;") return "CREATE SCHEMA IF NOT EXISTS public;";
    if (l.startsWith("SET transaction_timeout")) return null;
    return l;
  };
  return new Transform({
    transform(chunk, _enc, cb) {
      const partes = (resto + chunk.toString("utf8")).split("\n");
      resto = partes.pop() ?? "";
      const salida = partes.map(linea).filter((l) => l !== null);
      cb(null, salida.length ? `${salida.join("\n")}\n` : "");
    },
    flush(cb) {
      const l = linea(resto);
      cb(null, l ? `${l}\n` : "");
    },
  });
}

async function cargarBase(ruta) {
  let envio;
  await correr(
    "psql",
    [
      "-X",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "--single-transaction",
      "-d",
      process.env.DATABASE_URL || "",
    ],
    {
      entrada: (stdin) => {
        // Si psql corta antes de leer todo, escribir le da EPIPE: el error real lo informa psql.
        stdin.on("error", () => {});
        stdin.write("DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n");
        envio = pipeline(createReadStream(ruta), createGunzip(), ajustarVolcado(), stdin).catch(
          () => {
            /* si psql corta, el error lo informa psql */
          },
        );
      },
    },
  ).catch((e) => {
    throw new Error(
      `La restauración falló y no se cambió nada (la base quedó como estaba). Detalle: ${e.message}`,
    );
  });
  await envio;
}

/**
 * Restaura un respaldo. Antes hace uno de seguridad del estado actual, para poder volver atrás.
 * Corre en segundo plano: el avance se consulta con estadoRestauracion().
 */
export function restaurarRespaldo(nombre, { archivos = false, usuario = "" } = {}) {
  const m = NOMBRE.exec(nombre);
  if (!m) throw new Error("Respaldo inválido");
  const r = rutas(`nodara-${m[1]}`);
  if (!existsSync(r.sql)) throw new Error("Ese respaldo ya no existe");
  if (restaurando) throw new Error("Ya hay una restauración en curso");
  const inicio = new Date().toISOString();
  restaurando = { fase: "Revisando el respaldo elegido", inicio, nombre, usuario };
  void (async () => {
    try {
      if (enCurso) await enCurso.catch(() => {});
      await verificarVolcado(r.sql);
      herramientas = null;
      const h = await revisarHerramientas();
      if (!h.psql) throw faltaComando("psql");
      if (!h.pg_dump) throw faltaComando("pg_dump");
      restaurando.fase = "Guardando un respaldo de seguridad del estado actual";
      const seguridad = await hacerRespaldo("antes de restaurar");
      restaurando.fase = "Restaurando la base de datos";
      await cargarBase(r.sql);
      if (archivos && existsSync(r.tar)) {
        restaurando.fase = "Restaurando los archivos adjuntos";
        mkdirSync(DIR_ARCHIVOS, { recursive: true });
        await correr("tar", ["-xzf", r.tar, "-C", DIR_ARCHIVOS]);
      }
      ultimaRestauracion = {
        ok: true,
        fecha: new Date().toISOString(),
        nombre,
        seguridad,
        usuario,
      };
      console.warn(
        `[respaldo] restaurado ${nombre} por ${usuario || "?"} (respaldo de seguridad: ${seguridad})`,
      );
    } catch (e) {
      ultimaRestauracion = {
        ok: false,
        fecha: new Date().toISOString(),
        nombre,
        usuario,
        error: e instanceof Error ? e.message : String(e),
      };
      console.error("[respaldo] falló la restauración:", ultimaRestauracion.error);
    } finally {
      restaurando = null;
    }
  })();
  return { inicio };
}

/** Espacio libre del disco donde está la app. */
export function disco() {
  try {
    const s = statfsSync(resolve("."));
    return { libre: s.bavail * s.bsize, total: s.blocks * s.bsize };
  } catch {
    return null;
  }
}
