import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardList, Hand, Loader2, Plus, Ticket } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/AppShell";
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
            <p className="text-[11.5px] leading-snug text-muted-foreground">{c.detalle}</p>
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
    <div className="panel flex flex-col overflow-hidden">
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
                  <span className="block text-xs leading-relaxed text-muted-foreground">{a.cuerpo}</span>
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

      const [tareas] = await Promise.all([
        safeList<TareaLite>(
          // Solo los abiertos: los números del inicio no usan el historial.
          api
            .from("tareas")
            .select("id, numero, titulo, estado, prioridad, vence_el, asignado_a, created_at")
            .neq("estado", "cerrado")
            .neq("estado", "cancelado")
            .neq("estado", "resuelto"),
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
      };
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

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

      <ParaAtender />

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
              <li key={t.id} className="flex items-start gap-2.5 px-4 py-2.5 transition-colors hover:bg-primary/5">
                <span className="led mt-1.5 shrink-0" data-tone={PRIORIDAD_DOT[(t.prioridad ?? "").toLowerCase()]} />
                <Link to="/tareas" search={{ ticket: t.id } as never} className="min-w-0 flex-1">
                  <span className="block text-[13.5px] leading-snug">{t.titulo}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
                    {t.numero && <span className="num">#{t.numero}</span>}
                    {t.prioridad && <span className="capitalize">{t.prioridad}</span>}
                    {vencido && <span className="rounded-full bg-crit/12 px-1.5 font-medium text-crit">Vencido {format(new Date(String(t.vence_el).slice(0, 10) + "T12:00"), "dd/MM")}</span>}
                  </span>
                </Link>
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
