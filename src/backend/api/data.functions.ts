import { createServerFn } from "@tanstack/react-start";
import { randomUUID } from "node:crypto";
import {
  assertAdmin,
  assertCanWrite,
  cleanIdentifier,
  createSession,
  deleteSession,
  getSession,
  hashPassword,
  getUserRole,
  hasModulePermission,
  invalidateAuthCache,
  isAdmin,
  invalidatePermissionCache,
  one,
  pool,
  query,
  readFileAsDataUrl,
  removeFile,
  requireSession,
  saveFile,
  verifyPassword,
} from "@/backend/core/db";
import { decryptSecret, encryptSecret, maskCredentialRow } from "@/backend/core/crypto-secrets";
import { validarClave, validarNombreArchivo } from "@/backend/core/seguridad";
import {
  EVENTOS_EXTERNOS,
  alertasArea,
  avisoExterno,
  guardiasDeUsuario,
  notificar,
  notificarCambios,
} from "@/backend/core/notificaciones";
import { proximaFecha, type Frecuencia } from "@/components/tickets/recurrencia";

type Filter = { column: string; op: "eq" | "neq" | "gte" | "lte"; value: unknown };
type Order = { column: string; ascending?: boolean };
type SelectInput = {
  token?: string | null;
  table: string;
  columns?: string;
  filters?: Filter[];
  order?: Order[];
  limit?: number;
  maybeSingle?: boolean;
  count?: "exact";
  head?: boolean;
};
type MutateInput = {
  token?: string | null;
  table: string;
  action: "insert" | "update" | "delete";
  values?: Record<string, unknown> | Record<string, unknown>[];
  filters?: Filter[];
};

const TABLES = new Set([
  "adjuntos",
  "app_settings",
  "feriados",
  "insumos_items",
  "insumos_pedidos",
  "insumos_pedido_eventos",
  "audit_log",
  "credenciales",
  "guardia_operarios",
  "guardia_horarios",
  "guardia_horas_extras",
  "guardias",
  "inventario",
  "inventario_asignaciones",
  "inventario_controles",
  "inventario_reparaciones",
  "inventario_auditorias",
  "inventario_auditoria_items",
  "inventario_escaneos",
  "inventario_etiquetas_libres",
  "oficina_telefonos",
  "oficina_contactos",
  "profiles",
  "role_permissions",
  "roles",
  "tarea_comentarios",
  "tarea_instructivos",
  "tarea_subtareas",
  "tareas",
  "ticket_plantillas",
  "sistema_actualizaciones",
  "sistema_actualizacion_eventos",
  "ticket_respuestas",
  "ticket_recurrentes",
  "insumos_plantillas",
  "guardia_intercambios",
  "instructivo_ejecuciones",
  "toner_pedido_eventos",
  "toner_cambios",
  "solicitudes",
  "solicitud_lugares",
  "toner_modelos",
  "toner_movimientos",
  "toner_pedido_items",
  "toner_pedidos",
  "toner_unidades",
  "user_roles",
  "wiki_attachments",
  "wiki_doc_revisions",
  "wiki_docs",
  "wiki_folders",
]);

const AUDIT_META: Record<string, { modulo: string; fields: string[] }> = {
  app_settings: { modulo: "configuracion", fields: ["version_actual"] },
  adjuntos: { modulo: "adjuntos", fields: ["file_name", "entidad"] },
  feriados: { modulo: "configuracion", fields: ["fecha", "nombre"] },
  insumos_items: { modulo: "oficina", fields: ["descripcion", "cantidad"] },
  insumos_pedidos: { modulo: "oficina", fields: ["numero", "estado", "total_estimado"] },
  credenciales: { modulo: "credenciales", fields: ["servicio", "usuario", "ip", "url"] },
  guardia_operarios: { modulo: "guardias", fields: ["nombre", "code"] },
  guardia_horarios: { modulo: "guardias", fields: ["operario_id", "dia", "desde", "hasta"] },
  guardia_horas_extras: {
    modulo: "guardias",
    fields: ["operador_nombre", "fecha", "horas", "tipo"],
  },
  guardia_periodos_cerrados: { modulo: "guardias", fields: ["desde", "hasta"] },
  guardias: { modulo: "guardias", fields: ["operador_nombre", "desde", "hasta"] },
  inventario: { modulo: "inventario", fields: ["planta", "sector", "descripcion", "numero_serie"] },
  inventario_controles: {
    modulo: "inventario",
    fields: ["fecha_control", "estado", "observacion"],
  },
  inventario_reparaciones: {
    modulo: "inventario",
    fields: ["titulo", "proveedor", "fecha_inicio"],
  },
  inventario_asignaciones: { modulo: "inventario", fields: ["asignado_a", "sector"] },
  inventario_auditorias: { modulo: "inventario", fields: ["nombre", "sector", "estado"] },
  inventario_etiquetas_libres: { modulo: "inventario", fields: ["codigo"] },
  oficina_telefonos: { modulo: "oficina", fields: ["sector", "nombre", "interno"] },
  oficina_contactos: { modulo: "oficina", fields: ["tipo", "nombre", "email"] },
  profiles: { modulo: "usuarios", fields: ["full_name", "email", "username"] },
  role_permissions: { modulo: "roles", fields: ["role", "modulo"] },
  roles: { modulo: "roles", fields: ["nombre", "clave"] },
  tareas: { modulo: "tareas", fields: ["numero", "titulo", "estado", "prioridad"] },
  ticket_plantillas: { modulo: "tareas", fields: ["nombre"] },
  sistema_actualizaciones: { modulo: "oficina", fields: ["sistema", "version", "titulo"] },
  ticket_respuestas: { modulo: "tareas", fields: ["titulo"] },
  ticket_recurrentes: { modulo: "tareas", fields: ["titulo", "frecuencia"] },
  insumos_plantillas: { modulo: "oficina", fields: ["nombre"] },
  guardia_intercambios: {
    modulo: "guardias",
    fields: ["fecha", "de_nombre", "a_nombre", "estado"],
  },
  instructivo_ejecuciones: { modulo: "instructivos", fields: ["doc_titulo", "completos", "total"] },
  tarea_comentarios: { modulo: "tareas", fields: ["contenido"] },
  tarea_instructivos: { modulo: "tareas", fields: ["tarea_id", "doc_id"] },
  tarea_subtareas: { modulo: "tareas", fields: ["titulo"] },
  toner_modelos: { modulo: "toners", fields: ["nombre", "marca", "prefijo"] },
  toner_movimientos: {
    modulo: "toners",
    fields: ["tipo", "cantidad", "responsable", "sector", "toner_entra"],
  },
  toner_unidades: { modulo: "toners", fields: ["codigo", "estado"] },
  toner_pedidos: { modulo: "toners", fields: ["numero", "estado", "proveedor"] },
  toner_pedido_items: { modulo: "toners", fields: ["pedido_id", "modelo_id", "cantidad"] },
  user_roles: { modulo: "usuarios", fields: ["user_id", "role"] },
  wiki_attachments: { modulo: "instructivos", fields: ["file_name", "doc_id"] },
  wiki_docs: { modulo: "instructivos", fields: ["title"] },
  wiki_folders: { modulo: "instructivos", fields: ["name"] },
  wiki_doc_revisions: { modulo: "instructivos", fields: ["title"] },
};

const claveIntentos = new Map<string, { n: number; hasta: number }>();

function tableName(table: string) {
  cleanIdentifier(table);
  if (!TABLES.has(table)) throw new Error("Tabla no permitida");
  return table;
}

function parseColumns(columns = "*") {
  if (columns.includes("(")) return "*";
  if (columns.trim() === "*") return "*";
  return columns
    .split(",")
    .map((c) => cleanIdentifier(c.trim()))
    .join(", ");
}

function appendFilters(filters: Filter[] | undefined, values: unknown[]) {
  const clauses: string[] = [];
  for (const f of filters ?? []) {
    const column = cleanIdentifier(f.column);
    values.push(f.value);
    const op = f.op === "neq" ? "<>" : f.op === "gte" ? ">=" : f.op === "lte" ? "<=" : "=";
    clauses.push(`${column} ${op} $${values.length}`);
  }
  return clauses.length ? ` where ${clauses.join(" and ")}` : "";
}

function appendOrder(order: Order[] | undefined) {
  if (!order?.length) return "";
  return ` order by ${order.map((o) => `${cleanIdentifier(o.column)} ${o.ascending === false ? "desc" : "asc"}`).join(", ")}`;
}

function rowDescription(table: string, row: Record<string, unknown>) {
  const meta = AUDIT_META[table];
  const parts = (meta?.fields ?? ["id"])
    .map((field) => row[field])
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== "")
    .map((value) => String(value));
  return parts.slice(0, 3).join(" - ") || String(row.id ?? "");
}

async function writeAudit(
  actorId: string,
  table: string,
  accion: "crear" | "editar" | "eliminar" | "asignar_rol" | "revelar" | "login" | "login_fallido",
  rows: Record<string, unknown>[],
  detalle: Record<string, unknown> = {},
  moduloOverride?: string,
) {
  const meta = AUDIT_META[table];
  const modulo = moduloOverride || meta?.modulo;
  if (!modulo || rows.length === 0) return;
  const actor = await one<{ full_name: string; email: string }>(
    `select full_name, email from profiles where id = $1`,
    [actorId],
  );
  // Un solo insert para todas las filas (antes era una consulta por fila, en secuencia).
  const values: unknown[] = [];
  const tuples = rows.slice(0, 50).map((row) => {
    values.push(
      actorId,
      actor?.full_name ?? String(detalle.actor_nombre ?? ""),
      actor?.email ?? String(detalle.actor_email ?? ""),
      modulo,
      accion,
      row.id ? String(row.id) : null,
      rowDescription(table, row) || String(detalle.entidad_desc ?? ""),
      JSON.stringify({ tabla: table, ...detalle }),
    );
    const n = values.length;
    return `($${n - 7}, $${n - 6}, $${n - 5}, $${n - 4}, $${n - 3}, $${n - 2}, $${n - 1}, $${n}::jsonb)`;
  });
  await query(
    `insert into audit_log (actor_id, actor_nombre, actor_email, modulo, accion, entidad_id, entidad_desc, detalle) values ${tuples.join(", ")}`,
    values,
  );
}

/** Acceso compartido vigente (no revocado y sin vencer) de una persona a una credencial. */
const ACCESO_VIGENTE = (credCol: string, userParam: string) =>
  `exists (select 1 from credencial_accesos a where a.credencial_id = ${credCol} and a.user_id = ${userParam} and a.revocado_at is null and (a.hasta is null or a.hasta > now()))`;

/**
 * Credenciales limitadas a ciertos roles: el resto no las ve, no las revela ni las edita,
 * salvo que se la hayan compartido (con o sin vencimiento).
 * Vacío = todos los roles con permiso en Credenciales. El administrador ve todas.
 */
async function filtroRolCredenciales(userId: string, where: string, values: unknown[]) {
  const rol = await getUserRole(userId);
  if (rol === "administrador") return where;
  values.push(rol ?? "");
  const pRol = `$${values.length}`;
  values.push(userId);
  const pUser = `$${values.length}::uuid`;
  const cond = `(roles_permitidos is null or cardinality(roles_permitidos) = 0 or ${pRol} = any(roles_permitidos) or ${ACCESO_VIGENTE("credenciales.id", pUser)})`;
  return where ? `${where} and ${cond}` : ` where ${cond}`;
}

async function assertCredencialAccesible(userId: string, filas: Record<string, unknown>[]) {
  const rol = await getUserRole(userId);
  if (rol === "administrador") return;
  for (const f of filas) {
    const roles = Array.isArray(f.roles_permitidos) ? (f.roles_permitidos as string[]) : [];
    if (!roles.length || roles.includes(String(rol))) continue;
    const compartida = f.id
      ? await one<{ ok: boolean }>(`select ${ACCESO_VIGENTE("$1::uuid", "$2::uuid")} as ok`, [
          String(f.id),
          userId,
        ]).catch(() => null)
      : null;
    if (!compartida?.ok) throw new Error("Esta credencial está limitada a otros roles");
  }
}

/** Fecha (yyyy-mm-dd) de un valor de fecha u hora local de la base. */
function soloFecha(v: unknown) {
  if (v instanceof Date)
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  const t = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
}

/**
 * Guardias y horas extras de un período cerrado no se pueden cargar, editar ni borrar.
 * Se revisan las fechas de lo que ya existe (update/delete) y de lo que llega (insert/update).
 */
async function assertPeriodoAbierto(
  table: string,
  action: MutateInput["action"],
  filters: Filter[] | undefined,
  valores: MutateInput["values"],
) {
  if (table !== "guardias" && table !== "guardia_horas_extras") return;
  const rangos: { desde: string; hasta: string }[] = [];
  const agregar = (fila: Record<string, unknown> | undefined) => {
    if (!fila) return;
    if (table === "guardia_horas_extras") {
      const f = soloFecha(fila.fecha);
      if (f) rangos.push({ desde: f, hasta: f });
    } else {
      // Una guardia de 20 a 8 cuenta por las noches que cubre: desde la que empieza hasta la anterior a la mañana en que termina.
      const d = soloFecha(fila.desde);
      const h = soloFecha(fila.hasta);
      if (!d) return;
      let ultima = d;
      if (h && h > d) {
        const [y, m, dd] = h.split("-").map(Number);
        ultima = soloFecha(new Date(y, m - 1, dd - 1)) ?? d;
      }
      rangos.push({ desde: d, hasta: ultima < d ? d : ultima });
    }
  };
  if (action !== "insert" && filters?.length) {
    const vals: unknown[] = [];
    const where = appendFilters(filters, vals);
    const cols = table === "guardias" ? "desde, hasta" : "fecha";
    for (const fila of (
      await query<Record<string, unknown>>(`select ${cols} from ${table}${where}`, vals)
    ).rows)
      agregar(fila);
  }
  if (action !== "delete" && valores)
    for (const fila of Array.isArray(valores) ? valores : [valores])
      agregar(fila as Record<string, unknown>);
  if (!rangos.length) return;
  let cerrado: { desde: string; hasta: string } | null = null;
  try {
    for (const r of rangos) {
      cerrado = await one<{ desde: string; hasta: string }>(
        `select desde::text, hasta::text from guardia_periodos_cerrados where desde <= $2::date and hasta >= $1::date limit 1`,
        [r.desde, r.hasta],
      );
      if (cerrado) break;
    }
  } catch {
    return; // la migración de períodos cerrados todavía no se aplicó
  }
  if (cerrado) {
    const f = (x: string) => x.split("-").reverse().join("/");
    throw new Error(
      `El período ${f(cerrado.desde)} → ${f(cerrado.hasta)} está cerrado. Un administrador lo tiene que reabrir para hacer cambios.`,
    );
  }
}

/** Columnas que identifican a quien hace la acción: siempre las completa el servidor. */
const CAMPOS_AUTOR = ["autor_id", "created_by", "actor_id", "controlado_por"] as const;
function forzarAutor(row: Record<string, unknown>, userId: string) {
  const r = { ...row };
  for (const campo of CAMPOS_AUTOR) if (campo in r) r[campo] = userId;
  return r;
}

function prepareCredentialPayload(payload: Record<string, unknown>) {
  const next = { ...payload };
  if ("secreto" in next) next.secreto = encryptSecret(next.secreto as string | null | undefined);
  return next;
}

/** Campos de la agenda que quedan en el historial de cambios (Oficina → Agenda → Historial). */
const CAMPOS_HISTORIAL_CONTACTO = [
  "nombre",
  "rubro",
  "email",
  "usuario",
  "secreto",
  "contacto",
  "telefono",
  "whatsapp",
  "web",
  "direccion",
  "cuit",
  "notas",
  "vigente",
  "activo",
];

const textoHistorial = (v: unknown) =>
  v === null || v === undefined || v === "" ? null : String(v);

/** Guarda, campo por campo, qué valor tenía cada contacto antes y cuál tiene ahora. */
async function registrarHistorialContactos(
  actorId: string,
  antes: Record<string, unknown>[],
  despues: Record<string, unknown>[],
) {
  try {
    const actor = await one<{ full_name: string | null; email: string | null }>(
      `select full_name, email from profiles where id = $1`,
      [actorId],
    );
    const actorNombre = actor?.full_name || actor?.email || null;
    const previo = new Map(antes.map((r) => [String(r.id), r]));
    for (const fila of despues) {
      const viejo = previo.get(String(fila.id));
      const cambios: {
        campo: string;
        antes: string | null;
        despues: string | null;
        cifrado: boolean;
      }[] = [];
      if (!viejo) {
        cambios.push({
          campo: "_alta",
          antes: null,
          despues: textoHistorial(fila.email ?? fila.nombre),
          cifrado: false,
        });
      } else {
        for (const campo of CAMPOS_HISTORIAL_CONTACTO) {
          if (campo === "secreto") {
            // El cifrado cambia en cada guardado: se compara la clave real, se guarda cifrada.
            if (
              decryptSecret(viejo.secreto as string | null) !==
              decryptSecret(fila.secreto as string | null)
            ) {
              cambios.push({
                campo,
                antes: textoHistorial(viejo.secreto),
                despues: textoHistorial(fila.secreto),
                cifrado: true,
              });
            }
            continue;
          }
          const a = textoHistorial(viejo[campo]);
          const d = textoHistorial(fila[campo]);
          if (a !== d) cambios.push({ campo, antes: a, despues: d, cifrado: false });
        }
      }
      for (const c of cambios) {
        await query(
          `insert into oficina_contactos_historial (contacto_id, campo, antes, despues, cifrado, actor_id, actor_nombre) values ($1, $2, $3, $4, $5, $6, $7)`,
          [fila.id, c.campo, c.antes, c.despues, c.cifrado, actorId, actorNombre],
        );
      }
    }
  } catch {
    /* la migración del historial puede no estar aplicada todavía */
  }
}

async function snapshotWikiDoc(sessionUserId: string, filters: Filter[] | undefined) {
  const values: unknown[] = [];
  const where = appendFilters(filters, values);
  if (!where) return;
  const current = await query<Record<string, unknown>>(`select * from wiki_docs${where}`, values);
  if (!current.rows.length) return;
  const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [
    sessionUserId,
  ]);
  for (const doc of current.rows) {
    try {
      await query(
        `insert into wiki_doc_revisions (doc_id, title, content, tags, created_by, created_by_nombre) values ($1, $2, $3, $4, $5, $6)`,
        [
          doc.id,
          doc.title,
          doc.content ?? "",
          doc.tags ?? [],
          sessionUserId,
          actor?.full_name ?? "",
        ],
      );
    } catch {
      /* migration may not be applied yet */
    }
  }
}

async function assignTicketNumero(row: Record<string, unknown>) {
  const next = { ...row };
  if (next.numero == null) {
    try {
      const seq = await one<{ n: number }>(`select nextval('ticket_numero_seq')::int as n`);
      next.numero = seq?.n ?? null;
    } catch {
      try {
        const max = await one<{ n: number }>(
          `select coalesce(max(numero), 1000)::int + 1 as n from tareas`,
        );
        next.numero = max?.n ?? 1001;
      } catch {
        /* column may not exist until migration */
      }
    }
  }
  if (!next.estado) next.estado = "nuevo";
  if (!next.tipo) next.tipo = "pedido";
  return next;
}

/** Módulo de la matriz de permisos al que pertenece cada tabla. */
const MODULO_DE_TABLA: Record<string, string> = {
  wiki_folders: "instructivos",
  wiki_docs: "instructivos",
  wiki_attachments: "instructivos",
  wiki_doc_revisions: "instructivos",
  guardias: "guardias",
  guardia_operarios: "guardias",
  guardia_horarios: "guardias",
  guardia_horas_extras: "guardias",
  inventario: "inventario",
  inventario_controles: "inventario",
  inventario_reparaciones: "inventario",
  inventario_auditorias: "inventario",
  inventario_auditoria_items: "inventario",
  inventario_escaneos: "inventario",
  inventario_etiquetas_libres: "inventario",
  inventario_asignaciones: "inventario",
  toner_modelos: "toners",
  toner_unidades: "toners",
  toner_movimientos: "toners",
  toner_pedidos: "toners",
  toner_pedido_items: "toners",
  tareas: "tareas",
  ticket_plantillas: "tareas",
  tarea_subtareas: "tareas",
  tarea_comentarios: "tareas",
  tarea_instructivos: "tareas",
  credenciales: "credenciales",
  oficina_telefonos: "oficina",
  insumos_items: "oficina",
  insumos_pedidos: "oficina",
  insumos_pedido_eventos: "oficina",
  oficina_contactos: "oficina",
  sistema_actualizaciones: "oficina",
  sistema_actualizacion_eventos: "oficina",
  ticket_respuestas: "tareas",
  ticket_recurrentes: "tareas",
  insumos_plantillas: "oficina",
  guardia_intercambios: "guardias",
  instructivo_ejecuciones: "instructivos",
  toner_pedido_eventos: "toners",
  toner_cambios: "toners",
  solicitudes: "tareas",
  solicitud_lugares: "tareas",
};

const ACCION_PERMISO = {
  select: "ver",
  insert: "crear",
  update: "editar",
  delete: "eliminar",
} as const;
const NOMBRE_ACCION = {
  ver: "ver",
  crear: "crear",
  editar: "editar",
  eliminar: "eliminar",
} as const;

/** Módulo de un adjunto según su entidad (activo → Activos IT, ticket → Tickets). */
async function moduloAdjunto(
  filters: Filter[] | undefined,
  values?: Record<string, unknown> | Record<string, unknown>[],
) {
  const desdeValores = Array.isArray(values) ? values[0]?.entidad : values?.entidad;
  let entidad = desdeValores ?? filterValue(filters, "entidad");
  if (!entidad) {
    const id = filterValue(filters, "id");
    if (id)
      entidad = (await one<{ entidad: string }>(`select entidad from adjuntos where id = $1`, [id]))
        ?.entidad;
  }
  return moduloDeEntidad(entidad);
}

/** Módulo dueño de los adjuntos de cada entidad (ticket, activo o actualización de sistema). */
function moduloDeEntidad(entidad: unknown) {
  return entidad === "ticket"
    ? "tareas"
    : entidad === "actualizacion"
      ? "oficina"
      : entidad === "toner_pedido"
        ? "toners"
        : "inventario";
}

/** Aplica la matriz de permisos del rol (Configuración → Roles y permisos). */
async function assertModulo(
  userId: string,
  table: string,
  accion: keyof typeof ACCION_PERMISO,
  filters?: Filter[],
  values?: MutateInput["values"],
) {
  const modulo =
    table === "adjuntos" ? await moduloAdjunto(filters, values) : MODULO_DE_TABLA[table];
  if (!modulo) return false;
  const permiso = ACCION_PERMISO[accion];
  if (!(await hasModulePermission(userId, modulo, permiso))) {
    throw new Error(
      `Tu rol no tiene permiso para ${NOMBRE_ACCION[permiso]} en ${modulo === "tareas" ? "Tickets" : modulo === "inventario" ? "Activos IT" : modulo}`,
    );
  }
  return true;
}

async function assertWriteAccess(
  userId: string,
  table: string,
  accion: "insert" | "update" | "delete" = "update",
  filters?: Filter[],
  values?: MutateInput["values"],
) {
  // El registro de auditoría no se puede editar ni borrar por la API (solo depurar desde Configuración → Datos).
  if (
    table === "audit_log" ||
    table === "inventario_escaneos" ||
    table === "insumos_pedido_eventos"
  )
    throw new Error("Este registro no se puede modificar");
  if (
    ["app_settings", "role_permissions", "roles", "user_roles", "profiles", "feriados"].includes(
      table,
    )
  ) {
    await assertAdmin(userId);
    return;
  }
  if (table === "wiki_doc_revisions") {
    await assertAdmin(userId);
    return;
  }
  if (await assertModulo(userId, table, accion, filters, values)) return;
  await assertAdmin(userId);
}

function filterValue(filters: Filter[] | undefined, column: string) {
  return filters?.find((filter) => filter.op === "eq" && filter.column === column)?.value;
}

async function assertReadAccess(userId: string, table: string, filters: Filter[] | undefined) {
  if (table === "audit_log") {
    if (!(await hasModulePermission(userId, "auditoria", "ver")))
      throw new Error("Tu rol no tiene permiso para ver la auditoría");
    return;
  }
  if (table === "app_settings") {
    await assertAdmin(userId);
    return;
  }
  if (await assertModulo(userId, table, "select", filters)) return;
  if (table === "profiles") {
    const requestedId = filterValue(filters, "id");
    if (requestedId && requestedId !== userId) await assertAdmin(userId);
    return;
  }
  if (table === "user_roles") {
    const requestedUserId = filterValue(filters, "user_id");
    if (requestedUserId !== userId) await assertAdmin(userId);
    return;
  }
}

function withJoinedModels(table: string, rows: any[]) {
  return async () => {
    if (
      !["toner_movimientos", "toner_unidades", "toner_pedido_items"].includes(table) ||
      rows.length === 0
    )
      return rows;
    const ids = [...new Set(rows.map((r) => r.modelo_id).filter(Boolean))];
    if (ids.length === 0) return rows;
    const models = await query<{ id: string; nombre: string }>(
      `select id, nombre from toner_modelos where id = any($1::uuid[])`,
      [ids],
    );
    const byId = new Map(models.rows.map((m) => [m.id, { nombre: m.nombre }]));
    return rows.map((r) => ({ ...r, toner_modelos: byId.get(r.modelo_id) ?? null }));
  };
}

/** Tablas con un campo `secreto` cifrado: nunca viaja en claro, se revela con el ojito (queda en auditoría). */
const TABLAS_CON_SECRETO = new Set(["credenciales", "oficina_contactos"]);

function sanitizeRows(table: string, rows: any[]) {
  if (!TABLAS_CON_SECRETO.has(table)) return rows;
  return rows.map((row) => maskCredentialRow(row));
}

export const apiSelect = createServerFn({ method: "POST" })
  .validator((data: SelectInput) => data)
  .handler(async ({ data }) => {
    const session = await requireSession(data.token);
    const table = tableName(data.table);
    await assertReadAccess(session.user.id, table, data.filters);
    const values: unknown[] = [];
    let where = appendFilters(data.filters, values);
    if (table === "credenciales")
      where = await filtroRolCredenciales(session.user.id, where, values);
    if (data.count === "exact" && data.head) {
      const result = await query<{ count: string }>(
        `select count(*)::text as count from ${table}${where}`,
        values,
      );
      return { data: null, count: Number(result.rows[0]?.count ?? 0), error: null };
    }
    const cols = parseColumns(data.columns);
    let sql = `select ${cols} from ${table}${where}${appendOrder(data.order)}`;
    // Siempre con tope: evita volcar tablas enteras en una sola respuesta.
    const limite = Math.min(Math.max(1, Math.floor(Number(data.limit) || 5000)), 10000);
    values.push(limite);
    sql += ` limit $${values.length}`;
    const result = await query(sql, values);
    const rows = sanitizeRows(table, await withJoinedModels(table, result.rows)());
    return { data: data.maybeSingle ? (rows[0] ?? null) : rows, count: null, error: null };
  });

export const apiMutate = createServerFn({ method: "POST" })
  .validator((data: MutateInput) => data)
  .handler(async ({ data }) => {
    const session = await requireSession(data.token);
    const table = tableName(data.table);
    await assertWriteAccess(session.user.id, table, data.action, data.filters, data.values);
    if ((data.action === "update" || data.action === "delete") && !data.filters?.length) {
      throw new Error("Operación bloqueada: falta indicar qué registros modificar");
    }
    await assertPeriodoAbierto(table, data.action, data.filters, data.values);
    if (table === "credenciales" && data.action !== "insert") {
      const vals: unknown[] = [];
      const w = appendFilters(data.filters, vals);
      await assertCredencialAccesible(
        session.user.id,
        (
          await query<Record<string, unknown>>(
            `select id, roles_permitidos from credenciales${w}`,
            vals,
          )
        ).rows,
      );
    }
    if (
      table === "credenciales" &&
      data.action === "update" &&
      data.values &&
      !Array.isArray(data.values) &&
      "secreto" in (data.values as Record<string, unknown>)
    ) {
      (data.values as Record<string, unknown>).last_rotated_at = new Date().toISOString();
      // La clave anterior queda en el historial (cifrada como estaba) para poder verla o restaurarla.
      const vals: unknown[] = [];
      const w = appendFilters(data.filters, vals);
      const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [session.user.id]);
      vals.push(session.user.id, actor?.full_name ?? "");
      await query(
        `insert into credenciales_historial (credencial_id, secreto_anterior, usuario_anterior, cambiado_por, cambiado_por_nombre)
         select id, secreto, usuario, $${vals.length - 1}::uuid, $${vals.length} from credenciales${w}${w ? " and" : " where"} secreto is not null and secreto <> ''`,
        vals,
      ).catch((e) => console.error("[credenciales] no se pudo guardar la clave anterior:", e.message));
    }
    if (table === "role_permissions" || table === "roles") invalidatePermissionCache();
    if (table === "user_roles" || table === "profiles") invalidateAuthCache();
    const values: unknown[] = [];
    const where = appendFilters(data.filters, values);

    if (data.action === "delete") {
      const before = await query<Record<string, unknown>>(`select * from ${table}${where}`, values);
      if (table === "inventario" && before.rows.length > 0) {
        const ids = before.rows
          .map((row) => row.id)
          .filter(Boolean)
          .map(String);
        if (ids.length > 0)
          await query(`delete from inventario_controles where inventario_id = any($1::uuid[])`, [
            ids,
          ]);
      }
      if (table === "toner_pedidos" && before.rows.length > 0) {
        const ids = before.rows
          .map((row) => row.id)
          .filter(Boolean)
          .map(String);
        if (ids.length > 0)
          await query(`delete from toner_pedido_items where pedido_id = any($1::uuid[])`, [ids]);
      }
      await query(`delete from ${table}${where}`, values);
      await writeAudit(session.user.id, table, "eliminar", before.rows);
      return { data: null, error: null };
    }

    if (data.action === "update") {
      let payload = { ...(data.values as Record<string, unknown>) };
      for (const campo of CAMPOS_AUTOR) delete payload[campo];
      delete payload.id;
      if (TABLAS_CON_SECRETO.has(table)) payload = prepareCredentialPayload(payload);
      if (table === "wiki_docs") await snapshotWikiDoc(session.user.id, data.filters);
      const assignments = Object.keys(payload).map((key) => {
        values.push(payload[key]);
        return `${cleanIdentifier(key)} = $${values.length}`;
      });
      if (assignments.length === 0) throw new Error("Sin datos para actualizar");
      let antes: Record<string, unknown>[] = [];
      if (table === "oficina_contactos") {
        const prevValues: unknown[] = [];
        const prevWhere = appendFilters(data.filters, prevValues);
        antes = (
          await query<Record<string, unknown>>(
            `select * from oficina_contactos${prevWhere}`,
            prevValues,
          )
        ).rows;
      }
      if (table === "sistema_actualizaciones") {
        const prevValues: unknown[] = [];
        const prevWhere = appendFilters(data.filters, prevValues);
        antes = (
          await query<Record<string, unknown>>(
            `select id, estado, responsable_id from sistema_actualizaciones${prevWhere}`,
            prevValues,
          )
        ).rows;
      }
      if (table === "tareas" || table === "guardia_intercambios") {
        const prevValues: unknown[] = [];
        const prevWhere = appendFilters(data.filters, prevValues);
        antes = (
          await query<Record<string, unknown>>(
            table === "tareas"
              ? `select id, asignado_a, estado from tareas${prevWhere}`
              : `select id, estado from guardia_intercambios${prevWhere}`,
            prevValues,
          )
        ).rows;
      }
      const result = await query<Record<string, unknown>>(
        `update ${table} set ${assignments.join(", ")}${where} returning *`,
        values,
      );
      if (table === "tareas" || table === "sistema_actualizaciones" || table === "guardia_intercambios")
        await notificarCambios(table, "update", session.user.id, result.rows, antes);
      if (table === "oficina_contactos")
        await registrarHistorialContactos(session.user.id, antes, result.rows);
      await writeAudit(session.user.id, table, "editar", result.rows, {
        campos: Object.keys(payload).filter((k) => k !== "secreto"),
      });
      return { data: null, count: result.rowCount ?? 0, error: null };
    }

    let rows = Array.isArray(data.values) ? data.values : [data.values as Record<string, unknown>];
    if (!rows.length || !rows[0]) throw new Error("Sin datos para insertar");
    if (rows.length > 1000) throw new Error("Demasiados registros en una sola operación");
    // Quién hizo algo lo decide el servidor, no el navegador (evita suplantar a otro usuario).
    rows = rows.map((row) => forzarAutor(row, session.user.id));
    if (TABLAS_CON_SECRETO.has(table)) rows = rows.map((row) => prepareCredentialPayload(row));
    if (table === "tareas") {
      const prepared: Record<string, unknown>[] = [];
      for (const row of rows) prepared.push(await assignTicketNumero(row));
      rows = prepared;
    }
    const cols = Object.keys(rows[0]).map(cleanIdentifier);
    const placeholders = rows.map((row) => {
      const parts = cols.map((col) => {
        values.push(row[col]);
        return `$${values.length}`;
      });
      return `(${parts.join(", ")})`;
    });
    const result = await query(
      `insert into ${table} (${cols.join(", ")}) values ${placeholders.join(", ")} returning *`,
      values,
    );
    await writeAudit(session.user.id, table, "crear", result.rows);
    if (table === "oficina_contactos")
      await registrarHistorialContactos(session.user.id, [], result.rows);
    if (table === "tareas" || table === "tarea_comentarios" || table === "guardia_intercambios" || table === "sistema_actualizaciones")
      await notificarCambios(table, "insert", session.user.id, result.rows);
    const out = sanitizeRows(table, result.rows);
    return { data: out.length === 1 ? out[0] : out, error: null };
  });

export const apiRpc = createServerFn({ method: "POST" })
  .validator((data: { token?: string | null; name: string; args?: Record<string, any> }) => data)
  .handler(async ({ data }): Promise<{ data: any; error: null }> => {
    const session = await requireSession(data.token);
    if (data.name === "has_role") {
      const row = await one<{ ok: boolean }>(
        `select exists(select 1 from user_roles where user_id = $1 and role = $2) as ok`,
        [data.args?._user_id, data.args?._role],
      );
      return { data: !!row?.ok, error: null };
    }
    if (data.name === "directorio_usuarios") {
      const result = await query(
        `select p.id, p.full_name, p.email, p.username, ur.role from profiles p left join lateral (select role from user_roles where user_id = p.id order by case role when 'administrador' then 1 when 'tecnico' then 2 else 3 end limit 1) ur on true order by p.full_name`,
      );
      return { data: result.rows, error: null };
    }
    if (data.name === "directorio_personas") {
      // Directorio de Oficina: personas activas con lo que cargaron en Mi perfil.
      const result = await query(
        `select p.id, p.full_name, p.cargo, p.telefono, p.interno, p.avatar_url, p.email
           from profiles p join app_users u on u.id = p.id
          where coalesce(u.activo, true) order by p.full_name`,
      );
      return { data: result.rows, error: null };
    }
    if (data.name === "audit_actores") {
      if (!(await hasModulePermission(session.user.id, "auditoria", "ver")))
        throw new Error("Tu rol no tiene permiso para ver la auditoría");
      const result = await query(
        `select id as actor_id, full_name as actor_nombre, email as actor_email from profiles order by full_name`,
      );
      return { data: result.rows, error: null };
    }
    if (data.name === "revelar_credencial") {
      if (!(await hasModulePermission(session.user.id, "credenciales", "ver")))
        throw new Error("Tu rol no tiene permiso para ver credenciales");
      const id = String(data.args?._id ?? "");
      if (!id) throw new Error("Falta el id de credencial");
      const row = await one<Record<string, unknown>>(`select * from credenciales where id = $1`, [
        id,
      ]);
      if (!row) throw new Error("Credencial inexistente");
      await assertCredencialAccesible(session.user.id, [row]);
      const secreto = decryptSecret(row.secreto as string | null);
      try {
        await query(`update credenciales set last_revealed_at = now() where id = $1`, [id]);
      } catch {
        /* optional col */
      }
      await writeAudit(session.user.id, "credenciales", "revelar", [row], {
        via: String(data.args?._via ?? "ui"),
      });
      return {
        data: { id: row.id, servicio: row.servicio, usuario: row.usuario, secreto },
        error: null,
      };
    }
    if (data.name === "historial_credencial") {
      // Quién la vio, copió o cambió; claves anteriores (sin mostrarlas) y con quién está compartida.
      if (!(await hasModulePermission(session.user.id, "credenciales", "ver")))
        throw new Error("Tu rol no tiene permiso para ver credenciales");
      const id = String(data.args?._id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Credencial inválida");
      const row = await one<Record<string, unknown>>(`select id, roles_permitidos from credenciales where id = $1`, [id]);
      if (!row) throw new Error("Credencial inexistente");
      await assertCredencialAccesible(session.user.id, [row]);
      const [eventos, versiones, accesos] = await Promise.all([
        query(
          `select accion, actor_nombre, created_at, detalle->>'via' as via, detalle->>'version' as version
             from audit_log where modulo = 'credenciales' and entidad_id::text = $1 order by created_at desc limit 100`,
          [id],
        ),
        query(
          `select id, usuario_anterior, cambiado_por_nombre, created_at from credenciales_historial where credencial_id = $1 order by created_at desc limit 30`,
          [id],
        ),
        query(
          `select a.id, a.user_id, p.full_name, a.hasta, a.motivo, a.creado_por_nombre, a.created_at, a.revocado_at,
                  (a.revocado_at is null and (a.hasta is null or a.hasta > now())) as vigente
             from credencial_accesos a join profiles p on p.id = a.user_id
            where a.credencial_id = $1 order by vigente desc, a.created_at desc limit 50`,
          [id],
        ),
      ]);
      return { data: { eventos: eventos.rows, versiones: versiones.rows, accesos: accesos.rows }, error: null };
    }
    if (data.name === "revelar_version_credencial" || data.name === "restaurar_version_credencial") {
      const restaurar = data.name === "restaurar_version_credencial";
      if (!(await hasModulePermission(session.user.id, "credenciales", restaurar ? "editar" : "ver")))
        throw new Error(restaurar ? "Tu rol no puede editar credenciales" : "Tu rol no tiene permiso para ver credenciales");
      const vid = String(data.args?._id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(vid)) throw new Error("Versión inválida");
      const v = await one<{ credencial_id: string; secreto_anterior: string | null; created_at: string }>(
        `select credencial_id, secreto_anterior, created_at from credenciales_historial where id = $1`,
        [vid],
      );
      if (!v) throw new Error("Esa versión ya no existe");
      const cred = await one<Record<string, unknown>>(`select * from credenciales where id = $1`, [v.credencial_id]);
      if (!cred) throw new Error("Credencial inexistente");
      await assertCredencialAccesible(session.user.id, [cred]);
      if (!restaurar) {
        const secreto = decryptSecret(v.secreto_anterior);
        await writeAudit(session.user.id, "credenciales", "revelar", [cred], { via: "version", version: vid });
        return { data: { secreto }, error: null };
      }
      const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [session.user.id]);
      // La actual pasa al historial y la elegida vuelve a ser la vigente (ya está cifrada).
      await query(
        `insert into credenciales_historial (credencial_id, secreto_anterior, usuario_anterior, cambiado_por, cambiado_por_nombre)
         select id, secreto, usuario, $2::uuid, $3 from credenciales where id = $1 and secreto is not null and secreto <> ''`,
        [v.credencial_id, session.user.id, actor?.full_name ?? ""],
      );
      await query(`update credenciales set secreto = $2, last_rotated_at = now(), updated_at = now() where id = $1`, [
        v.credencial_id,
        v.secreto_anterior,
      ]);
      await writeAudit(session.user.id, "credenciales", "editar", [cred], { restaurada: true, version: vid });
      return { data: { ok: true }, error: null };
    }
    if (data.name === "compartir_credencial" || data.name === "revocar_acceso_credencial") {
      if (!(await hasModulePermission(session.user.id, "credenciales", "editar")))
        throw new Error("Tu rol no puede compartir credenciales");
      const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [session.user.id]);
      if (data.name === "revocar_acceso_credencial") {
        const aid = String(data.args?._id ?? "");
        const r = await one<{ credencial_id: string; user_id: string }>(
          `update credencial_accesos set revocado_at = now() where id = $1 and revocado_at is null returning credencial_id, user_id`,
          [aid],
        );
        if (!r) throw new Error("Ese acceso ya no está vigente");
        const cred = await one<Record<string, unknown>>(`select * from credenciales where id = $1`, [r.credencial_id]);
        if (cred) await writeAudit(session.user.id, "credenciales", "editar", [cred], { acceso_revocado: r.user_id });
        return { data: { ok: true }, error: null };
      }
      const id = String(data.args?._id ?? "");
      const usuario = String(data.args?._user_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(usuario)) throw new Error("Datos inválidos");
      const horas = Number(data.args?._horas);
      const hasta = Number.isFinite(horas) && horas > 0 ? new Date(Date.now() + Math.min(horas, 24 * 366) * 3600_000).toISOString() : null;
      const motivo = String(data.args?._motivo ?? "").trim().slice(0, 300) || null;
      const cred = await one<Record<string, unknown>>(`select * from credenciales where id = $1`, [id]);
      if (!cred) throw new Error("Credencial inexistente");
      await assertCredencialAccesible(session.user.id, [cred]);
      if (!(await hasModulePermission(usuario, "credenciales", "ver")))
        throw new Error("Esa persona no tiene acceso al módulo Credenciales: dale permiso con su rol primero.");
      // Si ya tenía uno vigente, se reemplaza por el nuevo.
      await query(`update credencial_accesos set revocado_at = now() where credencial_id = $1 and user_id = $2 and revocado_at is null`, [id, usuario]);
      await query(
        `insert into credencial_accesos (credencial_id, user_id, hasta, motivo, creado_por, creado_por_nombre) values ($1, $2, $3, $4, $5, $6)`,
        [id, usuario, hasta, motivo, session.user.id, actor?.full_name ?? ""],
      );
      await writeAudit(session.user.id, "credenciales", "editar", [cred], { compartida_con: usuario, hasta });
      await notificar([
        {
          userId: usuario,
          tipo: "clave",
          titulo: `Te compartieron la credencial «${String(cred.servicio)}»`,
          cuerpo: hasta ? `Hasta el ${new Date(hasta).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}` : "Sin vencimiento",
          link: "/credenciales",
          actorNombre: actor?.full_name ?? "",
        },
      ]).catch(() => {});
      return { data: { ok: true, hasta }, error: null };
    }
    if (data.name === "revelar_contacto") {
      // Clave de un email de la empresa (Oficina → Agenda).
      if (!(await hasModulePermission(session.user.id, "oficina", "ver")))
        throw new Error("Tu rol no tiene permiso en Oficina");
      const id = String(data.args?._id ?? "");
      const row = await one<Record<string, unknown>>(
        `select * from oficina_contactos where id = $1`,
        [id],
      );
      if (!row) throw new Error("Contacto inexistente");
      const secreto = decryptSecret(row.secreto as string | null);
      await query(`update oficina_contactos set last_revealed_at = now() where id = $1`, [id]);
      await writeAudit(session.user.id, "oficina_contactos", "revelar", [row], {
        via: String(data.args?._via ?? "ui"),
      });
      return { data: { id: row.id, secreto }, error: null };
    }
    if (data.name === "mi_dia") {
      // Resumen personal para el inicio: mis tickets, la guardia de hoy, mi próxima guardia y mis pedidos.
      const uid = session.user.id;
      const yo = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [
        uid,
      ]);
      const nombre = (yo?.full_name ?? "").trim().toLowerCase();
      const r: Record<string, unknown> = {};
      if (await hasModulePermission(uid, "tareas", "ver")) {
        r.tickets = await one(
          `select count(*)::int abiertos,
                  count(*) filter (where vence_el = current_date)::int vencen_hoy,
                  count(*) filter (where vence_el < current_date)::int vencidos,
                  count(*) filter (where prioridad in ('critica', 'alta'))::int urgentes,
                  count(*) filter (where estado = 'asignado')::int sin_tomar
             from tareas where asignado_a = $1 and estado not in ('resuelto', 'cerrado', 'cancelado')`,
          [uid],
        ).catch(() => null);
      }
      // Las guardias propias se muestran siempre (es el turno de cada uno, aunque no vea el módulo).
      r.mis_guardias = await guardiasDeUsuario(uid, 60, 5).catch(() => []);
      if (await hasModulePermission(uid, "guardias", "ver")) {
        r.guardia_hoy =
          (
            await one<{ operador_nombre: string }>(
              `select operador_nombre from guardias where desde::date <= current_date and hasta::date > current_date and coalesce(notas, '') not ilike '%vacacion%' order by desde desc limit 1`,
            ).catch(() => null)
          )?.operador_nombre ?? null;
      }
      if (await isAdmin(uid).catch(() => false))
        r.intercambios =
          (
            await one<{ n: number }>(
              `select count(*)::int n from guardia_intercambios where estado = 'pendiente'`,
            ).catch(() => null)
          )?.n ?? 0;
      r.mis_versiones =
        (
          await one<{ n: number }>(
            `select count(*)::int n from sistema_actualizaciones where responsable_id = $1 and estado in ('pendiente', 'programada', 'en_curso', 'con_problemas')`,
            [uid],
          ).catch(() => null)
        )?.n ?? 0;
      if (await hasModulePermission(uid, "oficina", "ver")) {
        r.pedidos =
          (
            await one<{ n: number }>(
              `select count(*)::int n from insumos_pedidos where (created_by = $1 or lower(trim(solicitante_nombre)) = $2) and estado in ('enviado', 'aprobado', 'en_compra', 'comprado')`,
              [uid, nombre],
            ).catch(() => null)
          )?.n ?? 0;
        r.versiones_pendientes =
          (
            await one<{ n: number }>(
              `select count(*)::int n from sistema_actualizaciones where estado in ('pendiente', 'programada', 'en_curso')`,
            ).catch(() => null)
          )?.n ?? 0;
      }
      return { data: r, error: null };
    }
    if (data.name === "telegram_mi_vinculo") {
      const v = await one<{
        telegram_usuario: string | null;
        avisos_personales: boolean;
        created_at: string;
      }>(
        `select telegram_usuario, avisos_personales, created_at from telegram_vinculos where user_id = $1`,
        [session.user.id],
      ).catch(() => null);
      const bot = await one<{ ok: boolean }>(
        `select (valor->>'token') is not null ok from ajustes where clave = 'avisos_telegram'`,
      ).catch(() => null);
      return { data: { vinculado: !!v, ...(v ?? {}), bot_configurado: !!bot?.ok }, error: null };
    }
    if (data.name === "telegram_generar_codigo") {
      // Código corto de un solo uso: el usuario se lo manda al bot por privado con /vincular.
      const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const codigo = Array.from(
        randomUUID().replace(/-/g, "").slice(0, 6),
        (c) => letras[parseInt(c, 16) % letras.length],
      ).join("");
      await query(`delete from telegram_codigos where user_id = $1 or expira < now()`, [
        session.user.id,
      ]);
      await query(
        `insert into telegram_codigos (codigo, user_id, expira) values ($1, $2, now() + interval '10 minutes')`,
        [codigo, session.user.id],
      );
      return { data: { codigo }, error: null };
    }
    if (data.name === "telegram_desvincular") {
      await query(`delete from telegram_vinculos where user_id = $1`, [session.user.id]);
      return { data: true, error: null };
    }
    if (data.name === "telegram_avisos_personales") {
      await query(`update telegram_vinculos set avisos_personales = $2 where user_id = $1`, [
        session.user.id,
        data.args?._activo !== false,
      ]);
      return { data: true, error: null };
    }
    if (data.name === "avisos_externos_leer") {
      await assertAdmin(session.user.id);
      const v = (
        await one<{
          valor: {
            token?: string;
            chat_id?: string;
            eventos?: string[];
            opciones?: Record<string, unknown>;
          } | null;
        }>(`select valor from ajustes where clave = 'avisos_telegram'`).catch(() => null)
      )?.valor;
      const envios = await query(
        `select clave, evento, texto, ok, error, pendiente, enviado_at from bot_envios order by enviado_at desc limit 25`,
      ).catch(() => ({ rows: [] }));
      const vinculados = await query(
        `select p.full_name, v.telegram_usuario, v.avisos_personales from telegram_vinculos v join profiles p on p.id = v.user_id order by p.full_name`,
      ).catch(() => ({ rows: [] }));
      // El token nunca vuelve al navegador: solo se informa si está cargado.
      return {
        data: {
          tiene_token: !!v?.token,
          chat_id: v?.chat_id ?? "",
          eventos: v?.eventos ?? [...EVENTOS_EXTERNOS],
          opciones: v?.opciones ?? {},
          envios: envios.rows,
          vinculados: vinculados.rows,
        },
        error: null,
      };
    }
    if (data.name === "avisos_externos_guardar") {
      await assertAdmin(session.user.id);
      const previo = (
        await one<{ valor: { token?: string } | null }>(
          `select valor from ajustes where clave = 'avisos_telegram'`,
        ).catch(() => null)
      )?.valor;
      const tokenNuevo = String(data.args?._token ?? "").trim();
      if (tokenNuevo && !/^\d{5,}:[\w-]{20,}$/.test(tokenNuevo))
        throw new Error("El token del bot no tiene el formato de Telegram (números:letras)");
      const eventos = (Array.isArray(data.args?._eventos) ? data.args._eventos : []).filter(
        (e: unknown) => (EVENTOS_EXTERNOS as readonly string[]).includes(String(e)),
      );
      // Opciones del bot: solo las conocidas y con su tipo.
      const o = (data.args?._opciones ?? {}) as Record<string, unknown>;
      const hora = (v: unknown, d: string) =>
        /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : d;
      const opciones = {
        // Horario de envío automático: fuera de esta franja no sale nada solo (queda en cola).
        hora_desde: hora(o.hora_desde, "09:00"),
        hora_hasta: hora(o.hora_hasta, "22:00"),
        hora_resumen: hora(o.hora_resumen, "09:00"),
        hora_guardia: hora(o.hora_guardia, "19:30"),
        solo_habiles: o.solo_habiles !== false,
        sin_asignar_horas: Math.min(Math.max(Number(o.sin_asignar_horas) || 2, 1), 72),
        disco_pct: Math.min(Math.max(Number(o.disco_pct) || 90, 50), 99),
        comandos: o.comandos !== false,
      };
      const valor = {
        token: data.args?._quitar_token
          ? undefined
          : tokenNuevo
            ? encryptSecret(tokenNuevo)
            : previo?.token,
        chat_id: String(data.args?._chat_id ?? "")
          .trim()
          .slice(0, 40),
        eventos,
        opciones,
      };
      await query(
        `insert into ajustes (clave, valor, updated_at) values ('avisos_telegram', $1::jsonb, now()) on conflict (clave) do update set valor = excluded.valor, updated_at = now()`,
        [JSON.stringify(valor)],
      );
      await writeAudit(
        session.user.id,
        "ajustes",
        "editar",
        [{ id: "avisos_telegram" }],
        { entidad_desc: "Avisos por Telegram" },
        "configuracion",
      );
      return { data: true, error: null };
    }
    if (data.name === "avisos_externos_probar") {
      await assertAdmin(session.user.id);
      const r = await avisoExterno("prueba", "✅", "Prueba del Bot Sistema", [
        "Si ves este mensaje, los avisos van a llegar a este chat.",
        "Escribí /ayuda para ver los comandos.",
      ]);
      if (!r.ok) throw new Error(r.motivo);
      return { data: true, error: null };
    }
    if (data.name === "ajuste_leer") {
      // Solo ajustes que cualquiera puede ver; los de integraciones (tokens) quedan para el administrador.
      const clave = String(data.args?._clave ?? "");
      const publicos = ["tope_horas_extras"];
      if (!publicos.includes(clave)) await assertAdmin(session.user.id);
      const fila = await one<{ valor: unknown }>(`select valor from ajustes where clave = $1`, [
        clave,
      ]).catch(() => null);
      return { data: fila?.valor ?? null, error: null };
    }
    if (data.name === "ajuste_guardar") {
      await assertAdmin(session.user.id);
      const clave = String(data.args?._clave ?? "");
      if (!/^[a-z_]{3,40}$/.test(clave)) throw new Error("Ajuste inválido");
      await query(
        `insert into ajustes (clave, valor, updated_at) values ($1, $2::jsonb, now()) on conflict (clave) do update set valor = excluded.valor, updated_at = now()`,
        [clave, JSON.stringify(data.args?._valor ?? null)],
      );
      await writeAudit(
        session.user.id,
        "ajustes",
        "editar",
        [{ id: clave }],
        { entidad_desc: clave },
        "configuracion",
      );
      return { data: true, error: null };
    }
    if (data.name === "mis_preferencias") {
      const fila = await one<{ preferencias: Record<string, unknown> }>(
        `select coalesce(preferencias, '{}'::jsonb) preferencias from profiles where id = $1`,
        [session.user.id],
      ).catch(() => null);
      return { data: fila?.preferencias ?? {}, error: null };
    }
    if (data.name === "guardar_preferencias") {
      // Cada usuario guarda solo las suyas; se fusionan con las que ya tenía.
      const cambios = data.args?._preferencias;
      if (!cambios || typeof cambios !== "object" || Array.isArray(cambios))
        throw new Error("Preferencias inválidas");
      if (JSON.stringify(cambios).length > 20_000)
        throw new Error("Preferencias demasiado grandes");
      const fila = await one<{ preferencias: Record<string, unknown> }>(
        `update profiles set preferencias = coalesce(preferencias, '{}'::jsonb) || $2::jsonb where id = $1 returning preferencias`,
        [session.user.id, JSON.stringify(cambios)],
      );
      return { data: fila?.preferencias ?? {}, error: null };
    }
    if (data.name === "avisar_actualizacion_pendiente") {
      // Aviso al resto del área de que hay una versión para subir.
      if (!(await hasModulePermission(session.user.id, "oficina", "editar")))
        throw new Error("Tu rol no tiene permiso en Oficina");
      const a = await one<{ sistema: string; version: string | null }>(
        `select sistema, version from sistema_actualizaciones where id = $1`,
        [data.args?._id],
      );
      if (!a) throw new Error("Actualización inexistente");
      const actor = await one<{ full_name: string }>(
        `select full_name from profiles where id = $1`,
        [session.user.id],
      );
      const destinos = await query<{ id: string }>(
        `select distinct p.id from profiles p join user_roles ur on ur.user_id = p.id
           left join app_users au on au.id = p.id
          where p.id <> $1 and coalesce(au.activo, true) and ur.role in ('administrador', 'tecnico')`,
        [session.user.id],
      ).catch(() => ({ rows: [] as { id: string }[] }));
      await notificar(
        destinos.rows.map((d) => ({
          userId: d.id,
          tipo: "actualizacion",
          titulo: `Versión pendiente de subir: ${a.sistema}${a.version ? ` v${a.version}` : ""}`,
          cuerpo: "Registrada en Oficina → Actualizaciones de sistemas.",
          link: "/oficina?tab=actualizaciones",
          actorNombre: actor?.full_name ?? "",
        })),
      );
      await avisoExterno("version_pendiente", "🆕", "Versión pendiente de subir", [
        `Sistema: ${a.sistema}${a.version ? ` v${a.version}` : ""}`,
        `Registró: ${actor?.full_name ?? ""}`,
        "Oficina → Actualizaciones de sistemas",
      ]);
      return { data: { avisados: destinos.rows.length }, error: null };
    }
    if (data.name === "generar_tickets_recurrentes") {
      // Crea los tickets periódicos que ya tocan. Es idempotente: cada recurrente se "reserva"
      // moviendo su próxima fecha antes de crear el ticket, así dos pestañas no lo duplican.
      if (!(await hasModulePermission(session.user.id, "tareas", "ver")))
        return { data: { creados: 0 }, error: null };
      const hoy = await one<{ d: string }>(`select to_char(current_date, 'YYYY-MM-DD') d`);
      const vencidas = (
        await query<{
          id: string;
          proxima: string;
          frecuencia: Frecuencia;
          titulo: string;
          descripcion: string | null;
          tipo: string;
          prioridad: string;
          categoria: string;
          sector: string | null;
          asignado_a: string | null;
          dias_para_vencer: number | null;
          checklist: string[] | null;
        }>(
          `select id, to_char(proxima, 'YYYY-MM-DD') proxima, frecuencia, titulo, descripcion, tipo, prioridad, categoria, sector, asignado_a, dias_para_vencer, checklist
             from ticket_recurrentes where activo and proxima <= current_date order by proxima limit 50`,
        ).catch(() => ({ rows: [] }))
      ).rows;
      const creados: string[] = [];
      for (const r of vencidas) {
        const siguiente = proximaFecha(r.proxima, r.frecuencia, hoy?.d);
        const reservado = await one(
          `update ticket_recurrentes set proxima = $2, ultima_creada = now() where id = $1 and proxima = $3::date returning id`,
          [r.id, siguiente, r.proxima],
        );
        if (!reservado) continue;
        const fila = await assignTicketNumero({
          titulo: r.titulo,
          descripcion: r.descripcion,
          tipo: r.tipo,
          prioridad: r.prioridad,
          categoria: r.categoria,
          sector: r.sector,
          asignado_a: r.asignado_a,
          estado: r.asignado_a ? "asignado" : "nuevo",
          canal: "recurrente",
          solicitante_nombre: "Tarea programada",
        });
        const t = await one<{ id: string }>(
          `insert into tareas (titulo, descripcion, tipo, prioridad, categoria, sector, asignado_a, estado, canal, solicitante_nombre, numero, vence_el)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, case when $12::int is null then null else current_date + $12::int end) returning *`,
          [
            fila.titulo,
            fila.descripcion,
            fila.tipo,
            fila.prioridad,
            fila.categoria,
            fila.sector,
            fila.asignado_a,
            fila.estado,
            fila.canal,
            fila.solicitante_nombre,
            fila.numero ?? null,
            r.dias_para_vencer,
          ],
        );
        if (!t) continue;
        await query(`update ticket_recurrentes set ultimo_ticket_id = $2 where id = $1`, [
          r.id,
          t.id,
        ]);
        if (r.checklist?.length)
          await query(
            `insert into tarea_subtareas (tarea_id, titulo, orden) select $1, t, o - 1 from unnest($2::text[]) with ordinality as x(t, o)`,
            [t.id, r.checklist],
          );
        await writeAudit(
          session.user.id,
          "tareas",
          "crear",
          [t as unknown as Record<string, unknown>],
          { origen: "recurrente" },
        );
        await notificarCambios("tareas", "insert", session.user.id, [
          t as unknown as Record<string, unknown>,
        ]);
        creados.push(t.id);
      }
      return { data: { creados: creados.length }, error: null };
    }
    if (data.name === "checklist_resumen") {
      // Avance del checklist de varios tickets a la vez (para mostrarlo en la lista).
      if (!(await hasModulePermission(session.user.id, "tareas", "ver")))
        return { data: [], error: null };
      const ids = (Array.isArray(data.args?._ids) ? data.args._ids : [])
        .filter((x: unknown) => /^[0-9a-f-]{36}$/i.test(String(x)))
        .slice(0, 200);
      if (!ids.length) return { data: [], error: null };
      const r = await query(
        `select tarea_id, count(*)::int total, count(*) filter (where hecha)::int hechas from tarea_subtareas where tarea_id = any($1::uuid[]) group by tarea_id`,
        [ids],
      );
      return { data: r.rows, error: null };
    }
    if (data.name === "instructivos_sugeridos") {
      // Instructivos para una categoría de ticket: los que tienen esa etiqueta y los que más se vincularon
      // a tickets de la misma categoría.
      if (!(await hasModulePermission(session.user.id, "instructivos", "ver")))
        return { data: [], error: null };
      const categoria = String(data.args?._categoria ?? "").trim();
      if (!categoria) return { data: [], error: null };
      const result = await query(
        `with por_uso as (
           select ti.doc_id, count(*)::int n from tarea_instructivos ti join tareas t on t.id = ti.tarea_id
            where lower(t.categoria) = lower($1) group by ti.doc_id
         )
         select d.id, d.title, coalesce(u.n, 0) usos,
                exists (select 1 from unnest(coalesce(d.tags, '{}')) tg where lower(tg) = lower($1)) etiquetado
           from wiki_docs d left join por_uso u on u.doc_id = d.id
          where u.n is not null or exists (select 1 from unnest(coalesce(d.tags, '{}')) tg where lower(tg) = lower($1))
          order by etiquetado desc, usos desc, d.title limit 5`,
        [categoria],
      ).catch(() => ({ rows: [] }));
      return { data: result.rows, error: null };
    }
    if (data.name === "tendencias_dashboard") {
      // Esta semana contra la anterior (7 días corridos), solo de los módulos que el rol puede ver.
      const r: Record<string, unknown> = {};
      if (await hasModulePermission(session.user.id, "tareas", "ver")) {
        r.tickets = await one(
          `select count(*) filter (where created_at >= now() - interval '7 days')::int creados,
                  count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')::int creados_antes,
                  count(*) filter (where coalesce(resuelto_en, cerrado_en) >= now() - interval '7 days' and estado in ('resuelto','cerrado'))::int resueltos,
                  count(*) filter (where coalesce(resuelto_en, cerrado_en) >= now() - interval '14 days' and coalesce(resuelto_en, cerrado_en) < now() - interval '7 days' and estado in ('resuelto','cerrado'))::int resueltos_antes
             from tareas where created_at >= now() - interval '400 days'`,
        ).catch(() => null);
      }
      if (await hasModulePermission(session.user.id, "toners", "ver")) {
        r.toners = await one(
          `select coalesce(sum(cantidad) filter (where created_at >= now() - interval '7 days'), 0)::int usados,
                  coalesce(sum(cantidad) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days'), 0)::int usados_antes
             from toner_movimientos where tipo in ('uso','consumo','salida','reposicion') and created_at >= now() - interval '14 days'`,
        ).catch(() => null);
      }
      return { data: r, error: null };
    }
    if (data.name === "auditoria_buscar") {
      // Registro de auditoría paginado en el servidor, con búsqueda de texto y exportación del rango completo.
      if (!(await hasModulePermission(session.user.id, "auditoria", "ver")))
        throw new Error("Tu rol no tiene permiso en Auditoría");
      const a = data.args ?? {};
      const conds: string[] = [];
      const vals: unknown[] = [];
      const add = (sql: string, v: unknown) => {
        vals.push(v);
        conds.push(sql.replace("?", `$${vals.length}`));
      };
      if (a._actor) add("actor_id = ?::uuid", String(a._actor));
      if (a._modulo) add("modulo = ?", String(a._modulo));
      if (a._accion) add("accion = ?", String(a._accion));
      if (a._desde) add("created_at >= ?::timestamptz", String(a._desde));
      if (a._hasta) add("created_at <= ?::timestamptz", String(a._hasta));
      const texto = String(a._q ?? "").trim();
      if (texto) {
        vals.push(`%${texto.replace(/[%_]/g, "\\$&")}%`);
        const n = vals.length;
        conds.push(
          `(actor_nombre ilike $${n} or actor_email ilike $${n} or entidad_desc ilike $${n} or detalle::text ilike $${n})`,
        );
      }
      const where = conds.length ? ` where ${conds.join(" and ")}` : "";
      const resumen = await one<{
        total: number;
        criticas: number;
        usuarios: number;
        modulos: number;
      }>(
        `select count(*)::int total, count(*) filter (where accion = 'eliminar')::int criticas,
                count(distinct actor_id)::int usuarios, count(distinct modulo)::int modulos from audit_log${where}`,
        vals,
      );
      const exportar = !!a._exportar;
      const porPagina = exportar ? 20000 : Math.min(Math.max(Number(a._por_pagina) || 25, 10), 200);
      const pagina = exportar ? 1 : Math.max(Number(a._pagina) || 1, 1);
      const filas = await query(
        `select id, actor_id, actor_nombre, actor_email, modulo, accion, entidad_id, entidad_desc, detalle, created_at
           from audit_log${where} order by created_at desc limit ${porPagina} offset ${(pagina - 1) * porPagina}`,
        vals,
      );
      return { data: { rows: filas.rows, ...resumen }, error: null };
    }
    if (data.name === "salud_credenciales") {
      if (!(await hasModulePermission(session.user.id, "credenciales", "ver")))
        throw new Error("Tu rol no tiene permiso para ver credenciales");
      const vals: unknown[] = [];
      const where = await filtroRolCredenciales(session.user.id, "", vals);
      const filas = (
        await query<Record<string, unknown>>(
          `select id, secreto, coalesce(last_rotated_at, updated_at, created_at) as desde from credenciales${where}`,
          vals,
        )
      ).rows;
      const claves = new Map<string, string[]>();
      const salida: { id: string; repetida: number; dias: number; debil: boolean }[] = [];
      for (const f of filas) {
        let plano = "";
        try {
          plano = decryptSecret(f.secreto as string | null);
        } catch {
          plano = "";
        }
        if (plano) claves.set(plano, [...(claves.get(plano) ?? []), String(f.id)]);
        const tipos = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((r) => r.test(plano)).length;
        salida.push({
          id: String(f.id),
          repetida: 0,
          dias: f.desde
            ? Math.floor((Date.now() - new Date(String(f.desde)).getTime()) / 86_400_000)
            : 0,
          debil: !!plano && (plano.length < 10 || tipos < 3),
        });
      }
      const porId = new Map(salida.map((x) => [x.id, x]));
      for (const ids of claves.values())
        if (ids.length > 1) for (const id of ids) porId.get(id)!.repetida = ids.length - 1;
      return { data: salida, error: null };
    }
    if (data.name === "instructivos_sin_texto") {
      // PDFs cuyo texto todavía no se extrajo (o cambió el archivo): para buscar dentro de ellos.
      if (!(await hasModulePermission(session.user.id, "instructivos", "editar")))
        throw new Error("Tu rol no tiene permiso para editar Instructivos");
      const r = await query(
        `select d.id as doc_id, a.id as adjunto_id
           from wiki_docs d join wiki_attachments a on a.doc_id = d.id
          where d.texto_pdf_de is distinct from a.id
          order by d.updated_at desc limit 500`,
      ).catch(() => ({ rows: [] }));
      return { data: r.rows, error: null };
    }
    if (data.name === "guardar_texto_instructivo") {
      // Sin revisión ni auditoría: es un índice de búsqueda, no un cambio del documento.
      if (!(await hasModulePermission(session.user.id, "instructivos", "editar")))
        throw new Error("Tu rol no tiene permiso para editar Instructivos");
      const texto = String(data.args?._texto ?? "").slice(0, 300_000);
      await query(`update wiki_docs set texto_pdf = $2, texto_pdf_de = $3 where id = $1`, [
        String(data.args?._id ?? ""),
        texto,
        String(data.args?._adjunto ?? "") || null,
      ]);
      return { data: { ok: true }, error: null };
    }
    if (data.name === "programar_revision_instructivo") {
      // Próxima revisión dentro de N meses (0 = sin revisión periódica).
      if (!(await hasModulePermission(session.user.id, "instructivos", "editar")))
        throw new Error("Tu rol no tiene permiso para editar Instructivos");
      const meses = Math.min(Math.max(Math.floor(Number(data.args?._meses) || 0), 0), 36);
      const r = await query<Record<string, unknown>>(
        `update wiki_docs set review_by = case when $2 > 0 then current_date + make_interval(months => $2) else null end
          where id = $1 returning id, title, review_by`,
        [String(data.args?._id ?? ""), meses],
      );
      await writeAudit(session.user.id, "wiki_docs", "editar", r.rows, {
        campos: ["revisión"],
        meses,
      });
      return { data: r.rows[0] ?? null, error: null };
    }
    if (data.name === "antiguedad_claves_contactos") {
      if (!(await hasModulePermission(session.user.id, "oficina", "ver")))
        throw new Error("Tu rol no tiene permiso en Oficina");
      try {
        const r = await query(
          `select c.id,
                  coalesce((select max(h.created_at) from oficina_contactos_historial h where h.contacto_id = c.id and h.campo = 'secreto'),
                           c.created_at) as clave_desde
             from oficina_contactos c
            where coalesce(c.secreto, '') <> ''`,
        );
        return { data: r.rows, error: null };
      } catch {
        return { data: [], error: null };
      }
    }
    if (data.name === "solicitud_aceptar") {
      // Solicitud por QR aceptada: se crea el ticket (con los datos de quien la pidió) y queda vinculado.
      if (!(await hasModulePermission(session.user.id, "tareas", "crear")))
        throw new Error("Tu rol no puede crear tickets");
      const a = data.args ?? {};
      const id = String(a._id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Solicitud inválida");
      const prioridad = ["critica", "alta", "media", "baja"].includes(String(a._prioridad)) ? String(a._prioridad) : "media";
      const categoria = String(a._categoria ?? "Otro").trim().slice(0, 40) || "Otro";
      const asignado = /^[0-9a-f-]{36}$/i.test(String(a._asignado_a ?? "")) ? String(a._asignado_a) : null;
      const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [session.user.id]);
      // El número se toma antes de abrir la transacción (usa otra conexión).
      const fila = await assignTicketNumero({});
      const client = await pool.connect();
      let ticket: Record<string, unknown> | null = null;
      try {
        await client.query("begin");
        const s = (
          await client.query<{
            numero: number;
            estado: string;
            nombre: string;
            interno: string | null;
            descripcion: string;
            urgente: boolean;
            sector: string | null;
            lugar_nombre: string | null;
          }>(`select numero, estado, nombre, interno, descripcion, urgente, sector, lugar_nombre from solicitudes where id = $1 for update`, [id])
        ).rows[0];
        if (!s) throw new Error("La solicitud ya no existe");
        if (s.estado !== "nueva") throw new Error("Esa solicitud ya fue atendida por otra persona");
        const titulo =
          String(a._titulo ?? "").trim().slice(0, 140) ||
          `${s.lugar_nombre ?? s.sector ?? "Solicitud"} · ${s.descripcion.split(/\r?\n/)[0].slice(0, 90)}`;
        const descripcion = [
          s.descripcion,
          "",
          `— Solicitud #${s.numero} por QR${s.lugar_nombre ? ` desde ${s.lugar_nombre}` : ""}`,
          s.interno ? `Interno: ${s.interno}` : null,
        ]
          .filter((l) => l !== null)
          .join("\n");
        ticket = (
          await client.query(
            `insert into tareas (titulo, descripcion, tipo, prioridad, categoria, sector, asignado_a, estado, canal, solicitante_nombre, numero)
             values ($1, $2, 'pedido', $3, $4, $5, $6, $7, 'solicitud', $8, $9) returning *`,
            [
              titulo,
              descripcion,
              s.urgente && prioridad === "media" ? "alta" : prioridad,
              categoria,
              s.sector,
              asignado,
              asignado ? "asignado" : "nuevo",
              s.nombre,
              fila.numero ?? null,
            ],
          )
        ).rows[0];
        await client.query(
          `update solicitudes set estado = 'aceptada', tarea_id = $2, atendida_por = $3, atendida_por_nombre = $4, atendida_at = now() where id = $1`,
          [id, ticket?.id, session.user.id, actor?.full_name ?? ""],
        );
        await client.query("commit");
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
      await writeAudit(session.user.id, "tareas", "crear", [ticket as Record<string, unknown>], { origen: "solicitud" });
      await notificarCambios("tareas", "insert", session.user.id, [ticket as Record<string, unknown>]);
      return { data: { ticket: { id: ticket?.id, numero: ticket?.numero } }, error: null };
    }
    if (data.name === "solicitud_rechazar") {
      if (!(await hasModulePermission(session.user.id, "tareas", "editar")))
        throw new Error("Tu rol no puede atender solicitudes");
      const id = String(data.args?._id ?? "");
      const motivo = String(data.args?._motivo ?? "").trim().slice(0, 500);
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Solicitud inválida");
      if (motivo.length < 3) throw new Error("Escribí el motivo: lo va a ver quien la pidió");
      const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [session.user.id]);
      const r = await one<{ id: string; numero: number }>(
        `update solicitudes set estado = 'rechazada', motivo = $2, atendida_por = $3, atendida_por_nombre = $4, atendida_at = now()
          where id = $1 and estado = 'nueva' returning id, numero`,
        [id, motivo, session.user.id, actor?.full_name ?? ""],
      );
      if (!r) throw new Error("Esa solicitud ya fue atendida por otra persona");
      await writeAudit(session.user.id, "solicitudes", "editar", [{ id: r.id, numero: r.numero, estado: "rechazada" }], { motivo });
      return { data: { ok: true }, error: null };
    }
    if (data.name === "registrar_cambio_toner") {
      // Cambio de tóner en una impresora: entra uno del depósito (se descuenta 1 del stock) y se retira el que
      // estaba (se descarta). Todo en una transacción para que el stock y el estado de los códigos no se desfasen.
      if (!(await hasModulePermission(session.user.id, "toners", "crear")))
        throw new Error("Tu rol no puede registrar cambios de tóner");
      const a = data.args ?? {};
      const txt = (v: unknown, max = 200) => {
        const t = String(v ?? "").trim();
        return t ? t.slice(0, max) : null;
      };
      const sector = txt(a._sector, 120);
      if (!sector) throw new Error("Indicá el sector");
      const fecha = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(String(a._fecha ?? ""))
        ? String(a._fecha)
        : null;
      const activoId = /^[0-9a-f-]{36}$/i.test(String(a._activo_id ?? ""))
        ? String(a._activo_id)
        : null;
      const actor = await one<{ full_name: string }>(
        `select full_name from profiles where id = $1`,
        [session.user.id],
      );
      const tecnicoId = /^[0-9a-f-]{36}$/i.test(String(a._tecnico_id ?? ""))
        ? String(a._tecnico_id)
        : session.user.id;
      const tecnico = txt(a._tecnico_nombre, 120) ?? actor?.full_name ?? "";
      const codigoEntra = txt(a._codigo_entra, 40);
      const codigoSale = txt(a._codigo_sale, 40);
      const client = await pool.connect();
      try {
        await client.query("begin");
        const cuando = (
          await client.query<{ f: string }>(`select coalesce($1::timestamptz, now()) f`, [fecha])
        ).rows[0].f;
        // Tóner que entra: se elige el modelo (de ahí sale el descuento) y el código, si tiene, tiene que ser de ese modelo y estar en el depósito.
        let modeloId = /^[0-9a-f-]{36}$/i.test(String(a._modelo_id ?? ""))
          ? String(a._modelo_id)
          : null;
        let unidadEntra: { id: string; codigo: string; modelo_id: string } | null = null;
        if (codigoEntra) {
          const u = (
            await client.query<{
              id: string;
              codigo: string;
              modelo_id: string;
              estado: string;
              instalada_sector: string | null;
              instalada_at: string | null;
            }>(
              `select id, codigo, modelo_id, estado, instalada_sector, instalada_at from toner_unidades where upper(codigo) = upper($1) for update`,
              [codigoEntra],
            )
          ).rows[0];
          if (!u)
            throw new Error(
              `El código ${codigoEntra} no existe. Revisalo o cargalo sin código eligiendo el modelo.`,
            );
          if (u.estado !== "en_stock")
            throw new Error(
              u.estado === "instalada"
                ? `El ${u.codigo} ya figura instalado${u.instalada_sector ? ` en ${u.instalada_sector}` : ""}${u.instalada_at ? ` desde el ${new Date(u.instalada_at).toLocaleDateString("es-AR")}` : ""}.`
                : `El ${u.codigo} no está en el depósito (${u.estado}).`,
            );
          if (modeloId && u.modelo_id !== modeloId) {
            const nombres = (
              await client.query<{ id: string; nombre: string }>(
                `select id, nombre from toner_modelos where id = any($1::uuid[])`,
                [[u.modelo_id, modeloId]],
              )
            ).rows;
            const n = (id: string) => nombres.find((x) => x.id === id)?.nombre ?? "otro modelo";
            throw new Error(
              `El ${u.codigo} es un ${n(u.modelo_id)}, no un ${n(modeloId)}. Revisá el modelo o el código.`,
            );
          }
          unidadEntra = u;
          modeloId = u.modelo_id;
        }
        if (!modeloId) throw new Error("Indicá el código del tóner que entra o elegí el modelo");
        const modelo = (
          await client.query<{ nombre: string; stock: number }>(
            `select nombre, stock from toner_modelos where id = $1 for update`,
            [modeloId],
          )
        ).rows[0];
        if (!modelo) throw new Error("Modelo inexistente");
        if (modelo.stock < 1)
          throw new Error(
            `En el sistema no queda stock de ${modelo.nombre}. Cargá el ingreso al depósito antes de registrar el cambio.`,
          );
        // Descuento automático del depósito.
        const mov = (
          await client.query<{ id: string }>(
            `insert into toner_movimientos (modelo_id, tipo, cantidad, sector, responsable, toner_entra, toner_sale, notas, activo_id, created_at)
             values ($1, 'uso', 1, $2, $3, $4, $5, 'Cambio de tóner', $6, $7) returning id`,
            [modeloId, sector, tecnico, unidadEntra?.codigo ?? null, codigoSale, activoId, cuando],
          )
        ).rows[0];
        if (unidadEntra)
          await client.query(
            `update toner_unidades set estado = 'instalada', instalada_at = $2, instalada_sector = $3, instalada_activo_id = $4,
                    usado_at = $2, usado_sector = $3, usado_por_nombre = $5, movimiento_id = $6 where id = $1`,
            [unidadEntra.id, cuando, sector, activoId, tecnico, mov.id],
          );
        // Tóner que se retira: si tiene código se marca retirado y se calcula cuánto duró.
        let unidadSaleId: string | null = null;
        let duracion: number | null = null;
        if (codigoSale) {
          const s = (
            await client.query<{ id: string; instalada_at: string | null }>(
              `select id, instalada_at from toner_unidades where upper(codigo) = upper($1) for update`,
              [codigoSale],
            )
          ).rows[0];
          if (s) {
            unidadSaleId = s.id;
            if (s.instalada_at)
              duracion = Math.max(
                0,
                Math.round(
                  (new Date(cuando).getTime() - new Date(s.instalada_at).getTime()) / 86_400_000,
                ),
              );
            await client.query(
              `update toner_unidades set estado = 'retirada', retirada_at = $2 where id = $1`,
              [s.id, cuando],
            );
          }
        }
        // Sin código conocido: lo que pasó desde el cambio anterior en el mismo lugar (impresora o sector + modelo).
        if (duracion == null) {
          const prev = (
            await client.query<{ fecha: string }>(
              `select fecha from toner_cambios
                where fecha < $1 and (case when $2::uuid is not null then activo_id = $2::uuid else activo_id is null and lower(sector) = lower($3) and modelo_id = $4 end)
                order by fecha desc limit 1`,
              [cuando, activoId, sector, modeloId],
            )
          ).rows[0];
          if (prev)
            duracion = Math.max(
              0,
              Math.round(
                (new Date(cuando).getTime() - new Date(prev.fecha).getTime()) / 86_400_000,
              ),
            );
        }
        const cambio = (
          await client.query<Record<string, unknown>>(
            `insert into toner_cambios (fecha, sector, activo_id, modelo_id, unidad_entra_id, codigo_entra, unidad_sale_id, codigo_sale, duracion_dias, tecnico_id, tecnico_nombre, observacion, movimiento_id, created_by)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning *`,
            [
              cuando,
              sector,
              activoId,
              modeloId,
              unidadEntra?.id ?? null,
              unidadEntra?.codigo ?? null,
              unidadSaleId,
              codigoSale,
              duracion,
              tecnicoId,
              tecnico,
              txt(a._observacion, 500),
              mov.id,
              session.user.id,
            ],
          )
        ).rows[0];
        if (activoId)
          await client.query(`update inventario set toner_modelo_id = $2 where id = $1`, [
            activoId,
            modeloId,
          ]);
        await client.query("commit");
        await writeAudit(
          session.user.id,
          "toner_cambios",
          "crear",
          [{ id: cambio.id, sector, modelo: modelo.nombre }],
          { codigo_entra: unidadEntra?.codigo ?? null, codigo_sale: codigoSale },
        );
        return {
          data: { cambio, modelo: modelo.nombre, stock: modelo.stock - 1, duracion },
          error: null,
        };
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    if (data.name === "anular_cambio_toner") {
      // Deshace un cambio cargado por error: devuelve la unidad al depósito y el stock.
      if (!(await hasModulePermission(session.user.id, "toners", "eliminar")))
        throw new Error("Tu rol no puede anular cambios");
      const id = String(data.args?._id ?? "");
      const client = await pool.connect();
      try {
        await client.query("begin");
        const c = (
          await client.query<{
            id: string;
            modelo_id: string;
            unidad_entra_id: string | null;
            unidad_sale_id: string | null;
            sector: string;
          }>(`select * from toner_cambios where id = $1 for update`, [id])
        ).rows[0];
        if (!c) throw new Error("Cambio inexistente");
        await client.query(
          `insert into toner_movimientos (modelo_id, tipo, cantidad, sector, notas, motivo) values ($1, 'ingreso', 1, $2, 'Anulación de un cambio de tóner', 'anulacion')`,
          [c.modelo_id, c.sector],
        );
        if (c.unidad_entra_id)
          await client.query(
            `update toner_unidades set estado = 'en_stock', instalada_at = null, instalada_sector = null, instalada_activo_id = null, usado_at = null, usado_sector = null where id = $1`,
            [c.unidad_entra_id],
          );
        if (c.unidad_sale_id)
          await client.query(
            `update toner_unidades set estado = 'instalada', retirada_at = null where id = $1`,
            [c.unidad_sale_id],
          );
        await client.query(`delete from toner_cambios where id = $1`, [id]);
        await client.query("commit");
        await writeAudit(session.user.id, "toner_cambios", "eliminar", [{ id, sector: c.sector }], {
          accion: "anular",
        });
        return { data: true, error: null };
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    if (data.name === "sacar_toner_deposito") {
      // Salida del depósito que no es un cambio en una impresora (otra sede, falla, préstamo, ajuste): con motivo.
      if (!(await hasModulePermission(session.user.id, "toners", "editar")))
        throw new Error("Tu rol no puede sacar tóners del depósito");
      const a = data.args ?? {};
      const modeloId = String(a._modelo_id ?? "");
      const cantidad = Math.floor(Number(a._cantidad) || 0);
      const motivo = String(a._motivo ?? "")
        .trim()
        .slice(0, 40);
      if (!/^[0-9a-f-]{36}$/i.test(modeloId) || cantidad < 1)
        throw new Error("Elegí el modelo y la cantidad");
      if (!motivo) throw new Error("Indicá el motivo");
      const detalle = String(a._detalle ?? "")
        .trim()
        .slice(0, 300);
      const codigos = (Array.isArray(a._codigos) ? a._codigos : [])
        .map((c: unknown) => String(c).trim())
        .filter(Boolean)
        .slice(0, 200);
      const actor =
        (
          await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [
            session.user.id,
          ])
        )?.full_name ?? "";
      const client = await pool.connect();
      try {
        await client.query("begin");
        const m = (
          await client.query<{ nombre: string; stock: number }>(
            `select nombre, stock from toner_modelos where id = $1 for update`,
            [modeloId],
          )
        ).rows[0];
        if (!m) throw new Error("Modelo inexistente");
        if (m.stock < cantidad)
          throw new Error(`Solo hay ${m.stock} de ${m.nombre} en el depósito`);
        await client.query(
          `insert into toner_movimientos (modelo_id, tipo, cantidad, responsable, sector, notas, motivo, toner_entra) values ($1, 'salida', $2, $3, $4, $5, $6, $7)`,
          [
            modeloId,
            cantidad,
            String(a._responsable ?? "").trim() || actor,
            String(a._destino ?? "").trim() || null,
            detalle || null,
            motivo,
            codigos.join(", ") || null,
          ],
        );
        if (codigos.length)
          await client.query(
            `update toner_unidades set estado = 'baja', baja_motivo = $3, retirada_at = now() where modelo_id = $1 and upper(codigo) = any($2::text[]) and estado = 'en_stock'`,
            [modeloId, codigos.map((c: string) => c.toUpperCase()), motivo],
          );
        await client.query("commit");
        await writeAudit(
          session.user.id,
          "toner_movimientos",
          "crear",
          [{ id: modeloId, modelo: m.nombre, cantidad, motivo }],
          { accion: "salida" },
        );
        return { data: { stock: m.stock - cantidad }, error: null };
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    if (data.name === "vida_codigo_toner") {
      // Historia de un código: cuándo se generó, dónde se instaló, cuándo se retiró y cuánto duró.
      if (!(await hasModulePermission(session.user.id, "toners", "ver")))
        throw new Error("Tu rol no tiene permiso en Tóners");
      const codigo = String(data.args?._codigo ?? "").trim();
      const u = await one<Record<string, unknown>>(
        `select u.*, m.nombre modelo, i.codigo activo_codigo, coalesce(nullif(i.descripcion, ''), i.nombre) activo_nombre
           from toner_unidades u join toner_modelos m on m.id = u.modelo_id left join inventario i on i.id = u.instalada_activo_id
          where upper(u.codigo) = upper($1)`,
        [codigo],
      );
      if (!u) return { data: null, error: null };
      const cambios = await query(
        `select c.fecha, c.sector, c.tecnico_nombre, c.codigo_entra, c.codigo_sale, c.duracion_dias, c.observacion,
                i.codigo activo_codigo, coalesce(nullif(i.descripcion, ''), i.nombre) activo_nombre
           from toner_cambios c left join inventario i on i.id = c.activo_id
          where c.unidad_entra_id = $1 or c.unidad_sale_id = $1 order by c.fecha`,
        [u.id],
      );
      return { data: { unidad: u, cambios: cambios.rows }, error: null };
    }
    if (data.name === "estadisticas_toner") {
      // Consumo real a partir de los cambios: cuánto dura cada tóner, qué lugar consume más y cuándo toca el próximo cambio.
      if (!(await hasModulePermission(session.user.id, "toners", "ver")))
        throw new Error("Tu rol no tiene permiso en Tóners");
      const dias = Math.min(Math.max(Number(data.args?._dias) || 90, 7), 730);
      const sector = String(data.args?._sector ?? "").trim() || null;
      const modelo = /^[0-9a-f-]{36}$/i.test(String(data.args?._modelo_id ?? ""))
        ? String(data.args?._modelo_id)
        : null;
      const filtro = `($2::text is null or lower(c.sector) = lower($2)) and ($3::uuid is null or c.modelo_id = $3::uuid)`;
      const args = [dias, sector, modelo];
      const kpis = await one(
        `select count(*) filter (where c.fecha >= now() - $1::int * interval '1 day')::int cambios,
                count(*) filter (where c.fecha >= now() - 2 * $1::int * interval '1 day' and c.fecha < now() - $1::int * interval '1 day')::int cambios_antes,
                round(avg(c.duracion_dias) filter (where c.fecha >= now() - $1::int * interval '1 day' and c.duracion_dias > 0))::int duracion,
                count(distinct lower(c.sector)) filter (where c.fecha >= now() - $1::int * interval '1 day')::int sectores,
                count(distinct c.activo_id) filter (where c.fecha >= now() - $1::int * interval '1 day')::int impresoras
           from toner_cambios c where ${filtro}`,
        args,
      );
      const porMes = await query(
        `select to_char(date_trunc('month', c.fecha), 'YYYY-MM') mes, count(*)::int cambios, round(avg(c.duracion_dias) filter (where c.duracion_dias > 0))::int duracion
           from toner_cambios c where $1::int > 0 and c.fecha >= date_trunc('month', now()) - interval '11 months' and ${filtro}
          group by 1 order by 1`,
        args,
      );
      const sectores = await query(
        `select c.sector, count(*)::int cambios, round(avg(c.duracion_dias) filter (where c.duracion_dias > 0))::int duracion, max(c.fecha) ultimo,
                (array_agg(m.nombre order by c.fecha desc))[1] modelo,
                string_agg(distinct m.nombre, ', ') modelos,
                count(distinct c.activo_id)::int impresoras,
                count(*) filter (where c.fecha >= now() - interval '30 days')::int ult30
           from toner_cambios c join toner_modelos m on m.id = c.modelo_id
          where c.fecha >= now() - $1::int * interval '1 day' and ${filtro}
          group by c.sector order by cambios desc, c.sector limit 100`,
        args,
      );
      const impresoras = await query(
        `select i.id, i.codigo, coalesce(nullif(i.descripcion, ''), i.nombre) nombre, (array_agg(c.sector order by c.fecha desc))[1] sector,
                count(*)::int cambios, round(avg(c.duracion_dias) filter (where c.duracion_dias > 0))::int duracion, max(c.fecha) ultimo
           from toner_cambios c join inventario i on i.id = c.activo_id
          where c.fecha >= now() - $1::int * interval '1 day' and ${filtro}
          group by i.id, i.codigo, i.descripcion, i.nombre order by cambios desc limit 20`,
        args,
      );
      const modelos = await query(
        `select m.id, m.nombre, m.stock, m.stock_minimo, count(*)::int cambios, round(avg(c.duracion_dias) filter (where c.duracion_dias > 0))::int duracion
           from toner_cambios c join toner_modelos m on m.id = c.modelo_id
          where c.fecha >= now() - $1::int * interval '1 day' and ${filtro}
          group by m.id order by cambios desc`,
        args,
      );
      const tecnicos = await query(
        `select c.tecnico_nombre nombre, count(*)::int cambios from toner_cambios c where c.fecha >= now() - $1::int * interval '1 day' and ${filtro} group by 1 order by 2 desc limit 10`,
        args,
      );
      const semana = await query(
        `select extract(isodow from c.fecha)::int dia, count(*)::int cambios from toner_cambios c where c.fecha >= now() - $1::int * interval '1 day' and ${filtro} group by 1 order by 1`,
        args,
      );
      // Próximo cambio estimado por lugar (impresora, o sector + modelo): último cambio + duración promedio del lugar.
      const proximos = await query(
        `with lugares as (
           select coalesce(c.activo_id::text, lower(c.sector) || '|' || c.modelo_id::text) lugar,
                  (array_agg(c.sector order by c.fecha desc))[1] sector, (array_agg(c.activo_id order by c.fecha desc))[1] activo_id,
                  (array_agg(c.modelo_id order by c.fecha desc))[1] modelo_id, max(c.fecha) ultimo, count(*)::int cambios,
                  avg(c.duracion_dias) filter (where c.duracion_dias > 0) duracion
             from toner_cambios c where c.fecha >= now() - interval '540 days' and ${filtro.replace(/\$2/g, "$1").replace(/\$3/g, "$2")}
            group by 1
         )
         select l.sector, l.ultimo, l.cambios, round(l.duracion)::int duracion, m.nombre modelo, m.stock,
                i.codigo activo_codigo, coalesce(nullif(i.descripcion, ''), i.nombre) activo_nombre,
                (l.ultimo + make_interval(days => round(l.duracion)::int))::date::text proximo
           from lugares l join toner_modelos m on m.id = l.modelo_id left join inventario i on i.id = l.activo_id
          where l.duracion is not null
          order by proximo limit 25`,
        [sector, modelo],
      );
      return {
        data: {
          kpis,
          por_mes: porMes.rows,
          sectores: sectores.rows,
          impresoras: impresoras.rows,
          modelos: modelos.rows,
          tecnicos: tecnicos.rows,
          semana: semana.rows,
          proximos: proximos.rows,
          // Todos los sectores con cambios (sin filtros) para el selector de sector.
          lista_sectores: (
            await query<{ sector: string }>(
              `select min(sector) sector from toner_cambios group by lower(sector) order by 1`,
            )
          ).rows.map((r) => r.sector),
        },
        error: null,
      };
    }
    if (data.name === "pedido_toner") {
      // Todo el ciclo de un pedido de tóner en el servidor y en una transacción: así el stock no se ingresa
      // dos veces (doble clic, dos personas recibiendo) y cada paso queda en el historial del pedido.
      const accion = String(data.args?._accion ?? "");
      const pedidoId = String(data.args?._id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(pedidoId)) throw new Error("Pedido inválido");
      if (!(await hasModulePermission(session.user.id, "toners", "editar")))
        throw new Error("Tu rol no puede modificar pedidos de tóner");
      const actor =
        (
          await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [
            session.user.id,
          ])
        )?.full_name ?? "";
      const txt = (v: unknown, max = 500) => {
        const t = String(v ?? "").trim();
        return t ? t.slice(0, max) : null;
      };
      const fecha = (v: unknown) =>
        /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null;
      const dma = (f: string) => f.split("-").reverse().join("/");
      const client = await pool.connect();
      try {
        await client.query("begin");
        const ped = (
          await client.query<{ id: string; numero: number; estado: string }>(
            `select id, numero, estado from toner_pedidos where id = $1 for update`,
            [pedidoId],
          )
        ).rows[0];
        if (!ped) throw new Error("Pedido inexistente");
        const evento = (tipo: string, texto: string) =>
          client.query(
            `insert into toner_pedido_eventos (pedido_id, tipo, texto, autor_nombre) values ($1, $2, $3, $4)`,
            [pedidoId, tipo, texto, actor],
          );
        const abierto = ["borrador", "enviado", "confirmado", "parcial"].includes(ped.estado);
        let mensaje = "";

        if (accion === "enviar") {
          if (ped.estado !== "borrador") throw new Error("Solo se envía un pedido en borrador");
          const fe = fecha(data.args?._fecha_estimada);
          await client.query(
            `update toner_pedidos set estado = 'enviado', enviado_at = now(), fecha_estimada = coalesce($2::date, fecha_estimada), updated_at = now() where id = $1`,
            [pedidoId, fe],
          );
          await evento(
            "enviado",
            `Enviado al proveedor${fe ? ` · entrega estimada ${dma(fe)}` : ""}`,
          );
          mensaje = "Pedido enviado";
        } else if (accion === "confirmar") {
          if (!["enviado", "borrador"].includes(ped.estado))
            throw new Error("El pedido ya no está esperando confirmación");
          const orden = txt(data.args?._nro_orden, 80);
          const fe = fecha(data.args?._fecha_estimada);
          await client.query(
            `update toner_pedidos set estado = 'confirmado', confirmado_at = now(), enviado_at = coalesce(enviado_at, now()), nro_orden = coalesce($2, nro_orden), fecha_estimada = coalesce($3::date, fecha_estimada), updated_at = now() where id = $1`,
            [pedidoId, orden, fe],
          );
          await evento(
            "confirmado",
            `El proveedor confirmó el pedido${orden ? ` · orden ${orden}` : ""}${fe ? ` · entrega ${dma(fe)}` : ""}`,
          );
          mensaje = "Pedido confirmado";
        } else if (accion === "fecha") {
          const fe = fecha(data.args?._fecha_estimada);
          await client.query(
            `update toner_pedidos set fecha_estimada = $2::date, updated_at = now() where id = $1`,
            [pedidoId, fe],
          );
          await evento(
            "fecha",
            fe
              ? `Entrega estimada cambiada al ${dma(fe)}`
              : "Se quitó la fecha estimada de entrega",
          );
          mensaje = "Fecha actualizada";
        } else if (accion === "recibir") {
          if (!abierto) throw new Error(`El pedido está ${ped.estado}`);
          const items = (Array.isArray(data.args?._items) ? data.args._items : []) as {
            id: string;
            cantidad: number;
          }[];
          const remito = txt(data.args?._remito, 80);
          const responsable = txt(data.args?._responsable, 120) ?? actor;
          const detalle: string[] = [];
          let total = 0;
          for (const it of items) {
            const cant = Math.floor(Number(it.cantidad) || 0);
            if (cant <= 0 || !/^[0-9a-f-]{36}$/i.test(String(it.id))) continue;
            // Nunca se recibe más de lo que falta (evita sumar stock de más).
            const fila = (
              await client.query<{ modelo_id: string; nombre: string; falta: number }>(
                `select i.modelo_id, m.nombre, greatest(i.cantidad - i.cantidad_recibida, 0)::int falta
                   from toner_pedido_items i join toner_modelos m on m.id = i.modelo_id where i.id = $1 and i.pedido_id = $2`,
                [it.id, pedidoId],
              )
            ).rows[0];
            if (!fila) continue;
            const real = Math.min(cant, fila.falta);
            if (real <= 0) continue;
            await client.query(
              `update toner_pedido_items set cantidad_recibida = cantidad_recibida + $2 where id = $1`,
              [it.id, real],
            );
            await client.query(
              `insert into toner_movimientos (modelo_id, tipo, cantidad, responsable, notas) values ($1, 'ingreso', $2, $3, $4)`,
              [
                fila.modelo_id,
                real,
                responsable,
                `Recepción PED-${ped.numero}${remito ? ` · remito ${remito}` : ""}`,
              ],
            );
            detalle.push(`${fila.nombre} ×${real}`);
            total += real;
          }
          if (!total) throw new Error("No hay cantidades para recibir (o ya llegó todo)");
          const resto = (
            await client.query<{ falta: number }>(
              `select coalesce(sum(greatest(cantidad - cantidad_recibida, 0)), 0)::int falta from toner_pedido_items where pedido_id = $1`,
              [pedidoId],
            )
          ).rows[0].falta;
          const completo = resto === 0;
          await client.query(
            `update toner_pedidos set estado = $2, recibido_at = case when $3 then now() else recibido_at end, updated_at = now() where id = $1`,
            [pedidoId, completo ? "recibido" : "parcial", completo],
          );
          await evento(
            completo ? "recibido" : "parcial",
            `${completo ? "Recibido completo" : `Recepción parcial (faltan ${resto} u.)`}: ${detalle.join(", ")}${remito ? ` · remito ${remito}` : ""}`,
          );
          mensaje = completo
            ? `Recibido completo · +${total} u. al depósito`
            : `+${total} u. al depósito · faltan ${resto}`;
        } else if (accion === "cancelar") {
          if (!abierto) throw new Error(`El pedido está ${ped.estado}`);
          const motivo = txt(data.args?._motivo, 300);
          await client.query(
            `update toner_pedidos set estado = 'cancelado', cancelado_at = now(), motivo_cancelacion = $2, updated_at = now() where id = $1`,
            [pedidoId, motivo],
          );
          await evento("cancelado", `Pedido cancelado${motivo ? `: ${motivo}` : ""}`);
          mensaje = "Pedido cancelado";
        } else if (accion === "reabrir") {
          if (ped.estado !== "cancelado") throw new Error("Solo se reabre un pedido cancelado");
          const recibido = (
            await client.query<{ n: number }>(
              `select coalesce(sum(cantidad_recibida), 0)::int n from toner_pedido_items where pedido_id = $1`,
              [pedidoId],
            )
          ).rows[0].n;
          await client.query(
            `update toner_pedidos set estado = $2, cancelado_at = null, updated_at = now() where id = $1`,
            [pedidoId, recibido > 0 ? "parcial" : "borrador"],
          );
          await evento("reabierto", "Pedido reabierto");
          mensaje = "Pedido reabierto";
        } else if (accion === "nota") {
          const nota = txt(data.args?._texto, 1000);
          if (!nota) throw new Error("Escribí la nota");
          await evento("nota", nota);
          mensaje = "Nota agregada";
        } else {
          throw new Error("Acción inválida");
        }
        await client.query("commit");
        await writeAudit(
          session.user.id,
          "toner_pedidos",
          "editar",
          [{ id: pedidoId, numero: ped.numero, estado: accion }],
          { accion },
        );
        return { data: { mensaje }, error: null };
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    if (data.name === "consumo_toners") {
      // Consumo por modelo y por sector en los últimos N días (los usos/reposiciones descuentan stock).
      if (!(await hasModulePermission(session.user.id, "toners", "ver")))
        throw new Error("Tu rol no tiene permiso en Tóners");
      const dias = Math.min(Math.max(Number(data.args?._dias) || 90, 7), 730);
      const usos = `('uso', 'consumo', 'salida', 'reposicion')`;
      const modelos = await query(
        `select m.id, m.nombre, m.marca, m.stock, m.stock_minimo,
                coalesce((select sum(mv.cantidad) from toner_movimientos mv
                           where mv.modelo_id = m.id and mv.tipo in ${usos} and mv.created_at >= now() - $1 * interval '1 day'), 0)::int as usados,
                coalesce((select sum(greatest(i.cantidad - coalesce(i.cantidad_recibida, 0), 0)) from toner_pedido_items i
                           join toner_pedidos p on p.id = i.pedido_id
                          where i.modelo_id = m.id and p.estado in ('borrador', 'enviado', 'confirmado', 'parcial')), 0)::int as en_camino
           from toner_modelos m
          order by m.nombre`,
        [dias],
      );
      const sectores = await query(
        `with u as (
           select coalesce(nullif(trim(sector), ''), 'Sin sector') as sector, modelo_id, cantidad
             from toner_movimientos
            where tipo in ${usos} and created_at >= now() - $1 * interval '1 day'
         ),
         s as (select sector, sum(cantidad)::int as usados from u group by sector),
         t as (
           select distinct on (u.sector) u.sector, m.nombre
             from u join toner_modelos m on m.id = u.modelo_id
            group by u.sector, m.nombre
            order by u.sector, sum(u.cantidad) desc
         )
         select s.sector, s.usados, t.nombre as modelo_top
           from s left join t on t.sector = s.sector
          order by s.usados desc
          limit 15`,
        [dias],
      );
      // Impresoras que más consumen (los usos registrados desde la ficha del equipo).
      const impresoras = await query(
        `select i.id, i.codigo, coalesce(nullif(i.descripcion, ''), i.nombre) as nombre, i.sector, sum(mv.cantidad)::int as usados,
                max(mv.created_at) as ultimo
           from toner_movimientos mv join inventario i on i.id = mv.activo_id
          where mv.tipo in ${usos} and mv.created_at >= now() - $1 * interval '1 day'
          group by i.id, i.codigo, i.descripcion, i.nombre, i.sector
          order by usados desc
          limit 15`,
        [dias],
      ).catch(() => ({ rows: [] }));
      return {
        data: { modelos: modelos.rows, sectores: sectores.rows, impresoras: impresoras.rows },
        error: null,
      };
    }
    if (data.name === "metricas_tickets") {
      // Por técnico: resueltos en el rango, tiempo de resolución, % dentro del SLA y carga actual.
      if (!(await hasModulePermission(session.user.id, "tareas", "ver")))
        throw new Error("Tu rol no tiene permiso en Tickets");
      const dias = Math.min(Math.max(Number(data.args?._dias) || 30, 1), 730);
      const sla = `(case prioridad when 'critica' then 4 when 'alta' then 24 when 'media' then 72 else 168 end) * interval '1 hour'`;
      const resueltos = await query(
        `with base as (
           select asignado_a, prioridad, created_at, coalesce(resuelto_en, cerrado_en) as fin
             from tareas
            where asignado_a is not null and estado in ('resuelto', 'cerrado') and coalesce(resuelto_en, cerrado_en) >= now() - $1 * interval '1 day'
         )
         select asignado_a as id, count(*)::int as resueltos,
                round((percentile_cont(0.5) within group (order by extract(epoch from (fin - created_at)) / 3600))::numeric, 1)::float as horas_mediana,
                round(avg(extract(epoch from (fin - created_at)) / 3600)::numeric, 1)::float as horas_promedio,
                count(*) filter (where fin <= created_at + ${sla})::int as en_sla
           from base group by asignado_a`,
        [dias],
      );
      const abiertos = await query(
        `select asignado_a as id, count(*)::int as abiertos,
                count(*) filter (where estado <> 'esperando' and created_at + ${sla} < now())::int as vencidos
           from tareas where asignado_a is not null and estado not in ('resuelto', 'cerrado', 'cancelado')
          group by asignado_a`,
      );
      const porId = new Map<string, Record<string, unknown>>();
      for (const r of resueltos.rows as Record<string, unknown>[])
        porId.set(String(r.id), { ...r });
      for (const r of abiertos.rows as Record<string, unknown>[])
        porId.set(String(r.id), { ...(porId.get(String(r.id)) ?? { id: r.id }), ...r });
      return { data: [...porId.values()], error: null };
    }
    if (data.name === "periodos_guardias_cerrados") {
      if (!(await hasModulePermission(session.user.id, "guardias", "ver")))
        throw new Error("Tu rol no tiene permiso en Guardias");
      try {
        const r = await query(
          `select desde::text, hasta::text, cerrado_por_nombre, cerrado_at from guardia_periodos_cerrados order by desde desc limit 120`,
        );
        return { data: r.rows, error: null };
      } catch {
        return { data: [], error: null };
      }
    }
    if (data.name === "cerrar_periodo_guardias") {
      // Cierra la liquidación: desde acá nadie puede cambiar guardias ni horas extras de esas fechas.
      if (!(await hasModulePermission(session.user.id, "guardias", "editar")))
        throw new Error("Tu rol no tiene permiso para editar Guardias");
      const desde = soloFecha(data.args?._desde);
      const hasta = soloFecha(data.args?._hasta);
      if (!desde || !hasta || hasta < desde) throw new Error("Período inválido");
      const actor = await one<{ full_name: string | null; email: string | null }>(
        `select full_name, email from profiles where id = $1`,
        [session.user.id],
      );
      const nombre = actor?.full_name || actor?.email || "Usuario";
      const r = await query<Record<string, unknown>>(
        `insert into guardia_periodos_cerrados (desde, hasta, cerrado_por, cerrado_por_nombre, resumen)
         values ($1, $2, $3, $4, $5::jsonb)
         on conflict (desde) do nothing
         returning desde::text as id, desde::text, hasta::text`,
        [desde, hasta, session.user.id, nombre, JSON.stringify(data.args?._resumen ?? null)],
      );
      if (!r.rows.length) throw new Error("Ese período ya estaba cerrado");
      await writeAudit(session.user.id, "guardia_periodos_cerrados", "crear", r.rows, {
        entidad_desc: `Cierre ${desde} → ${hasta}`,
        cierre: true,
      });
      return { data: { ok: true }, error: null };
    }
    if (data.name === "reabrir_periodo_guardias") {
      // Solo un administrador reabre (queda en auditoría con quién y cuándo).
      await assertAdmin(session.user.id);
      const desde = soloFecha(data.args?._desde);
      if (!desde) throw new Error("Período inválido");
      const r = await query<Record<string, unknown>>(
        `delete from guardia_periodos_cerrados where desde = $1 returning desde::text as id, desde::text, hasta::text, cerrado_por_nombre`,
        [desde],
      );
      if (!r.rows.length) throw new Error("Ese período no estaba cerrado");
      await writeAudit(session.user.id, "guardia_periodos_cerrados", "eliminar", r.rows, {
        reapertura: true,
      });
      return { data: { ok: true }, error: null };
    }
    if (data.name === "historial_contactos") {
      // Historial de cambios de la agenda. Las claves viajan ocultas: se ven con el ojito.
      if (!(await hasModulePermission(session.user.id, "oficina", "ver")))
        throw new Error("Tu rol no tiene permiso en Oficina");
      const tipo = String(data.args?._tipo ?? "empresa");
      const contactoId = data.args?._contacto_id ? String(data.args._contacto_id) : null;
      const result = await query(
        `select h.id, h.contacto_id, h.campo, h.cifrado, h.actor_nombre, h.created_at,
                case when h.cifrado then null else h.antes end as antes,
                case when h.cifrado then null else h.despues end as despues,
                coalesce(h.antes, '') <> '' as tiene_antes, coalesce(h.despues, '') <> '' as tiene_despues,
                c.nombre as contacto_nombre, c.email as contacto_email
           from oficina_contactos_historial h
           join oficina_contactos c on c.id = h.contacto_id
          where c.tipo = $1 and ($2::uuid is null or h.contacto_id = $2::uuid)
          order by h.created_at desc
          limit 1000`,
        [tipo, contactoId],
      );
      return { data: result.rows, error: null };
    }
    if (data.name === "revelar_historial_contacto") {
      // Una clave anterior (o nueva) del historial: queda en auditoría igual que el ojito de la agenda.
      if (!(await hasModulePermission(session.user.id, "oficina", "ver")))
        throw new Error("Tu rol no tiene permiso en Oficina");
      const id = String(data.args?._id ?? "");
      const lado = data.args?._lado === "antes" ? "antes" : "despues";
      const h = await one<Record<string, unknown>>(
        `select * from oficina_contactos_historial where id = $1`,
        [id],
      );
      if (!h) throw new Error("Registro inexistente");
      if (!h.cifrado) throw new Error("Ese cambio no es de una clave");
      const row = await one<Record<string, unknown>>(
        `select * from oficina_contactos where id = $1`,
        [h.contacto_id],
      );
      await writeAudit(
        session.user.id,
        "oficina_contactos",
        "revelar",
        [row ?? { id: h.contacto_id }],
        { via: "historial", lado },
      );
      return { data: { id, secreto: decryptSecret(h[lado] as string | null) }, error: null };
    }
    if (data.name === "restaurar_historial_contacto") {
      // Vuelve un campo al valor que tenía antes de ese cambio (el restaurar también queda en el historial).
      if (!(await hasModulePermission(session.user.id, "oficina", "editar")))
        throw new Error("Tu rol no tiene permiso para editar en Oficina");
      const id = String(data.args?._id ?? "");
      const h = await one<Record<string, unknown>>(
        `select * from oficina_contactos_historial where id = $1`,
        [id],
      );
      if (!h) throw new Error("Registro inexistente");
      const campo = String(h.campo);
      if (!CAMPOS_HISTORIAL_CONTACTO.includes(campo))
        throw new Error("Ese cambio no se puede deshacer");
      const antes = (
        await query<Record<string, unknown>>(`select * from oficina_contactos where id = $1`, [
          h.contacto_id,
        ])
      ).rows;
      if (!antes.length) throw new Error("El contacto ya no existe");
      let valor: unknown = h.antes;
      if (campo === "vigente" || campo === "activo") valor = h.antes !== "false";
      const extra = campo === "vigente" ? `, inactivo_desde = ${valor ? "null" : "now()"}` : "";
      const result = await query<Record<string, unknown>>(
        `update oficina_contactos set ${cleanIdentifier(campo)} = $1, updated_at = now()${extra} where id = $2 returning *`,
        [valor, h.contacto_id],
      );
      await registrarHistorialContactos(session.user.id, antes, result.rows);
      await writeAudit(session.user.id, "oficina_contactos", "editar", result.rows, {
        campos: [campo === "secreto" ? "clave" : campo],
        restaurado: true,
      });
      return { data: { ok: true }, error: null };
    }
    if (data.name === "editar_pedido_insumos") {
      // Corrige un pedido ya generado (mismo número): datos del pedido e ítems, todo junto.
      if (!(await hasModulePermission(session.user.id, "oficina", "editar")))
        throw new Error("Tu rol no tiene permiso para editar pedidos");
      const pedidoId = String(data.args?._id ?? "");
      const lista = Array.isArray(data.args?._items)
        ? (data.args?._items as Record<string, unknown>[])
        : [];
      if (!lista.length) throw new Error("El pedido tiene que tener al menos un ítem");
      if (lista.length > 300) throw new Error("Demasiados ítems");
      const texto = (v: unknown, max: number) => {
        const t = String(v ?? "").trim();
        return t ? t.slice(0, max) : null;
      };
      const numero = (v: unknown) => {
        const n = Number(String(v ?? "").replace(",", "."));
        return Number.isFinite(n) && n >= 0 ? n : null;
      };
      const items = lista.map((i) => {
        const descripcion = texto(i.descripcion, 300);
        if (!descripcion) throw new Error("Hay un ítem sin descripción");
        const cantidad = numero(i.cantidad);
        if (!cantidad) throw new Error(`"${descripcion}": la cantidad tiene que ser mayor a 0`);
        return {
          id: /^[0-9a-f-]{36}$/i.test(String(i.id ?? "")) ? String(i.id) : null,
          descripcion,
          cantidad,
          unidad: texto(i.unidad, 20) ?? "u.",
          link: texto(i.link, 600),
          precio: numero(i.precio_estimado),
          sector: texto(i.sector, 120),
          prioridad: i.prioridad === "urgente" ? "urgente" : "normal",
          notas: texto(i.notas, 500),
        };
      });
      const total = items.reduce((s, i) => s + (i.precio ?? 0) * i.cantidad, 0);
      const actor = await one<{ full_name: string }>(
        `select full_name from profiles where id = $1`,
        [session.user.id],
      );
      const client = await pool.connect();
      try {
        await client.query("begin");
        const ped = await client.query<Record<string, unknown>>(
          `update insumos_pedidos set destinatario = coalesce($2, destinatario), notas = $3, total_estimado = $4
            where id = $1 returning *`,
          [pedidoId, texto(data.args?._destinatario, 120), texto(data.args?._notas, 2000), total],
        );
        if (!ped.rowCount) throw new Error("Pedido inexistente");
        const conservar = items.map((i) => i.id).filter(Boolean) as string[];
        await client.query(
          `delete from insumos_items where pedido_id = $1 and not (id = any($2::uuid[]))`,
          [pedidoId, conservar],
        );
        for (const i of items) {
          const valores = [
            i.descripcion,
            i.cantidad,
            i.unidad,
            i.link,
            i.precio,
            i.sector,
            i.prioridad,
            i.notas,
          ];
          const upd = i.id
            ? await client.query(
                `update insumos_items set descripcion = $3, cantidad = $4, unidad = $5, link = $6, precio_estimado = $7, sector = $8, prioridad = $9, notas = $10,
                        cantidad_comprada = least(cantidad_comprada, $4::numeric), cantidad_recibida = least(cantidad_recibida, $4::numeric),
                        comprado = (least(cantidad_comprada, $4::numeric) >= $4::numeric)
                  where id = $1 and pedido_id = $2`,
                [i.id, pedidoId, ...valores],
              )
            : null;
          if (!upd?.rowCount) {
            await client.query(
              `insert into insumos_items (pedido_id, descripcion, cantidad, unidad, link, precio_estimado, sector, prioridad, notas, created_by_nombre)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
              [pedidoId, ...valores, actor?.full_name ?? null],
            );
          }
        }
        await client.query("commit");
        await writeAudit(session.user.id, "insumos_pedidos", "editar", ped.rows, {
          items: items.length,
          total,
        });
        return { data: ped.rows[0], error: null };
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
    if (data.name === "seguimiento_pedido") {
      // Evolución de un pedido: estado general, compra/recepción por ítem y notas, con historial.
      if (!(await hasModulePermission(session.user.id, "oficina", "editar")))
        throw new Error("Tu rol no tiene permiso para actualizar pedidos");
      const pedidoId = String(data.args?._pedido_id ?? "");
      const accion = String(data.args?._accion ?? "");
      const actor = await one<{ full_name: string }>(
        `select full_name from profiles where id = $1`,
        [session.user.id],
      );
      const autor = actor?.full_name ?? "";
      const fmt = (n: number) =>
        Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
      const client = await pool.connect();
      try {
        await client.query("begin");
        const ped = await client.query<{
          id: string;
          numero: number;
          estado: string;
          aprobado_at: string | null;
        }>(`select id, numero, estado, aprobado_at from insumos_pedidos where id = $1 for update`, [
          pedidoId,
        ]);
        const pedido = ped.rows[0];
        if (!pedido) throw new Error("Pedido inexistente");
        const evento = (texto: string, tipo: string, itemId: string | null = null) =>
          client.query(
            `insert into insumos_pedido_eventos (pedido_id, item_id, tipo, texto, autor_id, autor_nombre) values ($1, $2, $3, $4, $5, $6)`,
            [pedidoId, itemId, tipo, texto.slice(0, 600), session.user.id, autor],
          );
        const ETIQUETA: Record<string, string> = {
          enviado: "Enviado",
          aprobado: "Aprobado",
          en_compra: "Compra parcial",
          comprado: "Comprado",
          recibido: "Recibido",
          rechazado: "Rechazado",
        };

        if (accion === "estado") {
          const estado = String(data.args?._estado ?? "");
          if (!["enviado", "aprobado", "rechazado"].includes(estado))
            throw new Error("Estado inválido");
          if (estado !== pedido.estado) {
            await client.query(
              `update insumos_pedidos set estado = $2::text, actualizado_at = now(),
                      aprobado_at = case when $2::text = 'aprobado' then coalesce(aprobado_at, now()) else aprobado_at end,
                      cerrado_at = case when $2::text = 'rechazado' then now() else null end
                where id = $1`,
              [pedidoId, estado],
            );
            const motivo = String(data.args?._motivo ?? "")
              .trim()
              .slice(0, 300);
            await evento(
              `${ETIQUETA[pedido.estado] ?? pedido.estado} → ${ETIQUETA[estado]}${motivo ? `: ${motivo}` : ""}`,
              "estado",
            );
          }
        } else if (accion === "nota") {
          const texto = String(data.args?._texto ?? "").trim();
          if (!texto) throw new Error("Escribí la nota");
          await evento(texto, "nota");
        } else if (accion === "items") {
          if (pedido.estado === "rechazado")
            throw new Error("El pedido está rechazado: volvelo a Enviado para seguir");
          const cambios = Array.isArray(data.args?._items)
            ? (data.args?._items as Record<string, unknown>[])
            : [];
          if (!cambios.length || cambios.length > 300) throw new Error("Sin cambios");
          const actuales = await client.query<{
            id: string;
            descripcion: string;
            cantidad: string;
            unidad: string;
            cantidad_comprada: string;
            cantidad_recibida: string;
            cancelado: boolean;
            proveedor: string | null;
            precio_real: string | null;
          }>(
            `select id, descripcion, cantidad, unidad, cantidad_comprada, cantidad_recibida, cancelado, proveedor, precio_real from insumos_items where pedido_id = $1`,
            [pedidoId],
          );
          const porId = new Map(actuales.rows.map((i) => [i.id, i]));
          const num = (v: unknown) => {
            const n = Number(String(v ?? "").replace(",", "."));
            return Number.isFinite(n) ? n : NaN;
          };
          for (const c of cambios) {
            const it = porId.get(String(c.id ?? ""));
            if (!it) throw new Error("Ítem inexistente en este pedido");
            const total = Number(it.cantidad);
            const antesC = Number(it.cantidad_comprada);
            const antesR = Number(it.cantidad_recibida);
            const comprada = c.comprada === undefined ? antesC : num(c.comprada);
            let recibida = c.recibida === undefined ? antesR : num(c.recibida);
            if (!(comprada >= 0 && comprada <= total))
              throw new Error(`"${it.descripcion}": lo comprado va de 0 a ${fmt(total)}`);
            if (!(recibida >= 0 && recibida <= total))
              throw new Error(`"${it.descripcion}": lo recibido va de 0 a ${fmt(total)}`);
            // Lo recibido nunca supera lo comprado: si llega algo, también está comprado.
            const compradaFinal = Math.max(comprada, recibida);
            recibida = Math.min(recibida, total);
            const cancelado = c.cancelado === undefined ? it.cancelado : !!c.cancelado;
            const proveedor =
              c.proveedor === undefined
                ? it.proveedor
                : String(c.proveedor ?? "")
                    .trim()
                    .slice(0, 160) || null;
            const precio =
              c.precio_real === undefined
                ? it.precio_real == null
                  ? null
                  : Number(it.precio_real)
                : c.precio_real === null || c.precio_real === ""
                  ? null
                  : num(c.precio_real);
            if (precio !== null && !(precio >= 0))
              throw new Error(`"${it.descripcion}": precio inválido`);
            const nota = String(c.nota ?? "")
              .trim()
              .slice(0, 300);
            await client.query(
              `update insumos_items set cantidad_comprada = $2::numeric, cantidad_recibida = $3::numeric, cancelado = $4::boolean,
                      proveedor = $5::text, precio_real = $6::numeric,
                      comprado = ($2::numeric >= cantidad),
                      comprado_at = case when $2::numeric > 0 then coalesce(comprado_at, now()) else null end,
                      recibido_at = case when $3::numeric > 0 then coalesce(recibido_at, now()) else null end,
                      nota_compra = coalesce($7::text, nota_compra)
                where id = $1`,
              [it.id, compradaFinal, recibida, cancelado, proveedor, precio, nota || null],
            );
            const partes: string[] = [];
            const u = it.unidad || "u.";
            if (cancelado !== it.cancelado)
              partes.push(cancelado ? "sin comprar (cancelado)" : "vuelve a pendiente");
            if (compradaFinal !== antesC)
              partes.push(`comprado ${fmt(compradaFinal)}/${fmt(total)} ${u}`);
            if (recibida !== antesR) partes.push(`recibido ${fmt(recibida)}/${fmt(total)} ${u}`);
            if (proveedor !== it.proveedor && proveedor) partes.push(`proveedor ${proveedor}`);
            if (partes.length || nota)
              await evento(
                `${it.descripcion}: ${partes.join(" · ")}${nota ? `${partes.length ? " — " : ""}${nota}` : ""}`,
                "item",
                it.id,
              );
          }
          // Estado del pedido según cómo quedaron los ítems.
          const resumen = await client.query<{
            activos: string;
            comprados: string;
            recibidos: string;
            con_algo: string;
          }>(
            `select count(*) filter (where not cancelado) as activos,
                    count(*) filter (where not cancelado and cantidad_comprada >= cantidad) as comprados,
                    count(*) filter (where not cancelado and cantidad_recibida >= cantidad) as recibidos,
                    count(*) filter (where not cancelado and (cantidad_comprada > 0 or cantidad_recibida > 0)) as con_algo
               from insumos_items where pedido_id = $1`,
            [pedidoId],
          );
          const t = resumen.rows[0];
          const activos = Number(t.activos);
          let nuevo = pedido.estado;
          if (activos > 0 && Number(t.recibidos) === activos) nuevo = "recibido";
          else if (activos > 0 && Number(t.comprados) === activos) nuevo = "comprado";
          else if (Number(t.con_algo) > 0) nuevo = "en_compra";
          else if (["en_compra", "comprado", "recibido"].includes(pedido.estado))
            nuevo = pedido.aprobado_at ? "aprobado" : "enviado";
          if (nuevo !== pedido.estado) {
            await client.query(
              `update insumos_pedidos set estado = $2::text, actualizado_at = now(),
                      comprado_at = case when $2::text in ('comprado', 'recibido') then coalesce(comprado_at, now()) else null end,
                      recibido_at = case when $2::text = 'recibido' then coalesce(recibido_at, now()) else null end,
                      cerrado_at = case when $2::text = 'recibido' then now() else null end
                where id = $1`,
              [pedidoId, nuevo],
            );
            await evento(
              `${ETIQUETA[pedido.estado] ?? pedido.estado} → ${ETIQUETA[nuevo]}`,
              "estado",
            );
          } else {
            await client.query(`update insumos_pedidos set actualizado_at = now() where id = $1`, [
              pedidoId,
            ]);
          }
        } else {
          throw new Error("Acción inválida");
        }
        await client.query("commit");
        const fila = await one<Record<string, unknown>>(
          `select * from insumos_pedidos where id = $1`,
          [pedidoId],
        );
        if (fila)
          await writeAudit(session.user.id, "insumos_pedidos", "editar", [fila], {
            seguimiento: accion,
          });
        // Avisa a quien hizo el pedido cuando cambia el estado o le dejan una nota (no a quien hizo el cambio).
        const solicitante = fila?.created_by ? String(fila.created_by) : "";
        if (fila && solicitante && solicitante !== session.user.id) {
          const cambioEstado = String(fila.estado) !== pedido.estado;
          if (cambioEstado || accion === "nota") {
            await notificar([
              {
                userId: solicitante,
                tipo: "pedido",
                titulo: cambioEstado
                  ? `Tu pedido de compra N° ${pedido.numero}: ${ETIQUETA[String(fila.estado)] ?? fila.estado}`
                  : `Nota en tu pedido de compra N° ${pedido.numero}`,
                cuerpo:
                  accion === "nota"
                    ? String(data.args?._texto ?? "")
                        .trim()
                        .slice(0, 200)
                    : String(data.args?._motivo ?? "")
                        .trim()
                        .slice(0, 200) ||
                      `${ETIQUETA[pedido.estado] ?? pedido.estado} → ${ETIQUETA[String(fila.estado)] ?? fila.estado}`,
                link: "/oficina",
                actorNombre: autor,
              },
            ]);
          }
        }
        return { data: fila, error: null };
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
    if (data.name === "generar_pedido_insumos") {
      // Pasa la lista actual de insumos a un pedido numerado, en una sola transacción.
      if (!(await hasModulePermission(session.user.id, "oficina", "crear")))
        throw new Error("Tu rol no tiene permiso para generar pedidos");
      const ids = Array.isArray(data.args?._ids) ? (data.args?._ids as string[]).map(String) : null;
      const actor = await one<{ full_name: string }>(
        `select full_name from profiles where id = $1`,
        [session.user.id],
      );
      const client = await pool.connect();
      try {
        await client.query("begin");
        const items = await client.query<{
          id: string;
          cantidad: string;
          precio_estimado: string | null;
        }>(
          `select id, cantidad, precio_estimado from insumos_items where pedido_id is null ${ids?.length ? "and id = any($1::uuid[])" : ""} for update`,
          ids?.length ? [ids] : [],
        );
        if (!items.rows.length) throw new Error("La lista está vacía");
        const total = items.rows.reduce(
          (s, r) => s + (Number(r.precio_estimado) || 0) * (Number(r.cantidad) || 0),
          0,
        );
        const pedido = await client.query<Record<string, unknown>>(
          `insert into insumos_pedidos (destinatario, solicitante_nombre, notas, total_estimado, created_by) values ($1, $2, $3, $4, $5) returning *`,
          [
            String(data.args?._destinatario ?? "Compras").trim() || "Compras",
            actor?.full_name ?? "",
            String(data.args?._notas ?? "").trim() || null,
            total,
            session.user.id,
          ],
        );
        await client.query(`update insumos_items set pedido_id = $1 where id = any($2::uuid[])`, [
          pedido.rows[0].id,
          items.rows.map((r) => r.id),
        ]);
        await client.query("commit");
        await writeAudit(session.user.id, "insumos_pedidos", "crear", pedido.rows, {
          items: items.rows.length,
        });
        return { data: pedido.rows[0], error: null };
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
    if (data.name === "notificaciones") {
      const items = await query(
        `select id, tipo, titulo, cuerpo, link, leida, actor_nombre, created_at from notificaciones where user_id = $1 order by created_at desc limit 40`,
        [session.user.id],
      ).catch(() => ({ rows: [] as Record<string, unknown>[] }));
      const noLeidas = items.rows.filter((n) => !n.leida).length;
      return {
        data: {
          items: items.rows,
          no_leidas: noLeidas,
          alertas: await alertasArea(session.user.id),
        },
        error: null,
      };
    }
    if (data.name === "marcar_notificaciones") {
      const ids = Array.isArray(data.args?._ids) ? (data.args?._ids as string[]).map(String) : null;
      if (ids?.length)
        await query(
          `update notificaciones set leida = true where user_id = $1 and id = any($2::uuid[])`,
          [session.user.id, ids],
        );
      else
        await query(`update notificaciones set leida = true where user_id = $1 and not leida`, [
          session.user.id,
        ]);
      return { data: null, error: null };
    }
    // ── Notificaciones push (las manda el servidor en segundo plano, ver scripts/push.mjs) ──
    if (data.name === "push_clave") {
      const v = await one<{ valor: { publica?: string } | null }>(
        `select valor from ajustes where clave = 'push_vapid'`,
      ).catch(() => null);
      if (!v?.valor?.publica)
        throw new Error("El servidor todavía no tiene las notificaciones push listas. Reiniciá Nodara.");
      return { data: { clave: v.valor.publica }, error: null };
    }
    if (data.name === "push_suscribir") {
      const endpoint = String(data.args?._endpoint ?? "");
      const p256dh = String(data.args?._p256dh ?? "");
      const auth = String(data.args?._auth ?? "");
      if (!/^https:\/\//.test(endpoint) || !p256dh || !auth)
        throw new Error("Datos de suscripción inválidos");
      const dispositivo = String(data.args?._dispositivo ?? "").slice(0, 80) || null;
      await query(
        `insert into push_suscripciones (user_id, endpoint, p256dh, auth, dispositivo) values ($1, $2, $3, $4, $5)
         on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
           dispositivo = excluded.dispositivo, created_at = now()`,
        [session.user.id, endpoint, p256dh, auth, dispositivo],
      );
      await notificar([
        {
          userId: session.user.id,
          tipo: "info",
          titulo: "Notificaciones activadas",
          cuerpo: `Desde ahora los avisos te llegan a ${dispositivo ?? "este dispositivo"}, aunque Nodara esté cerrado.`,
          link: "/perfil",
        },
      ]);
      return { data: null, error: null };
    }
    if (data.name === "push_desuscribir") {
      await query(`delete from push_suscripciones where user_id = $1 and endpoint = $2`, [
        session.user.id,
        String(data.args?._endpoint ?? ""),
      ]);
      return { data: null, error: null };
    }
    if (data.name === "push_dispositivos") {
      const r = await query(
        `select id, dispositivo, created_at, ultimo_ok from push_suscripciones where user_id = $1 order by created_at desc`,
        [session.user.id],
      );
      return { data: r.rows, error: null };
    }
    if (data.name === "push_quitar_dispositivo") {
      await query(`delete from push_suscripciones where user_id = $1 and id = $2`, [
        session.user.id,
        String(data.args?._id ?? ""),
      ]);
      return { data: null, error: null };
    }
    if (data.name === "push_probar") {
      await notificar([
        {
          userId: session.user.id,
          tipo: "info",
          titulo: "Prueba de notificación",
          cuerpo: "Si ves esto en tu celular o en la compu, los avisos llegan bien.",
          link: "/perfil",
        },
      ]);
      return { data: null, error: null };
    }
    if (data.name === "verificar_clave") {
      // Confirmación con la contraseña propia (ej. al abrir un activo desde un QR).
      const key = session.user.id;
      const now = Date.now();
      const intento = claveIntentos.get(key);
      if (intento && intento.hasta > now && intento.n >= 5)
        throw new Error("Demasiados intentos. Esperá un minuto.");
      const row = await one<{ password_hash: string }>(
        `select password_hash from app_users where id = $1`,
        [key],
      );
      const ok =
        !!row && (await verifyPassword(String(data.args?._clave ?? ""), row.password_hash));
      if (!ok) {
        const prev = intento && intento.hasta > now ? intento : { n: 0, hasta: now + 60_000 };
        claveIntentos.set(key, { n: prev.n + 1, hasta: prev.hasta });
        throw new Error("Clave incorrecta");
      }
      claveIntentos.delete(key);
      return { data: { ok: true }, error: null };
    }
    if (data.name === "instructivo_nueva_version" || data.name === "instructivo_restaurar_version") {
      // Nuevo PDF de un instructivo: el anterior queda guardado como versión (no se borra) y la lectura
      // de los obligatorios vuelve a quedar pendiente (se compara la versión leída con la actual).
      if (!(await hasModulePermission(session.user.id, "instructivos", "editar")))
        throw new Error("Tu rol no puede editar instructivos");
      const a = data.args ?? {};
      const actor = await one<{ full_name: string }>(`select full_name from profiles where id = $1`, [session.user.id]);
      let docId = String(a._id ?? "");
      let archivo: { file_name: string; file_path: string; file_size: number | null };
      let cambios = String(a._cambios ?? "").trim().slice(0, 500) || null;
      if (data.name === "instructivo_restaurar_version") {
        const v = await one<{ doc_id: string; version: number; file_name: string; file_path: string; file_size: number | null }>(
          `select doc_id, version, file_name, file_path, file_size from wiki_versiones where id = $1`,
          [String(a._version_id ?? "")],
        );
        if (!v) throw new Error("Esa versión ya no existe");
        docId = v.doc_id;
        archivo = { file_name: v.file_name, file_path: v.file_path, file_size: v.file_size };
        cambios = `Se volvió a la versión ${v.version}`;
      } else {
        const path = String(a._file_path ?? "");
        if (!path || path.includes("..")) throw new Error("Archivo inválido");
        archivo = { file_name: String(a._file_name ?? "instructivo.pdf").slice(0, 200), file_path: path, file_size: Number(a._file_size) || null };
      }
      if (!/^[0-9a-f-]{36}$/i.test(docId)) throw new Error("Instructivo inválido");
      const client = await pool.connect();
      let version = 1;
      try {
        await client.query("begin");
        const doc = (await client.query<{ version: number }>(`select version from wiki_docs where id = $1 for update`, [docId])).rows[0];
        if (!doc) throw new Error("Instructivo inexistente");
        const actual = (
          await client.query<{ id: string; file_name: string; file_path: string; file_size: number | null; created_at: string; created_by: string | null }>(
            `select id, file_name, file_path, file_size, created_at, created_by from wiki_attachments where doc_id = $1 order by created_at desc limit 1`,
            [docId],
          )
        ).rows[0];
        // Instructivos de antes de las versiones: el PDF actual queda registrado como su versión.
        if (actual)
          await client.query(
            `insert into wiki_versiones (doc_id, version, file_name, file_path, file_size, cambios, subido_por, created_at)
             values ($1, $2, $3, $4, $5, 'Versión inicial', $6, $7) on conflict (doc_id, version) do nothing`,
            [docId, doc.version, actual.file_name, actual.file_path, actual.file_size, actual.created_by, actual.created_at],
          );
        version = actual ? doc.version + 1 : doc.version;
        await client.query(
          `insert into wiki_versiones (doc_id, version, file_name, file_path, file_size, cambios, subido_por, subido_por_nombre)
           values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (doc_id, version) do update set file_name = excluded.file_name, file_path = excluded.file_path, file_size = excluded.file_size, cambios = excluded.cambios`,
          [docId, version, archivo.file_name, archivo.file_path, archivo.file_size, cambios, session.user.id, actor?.full_name ?? ""],
        );
        if (actual)
          await client.query(`update wiki_attachments set file_name = $2, file_path = $3, file_size = $4 where id = $1`, [
            actual.id,
            archivo.file_name,
            archivo.file_path,
            archivo.file_size,
          ]);
        else
          await client.query(`insert into wiki_attachments (doc_id, file_name, file_path, file_size, created_by) values ($1, $2, $3, $4, $5)`, [
            docId,
            archivo.file_name,
            archivo.file_path,
            archivo.file_size,
            session.user.id,
          ]);
        await client.query(`update wiki_docs set version = $2, updated_at = now() where id = $1`, [docId, version]);
        await client.query("commit");
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
      const doc = await one<Record<string, unknown>>(`select * from wiki_docs where id = $1`, [docId]);
      if (doc) await writeAudit(session.user.id, "wiki_docs", "editar", [doc], { version, cambios });
      const adj = await one<{ id: string }>(`select id from wiki_attachments where doc_id = $1 order by created_at desc limit 1`, [docId]);
      return { data: { version, adjunto: adj?.id ?? null }, error: null };
    }
    if (data.name === "instructivo_detalle") {
      // Versiones, lecturas y tickets donde se usó un instructivo (panel lateral del visor).
      if (!(await hasModulePermission(session.user.id, "instructivos", "ver")))
        throw new Error("Tu rol no tiene permiso en Instructivos");
      const id = String(data.args?._id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Instructivo inválido");
      const doc = await one<{ version: number; lectura_obligatoria: boolean; obligatorio_roles: string[] | null }>(
        `select version, lectura_obligatoria, obligatorio_roles from wiki_docs where id = $1`,
        [id],
      );
      if (!doc) throw new Error("Instructivo inexistente");
      const editor = await hasModulePermission(session.user.id, "instructivos", "editar");
      const [versiones, lecturas, mia, tickets] = await Promise.all([
        query(
          `select id, version, file_name, file_size, cambios, subido_por_nombre, created_at from wiki_versiones where doc_id = $1 order by version desc limit 30`,
          [id],
        ),
        query<{ user_id: string; full_name: string; version: number; leido_at: string }>(
          `select l.user_id, p.full_name, l.version, l.leido_at from wiki_lecturas l join profiles p on p.id = l.user_id where l.doc_id = $1 order by l.leido_at desc`,
          [id],
        ),
        one<{ version: number; leido_at: string }>(`select version, leido_at from wiki_lecturas where doc_id = $1 and user_id = $2`, [id, session.user.id]),
        query(
          `select t.id, t.numero, t.titulo, t.estado, t.updated_at from tarea_instructivos ti join tareas t on t.id = ti.tarea_id
            where ti.doc_id = $1 order by t.updated_at desc limit 20`,
          [id],
        ).catch(() => ({ rows: [] })),
      ]);
      // Quiénes tienen que leerlo (obligatorio): activos con acceso a Instructivos y, si hay, del rol elegido.
      let faltan: { id: string; full_name: string }[] = [];
      let total = 0;
      if (doc.lectura_obligatoria) {
        const deben = (
          await query<{ id: string; full_name: string }>(
            `select distinct p.id, p.full_name from profiles p
               join app_users u on u.id = p.id
               join user_roles ur on ur.user_id = p.id
              where coalesce(u.activo, true)
                and (ur.role::text = 'administrador' or exists (select 1 from role_permissions rp where rp.role::text = ur.role::text and rp.modulo = 'instructivos' and rp.can_view))
                and ($1::text[] is null or cardinality($1::text[]) = 0 or ur.role::text = any($1::text[]))
              order by p.full_name`,
            [doc.obligatorio_roles],
          )
        ).rows;
        total = deben.length;
        const alDia = new Set(lecturas.rows.filter((l) => l.version >= doc.version).map((l) => l.user_id));
        faltan = deben.filter((d) => !alDia.has(d.id));
      }
      return {
        data: {
          version: doc.version,
          obligatoria: doc.lectura_obligatoria,
          roles: doc.obligatorio_roles ?? [],
          versiones: versiones.rows,
          mia: mia ? { version: mia.version, leido_at: mia.leido_at, al_dia: mia.version >= doc.version } : null,
          leidos: lecturas.rows.filter((l) => l.version >= doc.version).length,
          total,
          // La lista de nombres solo la ven quienes editan.
          lecturas: editor ? lecturas.rows.map((l) => ({ ...l, al_dia: l.version >= doc.version })) : [],
          faltan: editor ? faltan : [],
          faltanCantidad: faltan.length,
          tickets: tickets.rows,
        },
        error: null,
      };
    }
    if (data.name === "marcar_leido_instructivo") {
      if (!(await hasModulePermission(session.user.id, "instructivos", "ver")))
        throw new Error("Tu rol no tiene permiso en Instructivos");
      const id = String(data.args?._id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Instructivo inválido");
      await query(
        `insert into wiki_lecturas (doc_id, user_id, version, leido_at)
         select id, $2, version, now() from wiki_docs where id = $1
         on conflict (doc_id, user_id) do update set version = excluded.version, leido_at = now()`,
        [id, session.user.id],
      );
      return { data: { ok: true }, error: null };
    }
    if (data.name === "configurar_lectura_instructivo") {
      if (!(await hasModulePermission(session.user.id, "instructivos", "editar")))
        throw new Error("Tu rol no puede editar instructivos");
      const id = String(data.args?._id ?? "");
      const roles = (Array.isArray(data.args?._roles) ? data.args._roles : []).map((r: unknown) => String(r).slice(0, 40)).slice(0, 20);
      await query(`update wiki_docs set lectura_obligatoria = $2, obligatorio_roles = $3 where id = $1`, [
        id,
        !!data.args?._obligatoria,
        roles.length ? roles : null,
      ]);
      return { data: { ok: true }, error: null };
    }
    if (data.name === "instructivos_para_leer") {
      // Obligatorios que la persona todavía no leyó (o leyó una versión anterior).
      if (!(await hasModulePermission(session.user.id, "instructivos", "ver"))) return { data: [], error: null };
      const rol = await getUserRole(session.user.id);
      const r = await query(
        `select d.id, d.title, d.version, l.version as leida
           from wiki_docs d left join wiki_lecturas l on l.doc_id = d.id and l.user_id = $1
          where d.lectura_obligatoria
            and (d.obligatorio_roles is null or cardinality(d.obligatorio_roles) = 0 or $2 = any(d.obligatorio_roles))
            and (l.version is null or l.version < d.version)
          order by d.title limit 50`,
        [session.user.id, rol ?? ""],
      );
      return { data: r.rows, error: null };
    }
    if (data.name === "registrar_vista_instructivo") {
      if (!(await hasModulePermission(session.user.id, "instructivos", "ver")))
        return { data: null, error: null };
      const id = String(data.args?._id ?? "");
      if (id) await query(`update wiki_docs set views = views + 1 where id = $1`, [id]);
      return { data: null, error: null };
    }
    if (data.name === "buscar_instructivos") {
      if (!(await hasModulePermission(session.user.id, "instructivos", "ver")))
        throw new Error("Tu rol no tiene permiso en Instructivos");
      const term = String(data.args?._q ?? "").trim();
      if (!term) return { data: [], error: null };
      const like = `%${term.replace(/[%_]/g, "\\$&")}%`;
      const result = await query(
        `select id, folder_id, title, tags, views, updated_at,
                -- Pedazo del PDF donde aparece la palabra, para mostrarlo en el resultado.
                case when strpos(lower(coalesce(texto_pdf, '')), lower($2)) > 0
                     then regexp_replace(substr(texto_pdf, greatest(1, strpos(lower(texto_pdf), lower($2)) - 70), 180), '\\s+', ' ', 'g') end as fragmento
           from wiki_docs
          where title ilike $1 or content ilike $1 or coalesce(texto_pdf, '') ilike $1 or array_to_string(tags, ' ') ilike $1
          order by updated_at desc limit 50`,
        [like, term],
      ).catch(() =>
        query(
          `select id, folder_id, title, tags, views, updated_at from wiki_docs where title ilike $1 or content ilike $1 or array_to_string(tags, ' ') ilike $1 order by updated_at desc limit 50`,
          [like],
        ),
      );
      return { data: result.rows, error: null };
    }
    if (data.name === "set_user_role") {
      await assertAdmin(session.user.id);
      if (data.args?._user_id === session.user.id && data.args?._role !== "administrador")
        throw new Error("No podés quitarte tu propio rol de administrador");
      if (!(await one(`select 1 as ok from roles where clave = $1`, [String(data.args?._role)])))
        throw new Error("Rol inválido");
      await query(`delete from user_roles where user_id = $1`, [data.args?._user_id]);
      await query(`insert into user_roles (user_id, role) values ($1, $2)`, [
        data.args?._user_id,
        data.args?._role,
      ]);
      invalidateAuthCache(String(data.args?._user_id));
      await writeAudit(
        session.user.id,
        "user_roles",
        "asignar_rol",
        [{ id: data.args?._user_id, user_id: data.args?._user_id, role: data.args?._role }],
        { rol: data.args?._role },
      );
      return { data: null, error: null };
    }
    if (data.name === "crear_rol") {
      await assertAdmin(session.user.id);
      const nombre = String(data.args?._nombre ?? "")
        .trim()
        .slice(0, 60);
      if (nombre.length < 2) throw new Error("El rol necesita un nombre");
      const base = String(data.args?._base ?? "consulta");
      const clave =
        nombre
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 40) || "rol";
      if (
        await one(`select 1 as ok from roles where clave = $1 or lower(nombre) = lower($2)`, [
          clave,
          nombre,
        ])
      )
        throw new Error("Ya existe un rol con ese nombre");
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `insert into roles (clave, nombre, descripcion, color, sistema, orden) values ($1, $2, $3, $4, false, 50)`,
          [
            clave,
            nombre,
            String(data.args?._descripcion ?? "").trim() || null,
            String(data.args?._color ?? "violet"),
          ],
        );
        await client.query(
          `insert into role_permissions (role, modulo, can_view, can_create, can_edit, can_delete)
           select $1, modulo, can_view, can_create, can_edit, can_delete from role_permissions where role = $2
           on conflict (role, modulo) do nothing`,
          [clave, base],
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      invalidatePermissionCache();
      await writeAudit(session.user.id, "roles", "crear", [{ id: clave, nombre, clave }], { base });
      return { data: { clave }, error: null };
    }
    if (data.name === "eliminar_rol") {
      await assertAdmin(session.user.id);
      const clave = String(data.args?._clave ?? "");
      const reasignar = String(data.args?._reasignar ?? "consulta");
      const rol = await one<{ nombre: string; sistema: boolean }>(
        `select nombre, sistema from roles where clave = $1`,
        [clave],
      );
      if (!rol) throw new Error("Rol inexistente");
      if (rol.sistema) throw new Error("Los roles del sistema no se pueden eliminar");
      if (
        reasignar === clave ||
        !(await one(`select 1 as ok from roles where clave = $1`, [reasignar]))
      )
        throw new Error("Elegí a qué rol pasan sus usuarios");
      await query(`update user_roles set role = $2 where role = $1`, [clave, reasignar]);
      await query(`delete from roles where clave = $1`, [clave]);
      invalidateAuthCache();
      await writeAudit(
        session.user.id,
        "roles",
        "eliminar",
        [{ id: clave, nombre: rol.nombre, clave }],
        { reasignados_a: reasignar },
      );
      return { data: null, error: null };
    }
    if (data.name === "estado_datos") {
      await assertAdmin(session.user.id);
      const tablas = await query<{ tabla: string; filas: string; bytes: string }>(
        `select c.relname as tabla, greatest(coalesce(st.n_live_tup, 0), c.reltuples, 0)::bigint::text as filas, pg_total_relation_size(c.oid)::text as bytes
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
           left join pg_stat_user_tables st on st.relid = c.oid
          where n.nspname = 'public' and c.relkind = 'r'
          order by pg_total_relation_size(c.oid) desc`,
      );
      const base = await one<{ bytes: string }>(
        `select pg_database_size(current_database())::text as bytes`,
      );
      const depurable = await one<{
        auditoria: string;
        notificaciones: string;
        revisiones: string;
        sesiones: string;
      }>(
        `select
           (select count(*) from audit_log where created_at < now() - interval '12 months')::text as auditoria,
           (select count(*) from notificaciones where leida)::text as notificaciones,
           (select count(*) from wiki_doc_revisions r where r.id not in (
              select id from (select id, row_number() over (partition by doc_id order by created_at desc) n from wiki_doc_revisions) x where n <= 20))::text as revisiones,
           (select count(*) from app_sessions where expires_at < now())::text as sesiones`,
      );
      return {
        data: {
          baseBytes: Number(base?.bytes ?? 0),
          tablas: tablas.rows.map((t) => ({
            tabla: t.tabla,
            filas: Number(t.filas),
            bytes: Number(t.bytes),
          })),
          depurable: Object.fromEntries(
            Object.entries(depurable ?? {}).map(([k, v]) => [k, Number(v)]),
          ),
        },
        error: null,
      };
    }
    if (data.name === "depurar_datos") {
      await assertAdmin(session.user.id);
      const tipo = String(data.args?._tipo ?? "");
      const meses = Math.max(3, Math.min(120, Number(data.args?._meses ?? 12)));
      const sql: Record<string, [string, unknown[]]> = {
        auditoria: [
          `delete from audit_log where created_at < now() - make_interval(months => $1)`,
          [meses],
        ],
        notificaciones: [`delete from notificaciones where leida`, []],
        revisiones: [
          `delete from wiki_doc_revisions where id in (select id from (select id, row_number() over (partition by doc_id order by created_at desc) n from wiki_doc_revisions) x where n > 20)`,
          [],
        ],
        sesiones: [`delete from app_sessions where expires_at < now()`, []],
      };
      if (!sql[tipo]) throw new Error("Tipo de depuración inválido");
      const r = await query(sql[tipo][0], sql[tipo][1]);
      await writeAudit(
        session.user.id,
        "app_settings",
        "eliminar",
        [{ id: tipo, version_actual: `Depuración: ${tipo}` }],
        { tipo, meses, filas: r.rowCount },
      );
      return { data: { eliminadas: r.rowCount ?? 0 }, error: null };
    }
    if (data.name === "generar_codigos_toner") {
      if (!(await hasModulePermission(session.user.id, "toners", "crear")))
        throw new Error("Tu rol no tiene permiso para generar códigos");
      const cantidad = Math.max(1, Math.min(200, Number(data.args?._cantidad ?? 1)));
      const model = await one<{ id: string; nombre: string; prefijo: string; correlativo: number }>(
        `update toner_modelos set correlativo = correlativo + $2 where id = $1 returning id, nombre, prefijo, correlativo - $2 as correlativo`,
        [data.args?._modelo_id, cantidad],
      );
      if (!model) throw new Error("Modelo inexistente");
      const actor = await one<{ full_name: string; email: string }>(
        `select full_name, email from profiles where id = $1`,
        [session.user.id],
      );
      const loteGeneracionId = randomUUID();
      const codes: string[] = [];
      for (let i = 1; i <= cantidad; i += 1) {
        const code = `${model.prefijo} ${String(model.correlativo + i).padStart(3, "0")}`;
        codes.push(code);
        await query(
          `insert into toner_unidades (modelo_id, codigo, generado_por, generado_por_nombre, lote_generacion_id) values ($1, $2, $3, $4, $5)`,
          [
            data.args?._modelo_id,
            code,
            session.user.id,
            actor?.full_name ?? actor?.email ?? "",
            loteGeneracionId,
          ],
        );
      }
      await writeAudit(
        session.user.id,
        "toner_unidades",
        "crear",
        codes.map((codigo) => ({ id: codigo, codigo, estado: "en_stock", modelo: model.nombre })),
        {
          modelo_id: model.id,
          modelo: model.nombre,
          cantidad,
          lote_generacion_id: loteGeneracionId,
          accion_especial: "generar_codigos",
        },
      );
      return { data: codes, error: null };
    }
    if (data.name === "controlar_inventario") {
      if (!(await hasModulePermission(session.user.id, "inventario", "editar")))
        throw new Error("No tenés permiso para controlar inventario");
      const inventarioId = String(data.args?._inventario_id ?? "");
      if (!inventarioId) throw new Error("Falta el registro de inventario");
      const fechaControl = String(
        data.args?._fecha_control ?? new Date().toISOString().slice(0, 10),
      );
      const estado = String(data.args?._estado ?? "operativo").trim() || "operativo";
      const observacion = String(data.args?._observacion ?? "").trim();
      const actor = await one<{ full_name: string; email: string }>(
        `select full_name, email from profiles where id = $1`,
        [session.user.id],
      );
      const item = await one<Record<string, unknown>>(`select * from inventario where id = $1`, [
        inventarioId,
      ]);
      if (!item) throw new Error("Registro de inventario inexistente");
      const control = await query<Record<string, unknown>>(
        `insert into inventario_controles (inventario_id, controlado_por, controlado_por_nombre, fecha_control, estado, observacion) values ($1, $2, $3, $4, $5, $6) returning *`,
        [
          inventarioId,
          session.user.id,
          actor?.full_name ?? actor?.email ?? "",
          fechaControl,
          estado,
          observacion,
        ],
      );
      await query(
        `update inventario set ultima_vez_controlada = $2, estado = $3, notas = case when $4::text = '' then notas else $4 end where id = $1`,
        [inventarioId, fechaControl, estado, observacion],
      );
      await writeAudit(session.user.id, "inventario_controles", "crear", control.rows, {
        inventario_id: inventarioId,
        descripcion: rowDescription("inventario", item),
      });
      return { data: control.rows[0], error: null };
    }
    if (data.name === "checkout_inventario") {
      // Asignar (checkout) o devolver (checkin) un activo, dejando historial.
      if (!(await hasModulePermission(session.user.id, "inventario", "editar")))
        throw new Error("No tenés permiso para asignar inventario");
      const inventarioId = String(data.args?._inventario_id ?? "");
      const asignadoA = String(data.args?._asignado_a ?? "").trim();
      const sectorAsignado = String(data.args?._sector ?? "").trim() || null;
      const notas = String(data.args?._notas ?? "").trim() || null;
      const estadoDevolucion = String(data.args?._estado ?? "deposito").trim() || "deposito";
      if (!inventarioId) throw new Error("Falta el registro de inventario");
      const item = await one<Record<string, unknown>>(`select * from inventario where id = $1`, [
        inventarioId,
      ]);
      if (!item) throw new Error("Registro de inventario inexistente");
      const actor = await one<{ full_name: string; email: string }>(
        `select full_name, email from profiles where id = $1`,
        [session.user.id],
      );
      const actorNombre = actor?.full_name ?? actor?.email ?? "";
      // Cierra la asignación abierta, si la hay.
      await query(
        `update inventario_asignaciones set hasta = now(), notas_devolucion = coalesce($2, notas_devolucion) where inventario_id = $1 and hasta is null`,
        [inventarioId, asignadoA ? null : notas],
      );
      if (asignadoA) {
        await query(
          `insert into inventario_asignaciones (inventario_id, asignado_a, sector, notas, actor_id, actor_nombre) values ($1, $2, $3, $4, $5, $6)`,
          [inventarioId, asignadoA, sectorAsignado, notas, session.user.id, actorNombre],
        );
        await query(
          `update inventario set asignado_a = $2, asignado_desde = now(), checkout_at = now(), checkout_notas = $3,
                  estado = case when estado in ('reparacion', 'fuera_servicio', 'baja') then estado else 'operativo' end,
                  sector = coalesce($4, sector) where id = $1`,
          [inventarioId, asignadoA, notas, sectorAsignado],
        );
      } else {
        await query(
          `update inventario set asignado_a = null, asignado_desde = null, checkout_at = null, checkout_notas = null, estado = $2 where id = $1`,
          [inventarioId, estadoDevolucion],
        );
      }
      await writeAudit(session.user.id, "inventario", "editar", [item], {
        campos: ["asignado_a"],
        accion_especial: asignadoA ? "asignar" : "devolver",
        asignado_a: asignadoA || null,
      });
      return { data: { ok: true }, error: null };
    }
    throw new Error("Función no permitida");
  });

export const authResetPassword = createServerFn({ method: "POST" })
  .validator((data: { email: string }) => data)
  .handler(async () => {
    throw new Error("El restablecimiento por correo requiere configurar un proveedor SMTP.");
  });

export const authUpdatePassword = createServerFn({ method: "POST" })
  .validator((data: { token?: string | null; password: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireSession(data.token);
    validarClave(data.password ?? "", session.profile.username);
    await query(`update app_users set password_hash = $1 where id = $2`, [
      await hashPassword(data.password),
      session.user.id,
    ]);
    // Cierra las demás sesiones abiertas de este usuario.
    await query(
      `delete from app_sessions where user_id = $1 and token_hash <> encode(sha256(convert_to($2, 'utf8')), 'hex')`,
      [session.user.id, session.token],
    );
    invalidateAuthCache(session.user.id);
    return { ok: true };
  });

/** Carpetas de archivos y el módulo que controla cada una. */
async function assertArchivo(
  userId: string,
  bucket: string,
  path: string,
  accion: "ver" | "crear" | "eliminar",
) {
  if (bucket === "instructivos") {
    if (!(await hasModulePermission(userId, "instructivos", accion)))
      throw new Error("Tu rol no tiene permiso en Instructivos");
    return;
  }
  if (bucket === "adjuntos") {
    const modulo = moduloDeEntidad(String(path).split("/")[0]);
    // Subir o quitar un adjunto es editar el ticket o el activo.
    const permiso = accion === "ver" ? "ver" : "editar";
    if (!(await hasModulePermission(userId, modulo, permiso)))
      throw new Error("Tu rol no tiene permiso para esos archivos");
    return;
  }
  throw new Error("Carpeta de archivos no permitida");
}

export const storageUpload = createServerFn({ method: "POST" })
  .validator(
    (data: { token?: string | null; bucket: string; path: string; base64: string }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireSession(data.token);
    await assertArchivo(session.user.id, String(data.bucket), String(data.path), "crear");
    validarNombreArchivo(data.path);
    await saveFile(data.bucket, data.path, data.base64);
    return { data: { path: data.path }, error: null };
  });

export const storageSignedUrl = createServerFn({ method: "POST" })
  .validator((data: { token?: string | null; bucket: string; path: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireSession(data.token);
    await assertArchivo(session.user.id, String(data.bucket), String(data.path), "ver");
    return { data: { signedUrl: await readFileAsDataUrl(data.bucket, data.path) }, error: null };
  });

export const storageRemove = createServerFn({ method: "POST" })
  .validator((data: { token?: string | null; bucket: string; path: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireSession(data.token);
    await assertArchivo(session.user.id, String(data.bucket), String(data.path), "eliminar");
    await removeFile(data.bucket, data.path);
    return { data: null, error: null };
  });
