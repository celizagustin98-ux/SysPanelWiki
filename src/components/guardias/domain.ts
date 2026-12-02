import { addDays, format, isSaturday, isSunday, startOfDay } from "date-fns";
import { es } from "date-fns/locale";
import { api } from "@/lib/api/client";

export type Guardia = {
  id: string;
  operador_nombre: string;
  desde: string;
  hasta: string;
  notas: string | null;
};

export type OperarioRow = {
  id: string;
  nombre: string;
  code: string;
  activo: boolean;
  orden: number;
  /** Usuario del sistema (para avisarle por la campana y Telegram). */
  user_id?: string | null;
};

export type Operario = { id?: string; nombre: string; code: string; color: string };

// Colores de operadores: tonos bien distintos entre sí y legibles en claro y oscuro.
export const COLOR_PALETTE = [
  "bg-[oklch(0.6_0.12_200)] text-white border-[oklch(0.75_0.1_200)]",
  "bg-[oklch(0.55_0.15_265)] text-white border-[oklch(0.7_0.12_265)]",
  "bg-[oklch(0.58_0.16_310)] text-white border-[oklch(0.72_0.13_310)]",
  "bg-[oklch(0.6_0.14_150)] text-white border-[oklch(0.74_0.12_150)]",
  "bg-[oklch(0.72_0.14_75)] text-[oklch(0.22_0.04_75)] border-[oklch(0.82_0.11_75)]",
  "bg-[oklch(0.58_0.18_25)] text-white border-[oklch(0.72_0.14_25)]",
  "bg-[oklch(0.62_0.13_230)] text-white border-[oklch(0.76_0.1_230)]",
  "bg-[oklch(0.6_0.17_350)] text-white border-[oklch(0.74_0.13_350)]",
];

export const SEED_OPERARIOS = [
  { nombre: "CELIZ AGUSTIN", code: "A", orden: 1 },
  { nombre: "CORDOBA SANTINO", code: "S", orden: 2 },
  { nombre: "SANTILLAN KEVIN", code: "K", orden: 3 },
  { nombre: "SILETTO JOSE", code: "J", orden: 4 },
];

const FERIADOS_FIJOS = [
  "01-01",
  "03-24",
  "04-02",
  "05-01",
  "05-25",
  "06-20",
  "07-09",
  "12-08",
  "12-25",
];

const FERIADOS_EXTRA = new Set([
  "2025-03-03",
  "2025-03-04",
  "2025-04-17",
  "2025-04-18",
  "2025-06-16",
  "2025-08-15",
  "2025-11-17",
  "2025-11-21",
  "2025-12-24",
  "2025-12-26",
  "2026-02-16",
  "2026-02-17",
  "2026-03-23",
  "2026-03-24",
  "2026-04-02",
  "2026-04-03",
  "2026-06-15",
  "2026-08-17",
  "2026-10-12",
  "2026-11-20",
  "2026-11-23",
  "2027-03-29",
  "2027-03-30",
]);

export function normalizeName(s: unknown) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function colorForIndex(i: number) {
  return COLOR_PALETTE[i % COLOR_PALETTE.length];
}

export function suggestCode(nombre: unknown, used: Set<string>) {
  const parts = normalizeName(nombre).split(" ").filter(Boolean);
  const candidates = [
    parts[0]?.[0],
    parts[parts.length - 1]?.[0],
    parts.map((p) => p[0]).join("").slice(0, 2),
    ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""),
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    const code = c.slice(0, 2).toUpperCase();
    if (!used.has(code)) return code;
  }
  return "X";
}

export function ymd(d: Date) {
  return format(d, "yyyy-MM-dd");
}

// Feriados cargados desde Configuración (tabla `feriados`). Mientras no llegan se usa la lista fija.
let feriadosDb: Set<string> | null = null;

export function setFeriados(fechas: string[]) {
  feriadosDb = new Set(fechas.map((f) => String(f).slice(0, 10)));
}

export function isFeriado(d: Date) {
  if (isSaturday(d) || isSunday(d)) return true;
  if (feriadosDb) return feriadosDb.has(ymd(d));
  if (FERIADOS_EXTRA.has(ymd(d))) return true;
  return FERIADOS_FIJOS.includes(format(d, "MM-dd"));
}

export function getPeriodContaining(ref: Date) {
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const day = ref.getDate();
  let startY = y;
  let startM = m;
  if (day < 21) {
    startM = m - 1;
    if (startM < 0) {
      startM = 11;
      startY = y - 1;
    }
  }
  const desde = new Date(startY, startM, 21);
  let endM = startM + 1;
  let endY = startY;
  if (endM > 11) {
    endM = 0;
    endY += 1;
  }
  const hasta = new Date(endY, endM, 20);
  return { desde, hasta, key: `${ymd(desde)}_${ymd(hasta)}` };
}

export function shiftPeriod(period: { desde: Date; hasta: Date }, delta: number) {
  const d = new Date(period.desde.getFullYear(), period.desde.getMonth() + delta, 21);
  return getPeriodContaining(d);
}

export function periodLabel(desde: Date, hasta: Date) {
  const a = format(desde, "MMMM", { locale: es });
  const b = format(hasta, "MMMM", { locale: es });
  const year = format(hasta, "yyyy");
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (a === b) return `${cap(a)} ${year}`;
  // "Sep – Oct 2026": abreviado y legible (antes cortaba a "Septiembre/Octu").
  const corto = (d: Date) => cap(format(d, "MMM", { locale: es }).replace(".", ""));
  return `${corto(desde)} – ${corto(hasta)} ${year}`;
}

export function weekdayLetter(d: Date) {
  return (["D", "L", "M", "X", "J", "V", "S"] as const)[d.getDay()];
}

/** Fecha/hora local sin convertir a UTC (evita desfasaje AR). */
function localDT(day: Date, hours: number, minutes = 0) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes, 0, 0);
}

/** Parsea timestamps de DB (con o sin Z) siempre como reloj local. */
export function parseLocal(iso: string): Date | null {
  const s = String(iso ?? "").trim();
  if (!s) return null;
  // Con zona horaria explícita ("Z" o "-03:00") se respeta: leerla como hora local corría los turnos 3 h.
  if (/[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    return new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      m[6] ? Number(m[6]) : 0,
      0,
    );
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Serializa noche sin sufijo Z para que Postgres y el cliente usen el mismo reloj. */
export function nightStartIso(day: Date) {
  const d = localDT(day, 20, 0);
  return format(d, "yyyy-MM-dd'T'HH:mm:ss");
}

export function nightEndIso(day: Date) {
  const d = localDT(addDays(day, 1), 8, 0);
  return format(d, "yyyy-MM-dd'T'HH:mm:ss");
}

/** True si el tramo cubre la noche de `day` (20:00 → 08:00 local). */
export function coversNight(g: Guardia, day: Date) {
  const gs = parseLocal(g.desde);
  const ge = parseLocal(g.hasta);
  if (!gs || !ge) return false;
  const ns = localDT(day, 20, 0);
  const ne = localDT(addDays(day, 1), 8, 0);
  return gs.getTime() < ne.getTime() && ge.getTime() > ns.getTime();
}

export function isVacacion(g: Guardia) {
  return String(g.notas ?? "").toLowerCase().includes("vacacion");
}

export async function removeNightFromGuardia(g: Guardia, day: Date) {
  const nightStart = localDT(day, 20, 0).getTime();
  const nightEnd = localDT(addDays(day, 1), 8, 0).getTime();
  const gStart = parseLocal(g.desde)?.getTime() ?? 0;
  const gEnd = parseLocal(g.hasta)?.getTime() ?? 0;

  if (gStart >= nightStart - 60_000 && gEnd <= nightEnd + 60_000) {
    const { error } = await api.from("guardias").delete().eq("id", g.id);
    if (error) throw new Error(error.message);
    return;
  }

  const { error: delErr } = await api.from("guardias").delete().eq("id", g.id);
  if (delErr) throw new Error(delErr.message);

  const inserts: { operador_nombre: string; desde: string; hasta: string; notas: string | null }[] =
    [];
  if (gStart < nightStart) {
    inserts.push({
      operador_nombre: String(g.operador_nombre ?? ""),
      desde: g.desde,
      hasta: nightStartIso(day),
      notas: g.notas,
    });
  }
  if (gEnd > nightEnd) {
    inserts.push({
      operador_nombre: String(g.operador_nombre ?? ""),
      desde: nightEndIso(day),
      hasta: g.hasta,
      notas: g.notas,
    });
  }
  if (inserts.length) {
    const { error } = await api.from("guardias").insert(inserts);
    if (error) throw new Error(error.message);
  }
}

// ── Horarios y horas extras ────────────────────────────────────────────

export const DIAS_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

export type HorarioDia = {
  id?: string;
  operario_id: string;
  dia: number; // 0 = lunes … 6 = domingo
  desde: string;
  hasta: string;
  desde2: string | null;
  hasta2: string | null;
};

export type HoraExtra = {
  id: string;
  operario_id: string | null;
  operador_nombre: string;
  fecha: string;
  desde: string;
  hasta: string;
  horas: number;
  tipo: "50" | "100";
  motivo: string | null;
};

/** "08:30:00" → "08:30". */
export function hhmm(t: string | null | undefined) {
  return String(t ?? "").slice(0, 5);
}

function minutosDe(t: string) {
  const [h, m] = hhmm(t).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Horas entre dos horas del día; si termina antes de empezar, cruza la medianoche. */
export function horasEntre(desde: string | null | undefined, hasta: string | null | undefined) {
  if (!hhmm(desde) || !hhmm(hasta)) return 0;
  let min = minutosDe(hasta!) - minutosDe(desde!);
  if (min <= 0) min += 24 * 60;
  return Math.round((min / 60) * 100) / 100;
}

export function horasDelDia(h: Pick<HorarioDia, "desde" | "hasta" | "desde2" | "hasta2">) {
  return horasEntre(h.desde, h.hasta) + (h.desde2 && h.hasta2 ? horasEntre(h.desde2, h.hasta2) : 0);
}

/** 37.5 → "37:30 h". */
export function formatHoras(h: number) {
  const total = Math.round(h * 60);
  const hs = Math.floor(total / 60);
  const mm = total % 60;
  return `${hs}:${String(mm).padStart(2, "0")} h`;
}

/** Las extras de sábado, domingo o feriado se pagan al 100%; las de días hábiles, al 50%. */
export function tipoExtraSugerido(fecha: string): "50" | "100" {
  const [y, m, d] = fecha.split("-").map(Number);
  if (!y || !m || !d) return "50";
  return isFeriado(new Date(y, m - 1, d)) ? "100" : "50";
}

export type ResumenExtras = { operario: Operario; h50: number; h100: number; total: number; cantidad: number };

/** Totales de horas extras por empleado (incluye a quien ya no está activo si tiene horas en el período). */
export function resumirExtras(extras: HoraExtra[], operarios: Operario[]): ResumenExtras[] {
  const filas = new Map<string, ResumenExtras>();
  for (const op of operarios) filas.set(normalizeName(op.nombre), { operario: op, h50: 0, h100: 0, total: 0, cantidad: 0 });
  for (const e of extras) {
    const clave = normalizeName(e.operador_nombre);
    let fila = filas.get(clave);
    if (!fila) {
      fila = { operario: { nombre: e.operador_nombre, code: "—", color: "" }, h50: 0, h100: 0, total: 0, cantidad: 0 };
      filas.set(clave, fila);
    }
    const h = Number(e.horas) || 0;
    if (e.tipo === "100") fila.h100 += h;
    else fila.h50 += h;
    fila.total += h;
    fila.cantidad += 1;
  }
  return [...filas.values()];
}

/**
 * Plan para copiar la planilla: cada noche vacía del período toma a quien estuvo de guardia
 * el mismo día de la semana `semanas` atrás. No pisa noches ya cargadas ni a quien esté de vacaciones.
 */
export function planCopiaGuardias(dias: Date[], guardias: Guardia[], semanas: number): { dia: Date; operador: string }[] {
  const plan: { dia: Date; operador: string }[] = [];
  for (const dia of dias) {
    if (guardias.some((g) => !isVacacion(g) && coversNight(g, dia))) continue;
    const origen = addDays(dia, -7 * semanas);
    const g = guardias.find((x) => !isVacacion(x) && coversNight(x, origen));
    if (!g) continue;
    const deVacaciones = guardias.some((x) => isVacacion(x) && coversNight(x, dia) && normalizeName(x.operador_nombre) === normalizeName(g.operador_nombre));
    if (deVacaciones) continue;
    plan.push({ dia, operador: g.operador_nombre });
  }
  return plan;
}
