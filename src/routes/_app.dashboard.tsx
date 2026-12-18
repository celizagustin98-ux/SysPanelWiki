import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ClipboardList, Hand, Loader2, Plus, Ticket } from "lucide-react";
import { toast } from "sonner";
import { format, startOfDay } from "date-fns";
import { es } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/AppShell";
import { coversNight, isVacacion, parseLocal } from "@/components/guardias/domain";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { MiDia } from "@/components/dashboard/MiDia";

export const Route = createFileRoute("/_app/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard · Nodara" },
      {
        name: "description",
        content: "Alertas operativas, guardia del día y cola de trabajo.",
      },
    ],
  }),
  component: Dashboard,
});

type TareaLite = {
  id: string;
  numero?: number | null;
  created_at?: string | null;
  titulo: string;
  estado: string;
  prioridad: string;
  vence_el?: string | null;
  asignado_a?: string | null;
};

type GuardiaLite = {
  id?: string;
  operador_nombre: string;
  desde: string;
  hasta: string;
  notas?: string | null;
};

type GuardiaEstado = {
  operador_nombre: string;
  desde: string;
  hasta: string;
  modo: "activa" | "hoy" | "proxima";
};

function hoyLabel() {
  return new Date().toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function prettyName(raw?: string | null) {
  const first = (raw ?? "").trim().split(/\s+/)[0] || "equipo";
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

// Estados que cierran un ticket (ver ESTADOS en components/tickets/constants.ts).
const ESTADOS_CERRADOS = ["resuelto", "cerrado", "cancelado", "hecha"];

function isAbierto(estado?: string | null) {
  return !ESTADOS_CERRADOS.includes((estado ?? "").toLowerCase());
}

function isAltaPrioridad(p?: string | null) {
  const v = (p ?? "").toLowerCase();
  return v === "alta" || v === "urgente" || v === "critica" || v === "crítica";
}

async function safeList<T>(promise: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  try {
    const { data, error } = await promise;
    if (error) return [];
    return (data ?? []) as T[];
  } catch {
    return [];
  }
}

function resolveGuardiaAhora(rows: GuardiaLite[], now = new Date()): GuardiaEstado | null {
  const parsed = rows
    .map((g) => {
      const s = parseLocal(g.desde) ?? new Date(g.desde);
      const e = parseLocal(g.hasta) ?? new Date(g.hasta);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
      if (isVacacion(g as any)) return null;
      return { ...g, s, e };
    })
    .filter(Boolean) as Array<GuardiaLite & { s: Date; e: Date }>;

  if (parsed.length === 0) return null;

  const activa = parsed.find((g) => g.s <= now && g.e >= now);
  if (activa) {
    return {
      operador_nombre: activa.operador_nombre,
      desde: activa.desde,
      hasta: activa.hasta,
      modo: "activa",
    };
  }

  const hoy = startOfDay(now);
  const deHoy = parsed.find((g) => coversNight({ id: g.id ?? "", operador_nombre: g.operador_nombre, desde: g.desde, hasta: g.hasta, notas: g.notas ?? null }, hoy));
  if (deHoy) {
    return {
      operador_nombre: deHoy.operador_nombre,
      desde: deHoy.desde,
      hasta: deHoy.hasta,
      modo: "hoy",
    };
  }

  const proximas = parsed.filter((g) => g.s > now).sort((a, b) => a.s.getTime() - b.s.getTime());
  if (proximas[0]) {
    return {
      operador_nombre: proximas[0].operador_nombre,
      desde: proximas[0].desde,
      hasta: proximas[0].hasta,
      modo: "proxima",
    };
  }

  return null;
}

function fmtRango(desde: string, hasta: string) {
  const s = parseLocal(desde) ?? new Date(desde);
  const e = parseLocal(hasta) ?? new Date(hasta);
  const a = format(s, "dd/MM HH:mm", { locale: es });
  const b = format(e, "dd/MM HH:mm", { locale: es });
  return `${a} → ${b}`;
}

type Tend = { tickets?: { creados: number; creados_antes: number; resueltos: number; resueltos_antes: number } | null; toners?: { usados: number; usados_antes: number } | null };

type Pulso = { label: string; valor: number; detalle: string; tono: "ok" | "warn" | "crit" | "info"; to: string; search?: Record<string, string> };

/** Pulso del área en una franja: la cola de tickets y la semana contra la anterior. */
function PulsoArea({ data, loading }: { data?: { abiertas: number; sinAsignar: number; urgentes: number; vencidas: number }; loading: boolean }) {
  const { isAdmin, can } = useAuth();
  const { data: tend } = useQuery({
    queryKey: ["dashboard", "tendencias"],
    staleTime: 5 * 60_000,
    queryFn: async () => ((await api.rpc("tendencias_dashboard")).data ?? {}) as Tend,
  });
  const { data: sistema } = useQuery({
    queryKey: ["dashboard", "sistema"],
    enabled: isAdmin,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const r = await fetch("/api/system/salud", { credentials: "same-origin" });
      if (!r.ok) return null;
      return (await r.json()) as { disco: { libre: number; total: number } | null; respaldos: { respaldos: { fecha: string }[] } };
    },
  });
  if (!can("tareas", "view")) return null;
  const semana = (valor: number, antes: number) => (valor === antes ? "igual que la semana pasada" : `${valor > antes ? "▲" : "▼"} ${Math.abs(valor - antes)} vs. semana pasada`);
  const celdas: Pulso[] = [
    { label: "Abiertos", valor: data?.abiertas ?? 0, detalle: "en la cola del área", tono: "info", to: "/tareas" },
    { label: "Sin asignar", valor: data?.sinAsignar ?? 0, detalle: "esperan a alguien", tono: data?.sinAsignar ? "warn" : "ok", to: "/tareas" },
    { label: "Prioridad alta", valor: data?.urgentes ?? 0, detalle: "críticos y altos", tono: data?.urgentes ? "crit" : "ok", to: "/tareas" },
    { label: "Vencidos", valor: data?.vencidas ?? 0, detalle: "pasaron su fecha", tono: data?.vencidas ? "warn" : "ok", to: "/tareas" },
  ];
  if (tend?.tickets) {
    const t = tend.tickets;
    celdas.push({ label: "Resueltos (7 días)", valor: t.resueltos, detalle: semana(t.resueltos, t.resueltos_antes), tono: t.resueltos >= t.resueltos_antes ? "ok" : "warn", to: "/tareas" });
    celdas.push({ label: "Nuevos (7 días)", valor: t.creados, detalle: semana(t.creados, t.creados_antes), tono: "info", to: "/tareas" });
  }
  const ultimoRespaldo = sistema?.respaldos.respaldos[0]?.fecha;
  const horasRespaldo = ultimoRespaldo ? (Date.now() - new Date(ultimoRespaldo).getTime()) / 3600_000 : null;
  const usoDisco = sistema?.disco ? 1 - sistema.disco.libre / sistema.disco.total : null;

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-2.5">
        <p className="eyebrow">El área hoy</p>
        {sistema && (
          <Link to="/configuracion" search={{ seccion: "salud" }} className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <span className="led" data-tone={horasRespaldo == null || horasRespaldo > 48 || (usoDisco ?? 0) > 0.9 ? "crit" : "ok"} />
            Servidor: {horasRespaldo == null ? "sin respaldos" : horasRespaldo < 24 ? "respaldo de hoy" : `respaldo de hace ${Math.floor(horasRespaldo / 24)} d`}
            {usoDisco != null && ` · disco ${Math.round(usoDisco * 100)}%`}
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 divide-border/60 sm:grid-cols-3 xl:grid-cols-6 [&>*]:border-border/60 [&>*]:border-b xl:[&>*]:border-b-0 [&>*:not(:last-child)]:border-r">
        {celdas.map((c) => (
          <Link key={c.label} to={c.to} search={c.search as never} className="group px-4 py-3 transition-colors hover:bg-primary/5">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="led" data-tone={c.tono} data-pulse={c.tono === "crit"} />
              {c.label}
            </p>
            <p
              className={cn(
                "num mt-0.5 text-2xl font-semibold tracking-tight",
                c.tono === "crit" && "text-crit",
                c.tono === "warn" && "text-[color-mix(in_oklab,var(--warn),var(--foreground)_20%)]",
              )}
            >
              {loading ? <span className="skeleton inline-block h-6 w-10 align-middle" /> : <CountUp value={c.valor} />}
            </p>
            <p className="truncate text-[11.5px] text-muted-foreground">{c.detalle}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

type Alerta = { id: string; tipo: string; tono: "crit" | "warn" | "info"; titulo: string; cuerpo: string; link: string };

// Lo que ya está en "Tu día" o en la lista de tickets no se repite acá.
const ALERTAS_REPETIDAS = new Set(["vencidos", "sin-asignar"]);
const ORDEN_TONO = { crit: 0, warn: 1, info: 2 } as const;

/** Lo que necesita atención en el área (antes quedaba escondido en la campanita, solapa "Área"). */
function ParaAtender() {
  // Misma consulta que la campanita: no suma pedidos al servidor.
  const { data, isLoading } = useQuery({
    queryKey: ["notificaciones"],
    queryFn: async () => {
      const { data, error } = (await api.rpc("notificaciones")) as { data: { alertas: Alerta[] } | null; error: Error | null };
      if (error) throw error;
      return data ?? { items: [], no_leidas: 0, alertas: [] };
    },
    staleTime: 20_000,
  });
  const alertas = (data?.alertas ?? []).filter((a) => !ALERTAS_REPETIDAS.has(a.id)).sort((a, b) => ORDEN_TONO[a.tono] - ORDEN_TONO[b.tono]);

  return (
    <div className="panel flex flex-col overflow-hidden lg:col-span-2">
      <PanelHeader
        icon={AlertTriangle}
        title="Para atender en el área"
        action={alertas.length ? <span className="num rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{alertas.length}</span> : null}
      />
      {isLoading ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-9" />
          ))}
        </div>
      ) : alertas.length === 0 ? (
        <div className="flex flex-1 items-center gap-3 px-4 py-8 text-sm text-muted-foreground">
          <CheckCircle2 className="size-5 text-ok" /> Todo en orden: no hay nada pendiente en el área.
        </div>
      ) : (
        <ul className="divide-y divide-border/60">
          {alertas.slice(0, 7).map((a) => (
            <li key={a.id}>
              <Link to={a.link} className="group flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-primary/5">
                <span className="mt-1.5 led" data-tone={a.tono} data-pulse={a.tono === "crit"} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-[13.5px] font-medium", a.tono === "crit" && "text-crit")}>{a.titulo}</span>
                  <span className="line-clamp-1 text-xs text-muted-foreground">{a.cuerpo}</span>
                </span>
                <ArrowRight className="mt-1 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Dashboard() {
  const { user, profile, can } = useAuth();
  const nombre = prettyName(profile?.full_name);
  const fecha = hoyLabel().charAt(0).toUpperCase() + hoyLabel().slice(1);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["dashboard", user?.id],
    queryFn: async () => {
      const now = new Date();
      const today = format(now, "yyyy-MM-dd");

      const [tareas, guardias] = await Promise.all([
        safeList<TareaLite>(
          // Solo los abiertos: los números del inicio no usan el historial.
          api
            .from("tareas")
            .select("id, numero, titulo, estado, prioridad, vence_el, asignado_a, created_at")
            .neq("estado", "cerrado")
            .neq("estado", "cancelado")
            .neq("estado", "resuelto"),
        ),
        safeList<GuardiaLite>(
          // Solo guardias vigentes o futuras.
          api
            .from("guardias")
            .select("id, operador_nombre, desde, hasta, notas")
            .gte("hasta", new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString())
            .order("desde")
            .limit(60),
        ),
      ]);

      const abiertas = tareas.filter((t) => isAbierto(t.estado));
      const rank = (t: TareaLite) => {
        const vencido = t.vence_el && String(t.vence_el).slice(0, 10) < today ? 0 : 1;
        const p = isAltaPrioridad(t.prioridad) ? 0 : (t.prioridad ?? "").toLowerCase() === "media" ? 1 : 2;
        return vencido * 10 + p;
      };
      const ordenadas = abiertas.slice().sort((a, b) => rank(a) - rank(b) || String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));

      return {
        abiertas: abiertas.length,
        sinAsignar: abiertas.filter((t) => !t.asignado_a).length,
        urgentes: abiertas.filter((t) => isAltaPrioridad(t.prioridad)).length,
        vencidas: abiertas.filter((t) => t.vence_el && String(t.vence_el).slice(0, 10) < today).length,
        tickets: ordenadas,
        guardia: resolveGuardiaAhora(guardias, now),
        proximas: guardias
          .map((g) => ({ ...g, s: parseLocal(g.desde) ?? new Date(g.desde) }))
          .filter((g) => g.s > now && !isVacacion(g as never))
          .sort((a, b) => a.s.getTime() - b.s.getTime())
          .slice(1, 5)
          .map(({ operador_nombre, desde }) => ({ operador_nombre, desde })),
      };
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const guardia = data?.guardia ?? null;
  const saludo = saludoSegunHora();

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={fecha}
        title={`${saludo}, ${nombre}`}
        description="Arriba lo tuyo; abajo, cómo está el área y qué hay que atender."
        action={
          <div className="flex items-center gap-2">
            {isFetching && !isLoading && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="led" data-tone="info" data-pulse="true" /> Actualizando
              </span>
            )}
            {can("tareas", "create") && (
              <Button asChild size="sm" variant="outline">
                <Link to="/tareas" search={{ nuevo: "1" } as never}>
                  <Plus /> Nuevo ticket
                </Link>
              </Button>
            )}
            {can("tareas", "view") && (
              <Button asChild size="sm">
                <Link to="/tareas">
                  <Ticket /> Ir a la bandeja
                </Link>
              </Button>
            )}
          </div>
        }
      />

      <MiDia />

      <PulsoArea data={data} loading={isLoading} />

      <div className="grid gap-4 lg:grid-cols-3">
        <ParaAtender />
        <GuardiaCard guardia={guardia} proximas={data?.proximas ?? []} loading={isLoading} canOpen={can("guardias", "view")} />
      </div>

      {can("tareas", "view") && <TicketsInicio tickets={data?.tickets ?? []} loading={isLoading} />}
    </div>
  );
}

function saludoSegunHora(date = new Date()) {
  const h = date.getHours();
  if (h < 6) return "Buenas noches";
  if (h < 13) return "Buen día";
  if (h < 20) return "Buenas tardes";
  return "Buenas noches";
}

/** Número que cuenta desde 0 hasta el valor (respeta "reducir movimiento"). */
function CountUp({ value, duration = 700 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const initial = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(initial + (value - initial) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{shown}</>;
}

function PanelHeader({
  icon: Icon,
  title,
  action,
}: {
  icon: typeof Ticket;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
      <p className="flex items-center gap-2 text-[13px] font-semibold">
        <Icon className="size-4 text-primary" />
        {title}
      </p>
      {action}
    </div>
  );
}

function GuardiaCard({
  guardia,
  proximas,
  loading,
  canOpen,
}: {
  guardia: GuardiaEstado | null;
  proximas: { operador_nombre: string; desde: string }[];
  loading: boolean;
  canOpen: boolean;
}) {
  const now = Date.now();
  const s = guardia ? (parseLocal(guardia.desde) ?? new Date(guardia.desde)).getTime() : 0;
  const e = guardia ? (parseLocal(guardia.hasta) ?? new Date(guardia.hasta)).getTime() : 0;
  const progreso = guardia && guardia.modo === "activa" && e > s ? Math.min(100, Math.max(0, ((now - s) / (e - s)) * 100)) : 0;
  const restanteMin = guardia && guardia.modo === "activa" ? Math.max(0, Math.round((e - now) / 60000)) : 0;

  return (
    <div className="panel flex flex-col overflow-hidden">
      <PanelHeader
        icon={CalendarClock}
        title="Guardia"
        action={
          canOpen ? (
            <Link to="/guardias" className="text-xs font-medium text-primary hover:underline">
              Planilla
            </Link>
          ) : null
        }
      />
      <div className="flex flex-1 flex-col gap-4 p-4">
        {loading ? (
          <div className="space-y-3">
            <div className="skeleton h-5 w-40" />
            <div className="skeleton h-3 w-28" />
            <div className="skeleton h-2 w-full" />
          </div>
        ) : guardia ? (
          <>
            <div className="flex items-center gap-3">
              <div className="grid size-11 place-items-center rounded-xl bg-primary/12 font-mono text-sm font-semibold text-primary ring-1 ring-primary/20">
                {guardia.operador_nombre
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join("")}
              </div>
              <div className="min-w-0">
                <p className="truncate font-semibold tracking-tight">{guardia.operador_nombre}</p>
                <p className="num text-xs text-muted-foreground">{fmtRango(guardia.desde, guardia.hasta)}</p>
              </div>
            </div>
            {guardia.modo === "activa" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-ok">
                    <span className="led" data-tone="ok" data-pulse="true" /> En turno
                  </span>
                  <span className="num text-muted-foreground">
                    termina en {Math.floor(restanteMin / 60)}h {String(restanteMin % 60).padStart(2, "0")}m
                  </span>
                </div>
                <div className="meter" style={{ ["--meter" as string]: "var(--ok)" }}>
                  <span style={{ width: `${progreso}%` }} />
                </div>
              </div>
            ) : (
              <span className="inline-flex w-fit items-center gap-1.5 rounded-md bg-info/12 px-2 py-1 text-xs font-medium text-info">
                <span className="led" data-tone="info" />
                {guardia.modo === "hoy" ? "Asignado hoy" : "Próximo turno"}
              </span>
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-start justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[color-mix(in_oklab,var(--warn),var(--foreground)_25%)]">
              <span className="led" data-tone="warn" data-pulse="true" /> Sin cobertura cargada
            </span>
            <p className="text-xs text-muted-foreground">No hay un turno vigente ni próximo en la planilla.</p>
          </div>
        )}
        {!loading && proximas.length > 0 && (
          <div className="mt-auto border-t border-border/70 pt-3">
            <p className="eyebrow mb-2">Próximas</p>
            <ul className="space-y-1.5 stagger">
              {proximas.map((p) => {
                const d = parseLocal(p.desde) ?? new Date(p.desde);
                return (
                  <li key={p.desde + p.operador_nombre} className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate">{p.operador_nombre}</span>
                    <span className="num shrink-0 text-xs text-muted-foreground first-letter:uppercase">
                      {format(d, "EEE dd/MM", { locale: es })}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

const PRIORIDAD_DOT: Record<string, "crit" | "warn" | "info" | undefined> = {
  critica: "crit",
  crítica: "crit",
  urgente: "crit",
  alta: "warn",
  media: "info",
};

type VistaTickets = "sin-asignar" | "mios" | "todos";

/** Tickets en una sola lista: sin asignar (para tomar), los míos y toda la cola. */
function TicketsInicio({ tickets, loading }: { tickets: TareaLite[]; loading: boolean }) {
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const [tomando, setTomando] = useState<string | null>(null);
  const sinAsignar = tickets.filter((t) => !t.asignado_a);
  const mios = tickets.filter((t) => t.asignado_a === user?.id);
  const [vista, setVista] = useState<VistaTickets | null>(null);
  const actual: VistaTickets = vista ?? (sinAsignar.length ? "sin-asignar" : mios.length ? "mios" : "todos");
  const lista = actual === "sin-asignar" ? sinAsignar : actual === "mios" ? mios : tickets;
  const hoy = format(new Date(), "yyyy-MM-dd");
  const puedeTomar = can("tareas", "edit") && !!user?.id;

  const tomar = async (t: TareaLite) => {
    if (!user?.id) return;
    setTomando(t.id);
    const { error } = await api.from("tareas").update({ asignado_a: user.id, estado: "asignado" }).eq("id", t.id);
    setTomando(null);
    if (error) return toast.error(error.message);
    toast.success(`${t.numero ? `#${t.numero} ` : ""}asignado a vos`);
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["mi_dia"] });
  };

  const pestañas: [VistaTickets, string, number][] = [
    ["sin-asignar", "Sin asignar", sinAsignar.length],
    ["mios", "Míos", mios.length],
    ["todos", "Toda la cola", tickets.length],
  ];

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-2.5">
        <p className="flex items-center gap-2 text-[13px] font-semibold">
          <ClipboardList className="size-4 text-primary" /> Tickets
        </p>
        <div className="ml-auto flex gap-1 rounded-lg bg-muted/60 p-0.5">
          {pestañas.map(([k, label, n]) => (
            <button
              key={k}
              type="button"
              onClick={() => setVista(k)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                actual === k ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label} <span className="num text-muted-foreground">{n}</span>
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-6" />
          ))}
        </div>
      ) : lista.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">
          {actual === "sin-asignar" ? "No hay tickets esperando: todos tienen a alguien." : actual === "mios" ? "No tenés tickets asignados." : "Cola vacía: no hay tickets abiertos."}
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {lista.slice(0, 8).map((t) => {
            const vencido = !!t.vence_el && String(t.vence_el).slice(0, 10) < hoy;
            return (
              <li key={t.id} className="flex items-center gap-2.5 px-4 py-2 text-[13px] transition-colors hover:bg-primary/5">
                <span className="led shrink-0" data-tone={PRIORIDAD_DOT[(t.prioridad ?? "").toLowerCase()]} />
                <Link to="/tareas" search={{ ticket: t.id } as never} className="flex min-w-0 flex-1 items-center gap-2">
                  {t.numero && <span className={cn("num shrink-0 text-xs", vencido ? "font-semibold text-crit sm:font-normal sm:text-muted-foreground" : "text-muted-foreground")}>#{t.numero}</span>}
                  <span className="min-w-0 truncate">{t.titulo}</span>
                </Link>
                {vencido && <span className="hidden shrink-0 rounded-full bg-crit/12 px-2 py-0.5 text-[11px] font-medium text-crit sm:inline">Vencido</span>}
                <span className="hidden shrink-0 text-[11px] capitalize text-muted-foreground sm:inline">{t.prioridad}</span>
                {!t.asignado_a && puedeTomar && (
                  <Button size="sm" variant="outline" className="h-7 shrink-0 px-2.5 text-xs" disabled={tomando === t.id} onClick={() => void tomar(t)}>
                    {tomando === t.id ? <Loader2 className="animate-spin" /> : <Hand />} Tomar
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {lista.length > 8 && (
        <Link to="/tareas" className="block border-t border-border/70 px-4 py-2 text-center text-xs font-medium text-primary hover:bg-primary/5">
          Ver los {lista.length} en la bandeja
        </Link>
      )}
    </div>
  );
}
