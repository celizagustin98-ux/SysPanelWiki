import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  GitBranch,
  Hand,
  History,
  KanbanSquare,
  Loader2,
  MessageSquarePlus,
  Pencil,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Ticket as TicketIcon,
  Trash2,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Adjuntos } from "@/components/Adjuntos";
import { confirmar } from "@/components/Confirmar";
import { StatTile } from "@/components/StatTile";
import { BotonCsv, exportarCsv } from "@/components/tabla/Tabla";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { imprimirActualizacionesMes } from "@/lib/actualizaciones-pdf";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { clicDeFila } from "@/lib/fila-clic";
import { cn } from "@/lib/utils";
import {
  CAPAS,
  ESTADOS_ACTUALIZACION,
  MODULOS_SUGERIDOS,
  PASOS,
  PRIORIDADES,
  TIPOS_CAMBIO,
  capa,
  diasDesde,
  duracion,
  estaAbierta,
  estadoActualizacion,
  leerMensajeDesarrollador,
  moverMes,
  nombreMes,
  pasoActual,
  prioridad,
  tipoCambio,
  type Actualizacion,
  type Cambio,
  type EstadoActualizacion,
  type EventoActualizacion,
  type Prioridad,
  type TipoCambio,
} from "./actualizaciones-dominio";

const hoyISO = () => new Date().toLocaleDateString("sv-SE");
const mesActual = () => hoyISO().slice(0, 7);
const ahoraHora = () => new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
const fechaLarga = (f: string) =>
  new Date(`${f.slice(0, 10)}T00:00:00`).toLocaleDateString("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const soloHora = (iso: string) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
/** ISO → valor de <input type="datetime-local"> en hora local. */
const aInputLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const iniciales = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
const nombreVersion = (a: Pick<Actualizacion, "sistema" | "version">) => `${a.sistema}${a.version ? ` v${a.version}` : ""}`;

function useActualizaciones() {
  return useQuery({
    queryKey: ["sistema_actualizaciones"],
    queryFn: async () => {
      const { data, error } = await api
        .from("sistema_actualizaciones")
        .select("*")
        .order("fecha", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      // Las fechas con hora pueden llegar como Date: se pasan a texto para ordenar y comparar.
      const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : "");
      const isoONull = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
      return ((data ?? []) as Actualizacion[]).map((a) => ({
        ...a,
        fecha: String(a.fecha).slice(0, 10),
        aviso_fecha: a.aviso_fecha ? String(a.aviso_fecha).slice(0, 10) : null,
        created_at: iso(a.created_at),
        updated_at: iso(a.updated_at),
        programada_para: isoONull(a.programada_para),
        iniciada_at: isoONull(a.iniciada_at),
        finalizada_at: isoONull(a.finalizada_at),
        prioridad: a.prioridad ?? "normal",
        capas: a.capas ?? [],
        cambios: Array.isArray(a.cambios) ? a.cambios : [],
      }));
    },
  });
}

function usePerfiles() {
  return useQuery({
    queryKey: ["profiles-directorio"],
    queryFn: async () => {
      const { data } = await api.rpc("directorio_usuarios");
      return ((data ?? []) as { id: string; full_name: string }[]).sort((a, b) => a.full_name.localeCompare(b.full_name, "es"));
    },
  });
}

function useEventos(id: string) {
  return useQuery({
    queryKey: ["act-eventos", id],
    queryFn: async () => {
      const { data, error } = await api.from("sistema_actualizacion_eventos").select("*").eq("actualizacion_id", id).order("created_at", { ascending: true });
      if (error) throw error;
      return ((data ?? []) as EventoActualizacion[]).map((e) => ({
        ...e,
        created_at: new Date(e.created_at).toISOString(),
      }));
    },
  });
}

/** Cambia el estado (o cualquier dato) de una actualización; si pasa a "con problemas" abre un ticket una sola vez. */
function useMover() {
  const qc = useQueryClient();
  const { profile } = useAuth();
  return async (a: Actualizacion, estado: EstadoActualizacion | null, extra: Record<string, unknown> = {}, aviso?: string) => {
    const cambios: Record<string, unknown> = { ...extra };
    if (estado) cambios.estado = estado;
    if (estado === "con_problemas" && !a.ticket_id) {
      const incidencias = (extra.incidencias as string | undefined) ?? a.incidencias;
      const t = await api.from("tareas").insert({
        titulo: `Problema después de actualizar ${nombreVersion(a)}`,
        descripcion: [`Actualización: ${a.titulo}`, incidencias && `Incidencias: ${incidencias}`, a.como_revertir && `Cómo volver atrás: ${a.como_revertir}`]
          .filter(Boolean)
          .join("\n\n"),
        tipo: "incidente",
        prioridad: "alta",
        categoria: "Sistemas",
        estado: "nuevo",
        canal: "sistema",
        solicitante_nombre: profile?.full_name ?? null,
        created_by: profile?.id ?? null,
      });
      const id = (t.data as { id?: string } | null)?.id;
      if (t.error) toast.error(`No se pudo abrir el ticket: ${t.error.message}`);
      else if (id) cambios.ticket_id = id;
    }
    const { error } = await api
      .from("sistema_actualizaciones")
      .update({ ...cambios, updated_at: new Date().toISOString() })
      .eq("id", a.id);
    if (error) {
      toast.error(error.message);
      return false;
    }
    toast.success(
      cambios.ticket_id
        ? "Marcada con problemas: se abrió un ticket para seguirlo"
        : (aviso ?? `Marcada como «${estadoActualizacion(estado ?? a.estado).label.toLowerCase()}»`),
    );
    void qc.invalidateQueries({ queryKey: ["sistema_actualizaciones"] });
    void qc.invalidateQueries({ queryKey: ["act-eventos", a.id] });
    if (cambios.ticket_id) void qc.invalidateQueries({ queryKey: ["tareas"] });
    return true;
  };
}

type Vista = "seguimiento" | "historial";

/** Oficina → versiones de otros sistemas: seguimiento del trabajo (recibida → programada → actualizando → terminada) e historial. */
export function Actualizaciones({ abrirNueva, abrirId }: { abrirNueva?: boolean; abrirId?: string } = {}) {
  const { puedeEscribir, profile } = useAuth();
  const canWrite = puedeEscribir("oficina");
  const { data: todas = [], isLoading } = useActualizaciones();
  const { data: perfiles = [] } = usePerfiles();
  const mover = useMover();
  const [vista, setVista] = useState<Vista>("seguimiento");
  const [mes, setMes] = useState(mesActual);
  const [todoElAnio, setTodoElAnio] = useState(false);
  const [sistema, setSistema] = useState("todos");
  const [soloMias, setSoloMias] = useState(false);
  const [q, setQ] = useState("");
  const [abierta, setAbierta] = useState<string | null>(abrirId ?? null);
  const [editando, setEditando] = useState<Actualizacion | "nueva" | null>(() => (abrirNueva && canWrite ? "nueva" : null));
  const [base, setBase] = useState<Actualizacion | null>(null);
  const [programando, setProgramando] = useState<Actualizacion | null>(null);
  const [terminando, setTerminando] = useState<Actualizacion | null>(null);

  const sistemas = useMemo(() => [...new Set(todas.map((a) => a.sistema))].sort((a, b) => a.localeCompare(b, "es")), [todas]);
  const texto = q.trim().toLowerCase();
  const coincide = (a: Actualizacion) =>
    (sistema === "todos" || a.sistema === sistema) &&
    (!soloMias || a.responsable_id === profile?.id) &&
    (!texto ||
      [a.sistema, a.version, a.titulo, a.desarrollador, a.responsable_nombre, a.incidencias, ...a.cambios.map((c) => `${c.modulo} ${c.detalle}`)].some((v) =>
        String(v ?? "")
          .toLowerCase()
          .includes(texto),
      ));

  const acciones: Acciones = {
    tomar: (a) => void mover(a, null, { responsable_id: profile?.id ?? null, responsable_nombre: profile?.full_name ?? null }, "Ahora sos el responsable"),
    programar: (a) => setProgramando(a),
    empezar: (a) =>
      void mover(
        a,
        "en_curso",
        {
          iniciada_at: new Date().toISOString(),
          ...(a.responsable_id
            ? {}
            : {
                responsable_id: profile?.id ?? null,
                responsable_nombre: profile?.full_name ?? null,
              }),
        },
        "Actualización en curso: al terminar, tocá «Terminar»",
      ),
    terminar: (a) => setTerminando(a),
  };

  const abiertas = todas.filter((a) => estaAbierta(a.estado));
  const detalle = todas.find((a) => a.id === abierta) ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-border bg-card p-0.5 text-xs shadow-xs" role="tablist" aria-label="Vista">
          {(
            [
              ["seguimiento", "Seguimiento", KanbanSquare, abiertas.length],
              ["historial", "Historial", History, 0],
            ] as const
          ).map(([v, l, Icono, n]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={vista === v}
              onClick={() => setVista(v)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium",
                vista === v ? "bg-primary/12 text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icono className="size-3.5" /> {l}
              {n > 0 && <span className="num rounded-full bg-primary/15 px-1.5 text-[10.5px] text-primary">{n}</span>}
            </button>
          ))}
        </div>
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar sistema, versión, módulo, cambio…" className="h-8 pl-8" />
        </div>
        {sistemas.length > 1 && (
          <Select value={sistema} onValueChange={setSistema}>
            <SelectTrigger className="h-8 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los sistemas</SelectItem>
              {sistemas.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <button
          type="button"
          aria-pressed={soloMias}
          onClick={() => setSoloMias((v) => !v)}
          className={cn(
            "h-8 rounded-lg border px-2.5 text-xs font-medium",
            soloMias ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          Mías
        </button>
        {canWrite && (
          <Button
            size="sm"
            className="h-8"
            onClick={() => {
              setBase(null);
              setEditando("nueva");
            }}
          >
            <Plus className="size-3.5" /> Registrar versión
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-2.5 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-40" />
          ))}
        </div>
      ) : vista === "seguimiento" ? (
        <Seguimiento
          todas={todas.filter(coincide)}
          canWrite={canWrite}
          yoId={profile?.id ?? null}
          acciones={acciones}
          onOpen={setAbierta}
          onVerHistorial={() => setVista("historial")}
        />
      ) : (
        <Historial
          todas={todas}
          visibles={todas.filter((a) => (todoElAnio ? a.fecha.startsWith(mes.slice(0, 4)) : a.fecha.startsWith(mes)) && coincide(a))}
          mes={mes}
          setMes={setMes}
          todoElAnio={todoElAnio}
          setTodoElAnio={setTodoElAnio}
          filtro={[sistema !== "todos" && sistema, soloMias && "mías", texto && `«${q}»`].filter(Boolean).join(" · ")}
          onOpen={setAbierta}
        />
      )}

      {detalle && (
        <DetalleActualizacion
          a={detalle}
          canWrite={canWrite}
          perfiles={perfiles}
          acciones={acciones}
          onClose={() => setAbierta(null)}
          onEditar={() => setEditando(detalle)}
          onDuplicar={() => {
            setBase(detalle);
            setAbierta(null);
            setEditando("nueva");
          }}
        />
      )}
      {programando && <DialogProgramar a={programando} perfiles={perfiles} onClose={() => setProgramando(null)} />}
      {terminando && <DialogTerminar a={terminando} onClose={() => setTerminando(null)} />}
      {editando && (
        <FormActualizacion
          a={editando === "nueva" ? null : editando}
          base={editando === "nueva" ? base : null}
          sistemas={sistemas}
          todas={todas}
          perfiles={perfiles}
          onClose={() => setEditando(null)}
          onGuardada={(id, fecha) => {
            setEditando(null);
            setAbierta(id);
            setMes(fecha.slice(0, 7));
          }}
        />
      )}
    </div>
  );
}

type Acciones = {
  tomar: (a: Actualizacion) => void;
  programar: (a: Actualizacion) => void;
  empezar: (a: Actualizacion) => void;
  terminar: (a: Actualizacion) => void;
};

const COLUMNAS: { estado: EstadoActualizacion; titulo: string; vacia: string }[] = [
  { estado: "pendiente", titulo: "Recibidas", vacia: "Nada nuevo del desarrollador" },
  { estado: "programada", titulo: "Programadas", vacia: "Ninguna con fecha" },
  { estado: "en_curso", titulo: "Actualizando", vacia: "Nadie actualizando ahora" },
  { estado: "con_problemas", titulo: "Con problemas", vacia: "Sin problemas abiertos" },
];

/** Tablero de trabajo: qué falta tomar, qué está programado, qué se está subiendo y qué dio problemas. */
function Seguimiento({
  todas,
  canWrite,
  yoId,
  acciones,
  onOpen,
  onVerHistorial,
}: {
  todas: Actualizacion[];
  canWrite: boolean;
  yoId: string | null;
  acciones: Acciones;
  onOpen: (id: string) => void;
  onVerHistorial: () => void;
}) {
  const por = (e: EstadoActualizacion) => todas.filter((a) => a.estado === e);
  const sinResponsable = por("pendiente").filter((a) => !a.responsable_id).length;
  const atrasadas = por("programada").filter((a) => a.programada_para && new Date(a.programada_para) < new Date()).length;
  const mes = mesActual();
  const terminadasMes = todas.filter((a) => a.estado === "subido" && (a.finalizada_at ? aInputLocal(a.finalizada_at) : a.fecha).startsWith(mes)).length;
  const recientes = todas
    .filter((a) => !estaAbierta(a.estado))
    .sort((a, b) => (b.finalizada_at ?? b.updated_at).localeCompare(a.finalizada_at ?? a.updated_at))
    .slice(0, 6);
  // Dentro de cada columna: urgentes primero, después las más viejas.
  const peso = { urgente: 0, alta: 1, normal: 2 } as const;
  const ordenar = (xs: Actualizacion[]) =>
    [...xs].sort(
      (a, b) =>
        peso[a.prioridad] - peso[b.prioridad] ||
        (a.programada_para ?? a.aviso_fecha ?? a.created_at).localeCompare(b.programada_para ?? b.aviso_fecha ?? b.created_at),
    );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatTile
          label="Por tomar"
          value={String(sinResponsable)}
          hint={`${por("pendiente").length} recibidas en total`}
          tone={sinResponsable ? "warn" : "ok"}
        />
        <StatTile
          label="Programadas"
          value={String(por("programada").length)}
          hint={atrasadas ? `${atrasadas} con la fecha vencida` : "al día"}
          tone={atrasadas ? "warn" : undefined}
        />
        <StatTile label="Actualizando ahora" value={String(por("en_curso").length)} hint={por("en_curso")[0]?.responsable_nombre ?? "nadie"} />
        <StatTile
          label="Terminadas este mes"
          value={String(terminadasMes)}
          hint={`${por("con_problemas").length} con problemas abiertos`}
          tone={por("con_problemas").length ? "warn" : "ok"}
        />
      </div>

      <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNAS.map((c) => {
          const filas = ordenar(por(c.estado));
          return (
            <section key={c.estado} className="flex min-h-40 flex-col rounded-xl border border-border/70 bg-muted/25 p-2" aria-label={c.titulo}>
              <header className="mb-2 flex items-center gap-2 px-1">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    {
                      pendiente: "bg-info",
                      programada: "bg-primary",
                      en_curso: "bg-warn",
                      con_problemas: "bg-crit",
                    }[c.estado as "pendiente"],
                  )}
                />
                <h3 className="text-[13px] font-semibold">{c.titulo}</h3>
                <span className="num ml-auto text-xs text-muted-foreground">{filas.length}</span>
              </header>
              {filas.length === 0 ? (
                <p className="grid flex-1 place-items-center rounded-lg border border-dashed border-border/80 px-3 py-6 text-center text-xs text-muted-foreground">
                  {c.vacia}
                </p>
              ) : (
                <div className="space-y-2">
                  {filas.map((a) => (
                    <TarjetaSeguimiento key={a.id} a={a} canWrite={canWrite} yoId={yoId} acciones={acciones} onOpen={() => onOpen(a.id)} />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="eyebrow">Cerradas hace poco</p>
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onVerHistorial}>
            Ver historial completo →
          </Button>
        </div>
        {recientes.length === 0 ? (
          <p className="text-xs text-muted-foreground">Todavía no se terminó ninguna.</p>
        ) : (
          <div className="panel divide-y divide-border/60 overflow-hidden">
            {recientes.map((a) => (
              <FilaActualizacion key={a.id} a={a} onOpen={() => onOpen(a.id)} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Responsable({ nombre, className }: { nombre: string | null; className?: string }) {
  return nombre ? (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs", className)}>
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary/15 text-[9.5px] font-semibold text-primary">{iniciales(nombre)}</span>
      <span className="truncate">{nombre}</span>
    </span>
  ) : (
    <span className={cn("text-xs font-medium text-warn", className)}>Sin responsable</span>
  );
}

function TarjetaSeguimiento({
  a,
  canWrite,
  yoId,
  acciones,
  onOpen,
}: {
  a: Actualizacion;
  canWrite: boolean;
  yoId: string | null;
  acciones: Acciones;
  onOpen: () => void;
}) {
  const pr = prioridad(a.prioridad);
  const dias = diasDesde(a.aviso_fecha ?? a.created_at);
  const vencida = a.estado === "programada" && !!a.programada_para && new Date(a.programada_para) < new Date();
  const verificados = a.cambios.filter((c) => c.ok).length;
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  return (
    <article onClick={(e) => clicDeFila(e, onOpen)} className="fila-clic space-y-1.5 rounded-lg border border-border bg-card p-2.5 shadow-xs">
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="text-[13px] font-semibold">{a.sistema}</span>
        {a.version && <span className="num rounded bg-primary/12 px-1.5 py-px text-[10.5px] font-semibold text-primary">v{a.version}</span>}
        {a.prioridad !== "normal" && <span className={cn("rounded px-1.5 py-px text-[10.5px] font-semibold", pr.chip)}>{pr.label}</span>}
        {a.ambiente === "prueba" && <span className="rounded border border-border px-1.5 py-px text-[10.5px] text-muted-foreground">Prueba</span>}
      </p>
      <p className="line-clamp-2 text-[12.5px] leading-snug">{a.titulo}</p>
      <div className="flex items-center justify-between gap-2">
        <Responsable nombre={a.responsable_nombre} />
        <span
          className={cn("num shrink-0 text-[11px]", vencida || (a.estado === "pendiente" && dias > 2) ? "font-semibold text-warn" : "text-muted-foreground")}
        >
          {a.estado === "pendiente" && (dias === 0 ? "hoy" : `hace ${dias} d`)}
          {a.estado === "programada" && a.programada_para && (vencida ? `venció ${fechaHora(a.programada_para)}` : fechaHora(a.programada_para))}
          {a.estado === "en_curso" && a.iniciada_at && `desde ${soloHora(a.iniciada_at)}`}
          {a.estado === "con_problemas" && (a.finalizada_at ? fechaHora(a.finalizada_at) : fechaLarga(a.fecha))}
        </span>
      </div>
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="num">{a.cambios.length} cambios</span>
        {a.estado === "en_curso" && a.cambios.length > 0 && (
          <span className="num">
            · {verificados}/{a.cambios.length} verificados
          </span>
        )}
        {a.ticket_id && (
          <span className="inline-flex items-center gap-0.5 text-warn">
            <TicketIcon className="size-3" /> ticket
          </span>
        )}
      </div>
      {canWrite && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {a.estado === "pendiente" && !a.responsable_id && (
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={stop(() => acciones.tomar(a))}>
              <Hand className="size-3.5" /> Tomar
            </Button>
          )}
          {a.estado === "pendiente" && (
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={stop(() => acciones.programar(a))}>
              <CalendarClock className="size-3.5" /> Programar
            </Button>
          )}
          {(a.estado === "pendiente" || a.estado === "programada") && (
            <Button size="sm" variant={a.estado === "programada" ? "default" : "ghost"} className="h-7 px-2 text-xs" onClick={stop(() => acciones.empezar(a))}>
              <PlayCircle className="size-3.5" /> Empezar
            </Button>
          )}
          {a.estado === "en_curso" && (
            <Button size="sm" className="h-7 px-2 text-xs" onClick={stop(() => acciones.terminar(a))}>
              <Check className="size-3.5" /> Terminar
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

/** Registro mensual o anual: lo que ya se subió, agrupado por día. */
function Historial({
  todas,
  visibles,
  mes,
  setMes,
  todoElAnio,
  setTodoElAnio,
  filtro,
  onOpen,
}: {
  todas: Actualizacion[];
  visibles: Actualizacion[];
  mes: string;
  setMes: (f: (m: string) => string) => void;
  todoElAnio: boolean;
  setTodoElAnio: (v: boolean) => void;
  filtro: string;
  onOpen: (id: string) => void;
}) {
  const periodo = todoElAnio ? `Año ${mes.slice(0, 4)}` : nombreMes(mes);
  const delPeriodo = todas.filter((a) => (todoElAnio ? a.fecha.startsWith(mes.slice(0, 4)) : a.fecha.startsWith(mes)));
  const cambiosTotales = visibles.reduce((s, a) => s + a.cambios.length, 0);
  const conCapa = (c: string) => visibles.filter((a) => a.capas.includes(c)).length;
  const problemas = visibles.filter((a) => a.estado === "con_problemas" || a.estado === "revertido").length;
  const conDuracion = visibles.map((a) => duracion(a.iniciada_at, a.finalizada_at)).filter(Boolean).length;

  const grupos = useMemo(() => {
    const m = new Map<string, Actualizacion[]>();
    for (const a of visibles) {
      const k = todoElAnio ? a.fecha.slice(0, 7) : a.fecha.slice(0, 10);
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return [...m.entries()];
  }, [visibles, todoElAnio]);

  const exportar = () =>
    exportarCsv(
      `actualizaciones-${todoElAnio ? mes.slice(0, 4) : mes}`,
      [
        { titulo: "Fecha", valor: (a: Actualizacion) => a.fecha.slice(0, 10) },
        { titulo: "Hora", valor: (a) => a.hora ?? "" },
        { titulo: "Sistema", valor: (a) => a.sistema },
        { titulo: "Versión", valor: (a) => a.version ?? "" },
        { titulo: "Título", valor: (a) => a.titulo },
        { titulo: "Estado", valor: (a) => estadoActualizacion(a.estado).label },
        { titulo: "Prioridad", valor: (a) => prioridad(a.prioridad).label },
        { titulo: "Responsable", valor: (a) => a.responsable_nombre ?? "" },
        { titulo: "Recibida", valor: (a) => a.aviso_fecha ?? "" },
        {
          titulo: "Programada para",
          valor: (a) => (a.programada_para ? aInputLocal(a.programada_para).replace("T", " ") : ""),
        },
        {
          titulo: "Inicio",
          valor: (a) => (a.iniciada_at ? aInputLocal(a.iniciada_at).replace("T", " ") : ""),
        },
        {
          titulo: "Fin",
          valor: (a) => (a.finalizada_at ? aInputLocal(a.finalizada_at).replace("T", " ") : ""),
        },
        { titulo: "Duración", valor: (a) => duracion(a.iniciada_at, a.finalizada_at) ?? "" },
        { titulo: "Ambiente", valor: (a) => (a.ambiente === "prueba" ? "Prueba" : "Producción") },
        { titulo: "Capas", valor: (a) => a.capas.map((c) => capa(c).label).join(", ") },
        {
          titulo: "Cambios",
          valor: (a) => a.cambios.map((c) => `[${c.modulo} · ${tipoCambio(c.tipo).label}${c.ok ? " · verificado" : ""}] ${c.detalle}`).join(" | "),
        },
        { titulo: "Desarrollador", valor: (a) => a.desarrollador ?? "" },
        { titulo: "Subió", valor: (a) => a.subido_por_nombre ?? "" },
        {
          titulo: "Corte (min)",
          valor: (a) => (a.requiere_corte ? (a.corte_minutos ?? "sí") : ""),
        },
        { titulo: "Respaldo previo", valor: (a) => (a.respaldo_previo ? "Sí" : "No") },
        { titulo: "Pruebas", valor: (a) => a.pruebas ?? "" },
        { titulo: "Incidencias", valor: (a) => a.incidencias ?? "" },
      ],
      visibles,
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-border bg-card shadow-xs">
          <Button size="icon" variant="ghost" className="size-8" aria-label="Anterior" onClick={() => setMes((m) => moverMes(m, todoElAnio ? -12 : -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-[9.5rem] text-center text-[13px] font-semibold">{periodo}</span>
          <Button size="icon" variant="ghost" className="size-8" aria-label="Siguiente" onClick={() => setMes((m) => moverMes(m, todoElAnio ? 12 : 1))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="flex rounded-lg border border-border bg-card p-0.5 text-xs shadow-xs">
          {(
            [
              [false, "Mes"],
              [true, "Año"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={l}
              type="button"
              onClick={() => setTodoElAnio(v)}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium",
                todoElAnio === v ? "bg-primary/12 text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {l}
            </button>
          ))}
        </div>
        {mes !== mesActual() && (
          <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setMes(() => mesActual())}>
            Hoy
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <BotonCsv onClick={exportar} disabled={!visibles.length} />
          <Button size="sm" variant="outline" className="h-8" disabled={!visibles.length} onClick={() => imprimirActualizacionesMes(periodo, visibles, filtro)}>
            <FileText className="size-3.5" /> PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatTile label="Versiones" value={String(visibles.length)} hint={periodo} />
        <StatTile
          label="Cambios registrados"
          value={String(cambiosTotales)}
          hint={`${visibles.filter((a) => a.cambios.some((c) => c.tipo === "correccion")).length} con correcciones`}
        />
        <StatTile
          label="Backend / Frontend"
          value={`${conCapa("backend")} / ${conCapa("frontend")}`}
          hint={`${conCapa("base_datos")} con cambios en la base`}
        />
        <StatTile
          label="Con problemas"
          value={String(problemas)}
          hint={conDuracion ? `${conDuracion} con tiempo registrado` : "con problemas o revertidas"}
          tone={problemas ? "warn" : "ok"}
        />
      </div>

      {visibles.length === 0 ? (
        <div className="empty-state panel bg-grid">
          <GitBranch className="mb-2 size-6 text-muted-foreground" />
          <p className="text-sm font-semibold">{delPeriodo.length ? "Ninguna coincide con el filtro" : `Sin versiones en ${periodo.toLowerCase()}`}</p>
          <p className="mt-1 max-w-md text-[13px] text-muted-foreground">
            Cuando el desarrollador avise que dejó una versión nueva, registrala: pegás su mensaje y el sistema arma la lista de cambios.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {grupos.map(([k, filas]) => (
            <section key={k} className="space-y-1.5">
              <p className="eyebrow">
                {todoElAnio ? nombreMes(k) : fechaLarga(k)} · {filas.length}
              </p>
              <div className="panel stagger divide-y divide-border/60 overflow-hidden">
                {filas.map((a) => (
                  <FilaActualizacion key={a.id} a={a} onOpen={() => onOpen(a.id)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function FilaActualizacion({ a, onOpen }: { a: Actualizacion; onOpen: () => void }) {
  const est = estadoActualizacion(a.estado);
  const modulos = [...new Set(a.cambios.map((c) => c.modulo))];
  const fecha = new Date(`${a.fecha.slice(0, 10)}T00:00:00`);
  const dur = duracion(a.iniciada_at, a.finalizada_at);
  return (
    <div onClick={(e) => clicDeFila(e, onOpen)} className="fila-clic flex items-start gap-3 px-4 py-3">
      <div className="grid w-11 shrink-0 place-items-center rounded-lg border border-border bg-muted/40 py-1 text-center leading-none">
        <span className="num text-base font-semibold">{fecha.getDate()}</span>
        <span className="text-[10px] uppercase text-muted-foreground">{fecha.toLocaleDateString("es-AR", { month: "short" }).replace(".", "")}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13.5px] font-semibold">{a.sistema}</span>
          {a.version && <span className="num rounded bg-primary/12 px-1.5 py-px text-[11px] font-semibold text-primary">v{a.version}</span>}
          <Badge variant={est.variant}>{est.label}</Badge>
          {a.ambiente === "prueba" && <Badge variant="outline">Prueba</Badge>}
        </p>
        <p className="truncate text-[13px]">{a.titulo}</p>
        <p className="flex flex-wrap items-center gap-1">
          {a.capas.map((c) => (
            <span key={c} className={cn("rounded border px-1.5 py-px text-[10.5px] font-medium", capa(c).chip)}>
              {capa(c).label}
            </span>
          ))}
          {modulos.slice(0, 4).map((m) => (
            <span key={m} className="rounded bg-muted px-1.5 py-px text-[10.5px] text-muted-foreground">
              {m}
            </span>
          ))}
          {modulos.length > 4 && <span className="text-[10.5px] text-muted-foreground">+{modulos.length - 4}</span>}
        </p>
      </div>
      <div className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
        <p className="num font-medium text-foreground">{a.cambios.length} cambios</p>
        {a.hora && (
          <p className="num">
            {a.hora} h{dur ? ` · ${dur}` : ""}
          </p>
        )}
        {(a.responsable_nombre ?? a.subido_por_nombre) && <p className="max-w-[9rem] truncate">{a.responsable_nombre ?? a.subido_por_nombre}</p>}
      </div>
    </div>
  );
}

/** Barra de pasos: Recibida → Programada → Actualizando → Terminada, con la fecha de cada uno. */
function Pasos({ a }: { a: Actualizacion }) {
  const actual = pasoActual(a.estado);
  const fechas = [
    a.aviso_fecha ? fechaLarga(a.aviso_fecha) : fechaHora(a.created_at),
    a.programada_para ? fechaHora(a.programada_para) : null,
    a.iniciada_at ? fechaHora(a.iniciada_at) : null,
    a.finalizada_at ? fechaHora(a.finalizada_at) : a.estado === "subido" ? `${fechaLarga(a.fecha)}${a.hora ? ` ${a.hora}` : ""}` : null,
  ];
  if (a.estado === "cancelada")
    return (
      <p className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[13px] text-muted-foreground">
        <Ban className="size-4" /> Cancelada: no se va a subir.
      </p>
    );
  return (
    <ol className="grid grid-cols-4 gap-1" aria-label="Avance">
      {PASOS.map((p, i) => {
        // Si se empezó sin programar, ese paso queda salteado (gris, sin tilde).
        const salteado = i === 1 && i < actual && !a.programada_para;
        const hecho = !salteado && (i < actual || (i === actual && a.estado === "subido"));
        const ahora = i === actual && a.estado !== "subido";
        const final = i === 3 && (a.estado === "con_problemas" || a.estado === "revertido");
        return (
          <li key={p.estado} className="min-w-0" aria-current={ahora ? "step" : undefined}>
            <div className={cn("h-1.5 rounded-full", final ? "bg-crit" : hecho ? "bg-ok" : ahora ? "bg-primary" : "bg-muted")} />
            <p
              className={cn("mt-1 flex items-center gap-1 text-[11.5px] font-semibold", hecho || ahora || final ? "text-foreground" : "text-muted-foreground")}
            >
              {hecho && !final && <Check className="size-3 text-ok" />}
              {final ? estadoActualizacion(a.estado).label : p.label}
            </p>
            <p className="truncate text-[10.5px] text-muted-foreground">{salteado ? "sin programar" : (i <= actual && fechas[i]) || "—"}</p>
          </li>
        );
      })}
    </ol>
  );
}

function DetalleActualizacion({
  a,
  canWrite,
  perfiles,
  acciones,
  onClose,
  onEditar,
  onDuplicar,
}: {
  a: Actualizacion;
  canWrite: boolean;
  perfiles: { id: string; full_name: string }[];
  acciones: Acciones;
  onClose: () => void;
  onEditar: () => void;
  onDuplicar: () => void;
}) {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const mover = useMover();
  const est = estadoActualizacion(a.estado);
  const pr = prioridad(a.prioridad);
  const { data: eventos = [] } = useEventos(a.id);
  const [verMensaje, setVerMensaje] = useState(false);
  const [nota, setNota] = useState("");
  const [guardandoNota, setGuardandoNota] = useState(false);
  const porModulo = useMemo(() => {
    const m = new Map<string, { c: Cambio; i: number }[]>();
    a.cambios.forEach((c, i) => m.set(c.modulo, [...(m.get(c.modulo) ?? []), { c, i }]));
    return [...m.entries()];
  }, [a.cambios]);
  const verificados = a.cambios.filter((c) => c.ok).length;
  const puedeVerificar = canWrite && (a.estado === "en_curso" || a.estado === "subido" || a.estado === "con_problemas");

  const marcarCambio = async (i: number, ok: boolean) => {
    const cambios = a.cambios.map((c, j) => (j === i ? { ...c, ok } : c));
    const { error } = await api
      .from("sistema_actualizaciones")
      .update({ cambios: JSON.stringify(cambios), updated_at: new Date().toISOString() })
      .eq("id", a.id);
    if (error) return toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["sistema_actualizaciones"] });
  };
  const agregarNota = async () => {
    const texto = nota.trim();
    if (!texto) return;
    setGuardandoNota(true);
    const { error } = await api.from("sistema_actualizacion_eventos").insert({
      actualizacion_id: a.id,
      tipo: "nota",
      texto,
      autor_id: profile?.id ?? null,
      autor_nombre: profile?.full_name ?? null,
    });
    setGuardandoNota(false);
    if (error) return toast.error(error.message);
    setNota("");
    void qc.invalidateQueries({ queryKey: ["act-eventos", a.id] });
  };
  const asignar = (id: string) => {
    const p = perfiles.find((x) => x.id === id);
    void mover(
      a,
      null,
      { responsable_id: p?.id ?? null, responsable_nombre: p?.full_name ?? null },
      p ? `Responsable: ${p.full_name}` : "Quedó sin responsable",
    );
  };
  const cancelar = async () => {
    if (
      !(await confirmar(`¿Cancelar la actualización de ${nombreVersion(a)}?`, {
        detalle: "Queda en el historial como cancelada. Se puede reabrir después.",
      }))
    )
      return;
    void mover(a, "cancelada", {}, "Actualización cancelada");
  };
  const eliminar = async () => {
    if (
      !(await confirmar(`¿Eliminar el registro de ${nombreVersion(a)}?`, {
        detalle: "Se borra del historial con todo su registro. No se puede deshacer.",
        peligro: true,
      }))
    )
      return;
    const { error } = await api.from("sistema_actualizaciones").delete().eq("id", a.id);
    if (error) return toast.error(error.message);
    toast.success("Registro eliminado");
    onClose();
    void qc.invalidateQueries({ queryKey: ["sistema_actualizaciones"] });
  };

  const datos: [string, string | null][] = [
    ["Prioridad", pr.label],
    ["Ambiente", a.ambiente === "prueba" ? "Prueba" : "Producción"],
    ["Desarrollador", a.desarrollador],
    ["Aviso recibido", a.aviso_fecha ? fechaLarga(a.aviso_fecha) : null],
    ["Programada para", a.programada_para ? fechaHora(a.programada_para) : null],
    ["Duración", duracion(a.iniciada_at, a.finalizada_at)],
    ["Subió", a.estado === "subido" || a.estado === "con_problemas" || a.estado === "revertido" ? a.subido_por_nombre : null],
    ["Corte de servicio", a.requiere_corte ? (a.corte_minutos ? `Sí, ${a.corte_minutos} min` : "Sí") : null],
    ["Respaldo previo", a.estado === "subido" || a.estado === "en_curso" ? (a.respaldo_previo ? "Sí" : "No") : null],
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">
            {a.sistema}
            {a.version && <span className="num rounded bg-primary/12 px-1.5 py-px text-sm font-semibold text-primary">v{a.version}</span>}
            <Badge variant={est.variant}>{est.label}</Badge>
            {a.prioridad !== "normal" && <span className={cn("rounded px-1.5 py-px text-xs font-semibold", pr.chip)}>{pr.label}</span>}
          </DialogTitle>
          <DialogDescription>{a.titulo}</DialogDescription>
        </DialogHeader>

        <Pasos a={a} />

        {/* Responsable y próximo paso: lo primero que se mira. */}
        <section className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-muted/20 p-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-muted-foreground">Responsable</p>
            {canWrite ? (
              <Select value={a.responsable_id ?? "ninguno"} onValueChange={(v) => asignar(v === "ninguno" ? "" : v)}>
                <SelectTrigger className="mt-0.5 h-8 w-full max-w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguno">Sin responsable</SelectItem>
                  {a.responsable_id && !perfiles.some((p) => p.id === a.responsable_id) && (
                    <SelectItem value={a.responsable_id}>{a.responsable_nombre ?? "Usuario"}</SelectItem>
                  )}
                  {perfiles.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.full_name}
                      {p.id === profile?.id ? " (yo)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Responsable nombre={a.responsable_nombre} className="mt-1" />
            )}
          </div>
          {canWrite && (
            <div className="flex flex-wrap gap-1.5">
              {a.estado === "pendiente" && a.responsable_id !== profile?.id && (
                <Button size="sm" variant="outline" onClick={() => acciones.tomar(a)}>
                  <Hand className="size-3.5" /> Tomarla
                </Button>
              )}
              {(a.estado === "pendiente" || a.estado === "programada") && (
                <Button size="sm" variant="outline" onClick={() => acciones.programar(a)}>
                  <CalendarClock className="size-3.5" /> {a.estado === "programada" ? "Reprogramar" : "Programar"}
                </Button>
              )}
              {(a.estado === "pendiente" || a.estado === "programada") && (
                <Button size="sm" onClick={() => acciones.empezar(a)}>
                  <PlayCircle className="size-3.5" /> Empezar a actualizar
                </Button>
              )}
              {a.estado === "en_curso" && (
                <Button size="sm" onClick={() => acciones.terminar(a)}>
                  <Check className="size-3.5" /> Terminar
                </Button>
              )}
              {a.estado === "subido" && (
                <Button size="sm" variant="outline" onClick={() => void mover(a, "con_problemas")}>
                  <AlertTriangle className="size-3.5" /> Reportar problema
                </Button>
              )}
              {a.estado === "con_problemas" && (
                <Button size="sm" onClick={() => void mover(a, "subido", {}, "Problema resuelto: quedó terminada")}>
                  <Check className="size-3.5" /> Problema resuelto
                </Button>
              )}
              {(a.estado === "subido" || a.estado === "con_problemas") && (
                <Button size="sm" variant="outline" onClick={() => void mover(a, "revertido", {}, "Marcada como revertida")}>
                  <Undo2 className="size-3.5" /> Revertida
                </Button>
              )}
              {(a.estado === "cancelada" || a.estado === "revertido") && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void mover(a, "pendiente", { iniciada_at: null, finalizada_at: null }, "Reabierta: volvió a «Recibidas»")}
                >
                  <RotateCcw className="size-3.5" /> Reabrir
                </Button>
              )}
            </div>
          )}
        </section>

        {a.capas.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {a.capas.map((c) => (
              <span key={c} className={cn("rounded-md border px-2 py-0.5 text-xs font-medium", capa(c).chip)}>
                {capa(c).label}
              </span>
            ))}
          </div>
        )}

        <dl className="grid gap-x-4 gap-y-2 rounded-lg border border-border/70 p-3 text-[13px] sm:grid-cols-3">
          {datos
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 sm:block">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
        </dl>

        <section className="space-y-2">
          <p className="eyebrow flex items-center gap-2">
            Cambios ({a.cambios.length})
            {puedeVerificar && a.cambios.length > 0 && (
              <span className={cn("num normal-case tracking-normal", verificados === a.cambios.length ? "text-ok" : "text-muted-foreground")}>
                · {verificados}/{a.cambios.length} verificados
              </span>
            )}
          </p>
          {porModulo.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin detalle de cambios.</p>
          ) : (
            <div className="space-y-2">
              {porModulo.map(([modulo, cs]) => (
                <div key={modulo} className="rounded-lg border border-border/70 p-2.5">
                  <p className="mb-1.5 text-xs font-semibold">{modulo}</p>
                  <ul className="space-y-1">
                    {cs.map(({ c, i }) => (
                      <li key={i} className="flex items-start gap-2 text-[13px]">
                        {puedeVerificar && (
                          <Checkbox
                            className="mt-0.5"
                            checked={!!c.ok}
                            onCheckedChange={(v) => void marcarCambio(i, v === true)}
                            aria-label={`Verificado: ${c.detalle}`}
                          />
                        )}
                        <span className={cn("mt-px shrink-0 rounded px-1.5 py-px text-[10.5px] font-semibold", tipoCambio(c.tipo).chip)}>
                          {tipoCambio(c.tipo).label}
                        </span>
                        <span className={cn("leading-snug", c.ok && "text-muted-foreground")}>{c.detalle}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        {(a.pruebas || a.incidencias || a.como_revertir) && (
          <section className="grid gap-2 text-[13px]">
            {a.pruebas && (
              <div className="rounded-lg bg-ok/8 px-3 py-2">
                <p className="text-xs font-semibold text-ok">Qué se probó</p>
                <p className="whitespace-pre-wrap">{a.pruebas}</p>
              </div>
            )}
            {a.incidencias && (
              <div className="rounded-lg bg-warn/10 px-3 py-2">
                <p className="flex items-center gap-1 text-xs font-semibold">
                  <AlertTriangle className="size-3.5" /> Incidencias
                </p>
                <p className="whitespace-pre-wrap">{a.incidencias}</p>
              </div>
            )}
            {a.como_revertir && (
              <div className="rounded-lg bg-muted/50 px-3 py-2">
                <p className="text-xs font-semibold">Cómo volver atrás</p>
                <p className="whitespace-pre-wrap">{a.como_revertir}</p>
              </div>
            )}
          </section>
        )}

        {a.ticket_id && (
          <Link
            to="/tareas"
            search={{ ticket: a.ticket_id }}
            className="inline-flex w-fit items-center gap-1.5 rounded-md border border-warn/40 bg-warn/8 px-2.5 py-1 text-xs font-medium hover:border-warn"
          >
            <TicketIcon className="size-3.5" /> Ver el ticket del problema →
          </Link>
        )}

        <section className="space-y-2">
          <p className="eyebrow">Registro</p>
          {eventos.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sin movimientos registrados.</p>
          ) : (
            <ol className="relative space-y-2.5 border-l border-border pl-4">
              {eventos.map((e) => (
                <li key={e.id} className="relative text-[13px]">
                  <span
                    className={cn(
                      "absolute -left-[1.3rem] top-1.5 size-2 rounded-full ring-2 ring-background",
                      e.tipo === "nota" ? "bg-muted-foreground" : "bg-primary",
                    )}
                  />
                  <p className={cn("leading-snug", e.tipo === "nota" ? "whitespace-pre-wrap" : "font-medium")}>{e.texto}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {e.autor_nombre ?? "Sistema"} · {fechaHora(e.created_at)}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {canWrite && (
            <div className="flex items-start gap-2">
              <Textarea
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                rows={1}
                placeholder="Agregar una nota: qué dijo el desarrollador, qué se coordinó, un problema…"
                className="min-h-9 text-[13px]"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void agregarNota();
                }}
              />
              <Button size="sm" variant="outline" className="h-9 shrink-0" disabled={!nota.trim() || guardandoNota} onClick={() => void agregarNota()}>
                {guardandoNota ? <Loader2 className="size-3.5 animate-spin" /> : <MessageSquarePlus className="size-3.5" />} Anotar
              </Button>
            </div>
          )}
        </section>

        {a.mensaje_original && (
          <section>
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => setVerMensaje((v) => !v)}>
              {verMensaje ? "Ocultar el mensaje del desarrollador" : "Ver el mensaje original del desarrollador"}
            </button>
            {verMensaje && (
              <pre className="mt-1.5 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 font-sans text-[12.5px]">
                {a.mensaje_original}
              </pre>
            )}
          </section>
        )}

        <section className="space-y-1.5">
          <p className="eyebrow">Archivos</p>
          <Adjuntos entidad="actualizacion" entidadId={a.id} canEdit={canWrite} compacto />
        </section>

        {canWrite && (
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div className="flex gap-1.5">
              {(a.estado === "pendiente" || a.estado === "programada") && (
                <Button size="sm" variant="ghost" onClick={() => void cancelar()}>
                  <Ban className="size-3.5" /> Cancelar actualización
                </Button>
              )}
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="ghost" onClick={onDuplicar} title="Nueva versión del mismo sistema con estos datos">
                <Copy className="size-3.5" /> Usar como base
              </Button>
              <Button size="sm" variant="ghost" className="text-destructive" aria-label="Eliminar registro" onClick={() => void eliminar()}>
                <Trash2 className="size-3.5" />
              </Button>
              <Button size="sm" variant="outline" onClick={onEditar}>
                <Pencil className="size-3.5" /> Editar
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Fijar fecha, hora y responsable para subir la versión. */
function DialogProgramar({ a, perfiles, onClose }: { a: Actualizacion; perfiles: { id: string; full_name: string }[]; onClose: () => void }) {
  const { profile } = useAuth();
  const mover = useMover();
  const manana = new Date();
  manana.setDate(manana.getDate() + 1);
  manana.setHours(7, 0, 0, 0);
  const [cuando, setCuando] = useState(aInputLocal(a.programada_para ?? manana.toISOString()));
  const [resp, setResp] = useState(a.responsable_id ?? profile?.id ?? "");
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    if (!cuando) return toast.error("Indicá fecha y hora");
    const p = perfiles.find((x) => x.id === resp);
    setGuardando(true);
    const ok = await mover(
      a,
      "programada",
      {
        programada_para: new Date(cuando).toISOString(),
        responsable_id: resp || null,
        responsable_nombre: p?.full_name ?? (resp === profile?.id ? profile?.full_name : null) ?? null,
      },
      `Programada para el ${fechaHora(new Date(cuando).toISOString())}`,
    );
    setGuardando(false);
    if (ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !guardando && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Programar {nombreVersion(a)}</DialogTitle>
          <DialogDescription>Cuándo se sube y quién se encarga. Le llega un aviso al responsable.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Fecha y hora</Label>
            <Input type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} className="[color-scheme:light] dark:[color-scheme:dark]" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Responsable</Label>
            <Select value={resp || "ninguno"} onValueChange={(v) => setResp(v === "ninguno" ? "" : v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ninguno">Sin responsable</SelectItem>
                {perfiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name}
                    {p.id === profile?.id ? " (yo)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {a.requiere_corte && (
            <p className="flex items-center gap-1.5 rounded-md bg-warn/10 px-2.5 py-1.5 text-xs">
              <AlertTriangle className="size-3.5" /> Esta versión requiere corte de servicio: conviene avisar a los usuarios.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button onClick={() => void guardar()} disabled={guardando}>
            {guardando ? <Loader2 className="animate-spin" /> : <CalendarClock />} Programar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Resultado = "subido" | "con_problemas" | "revertido";

/** Cierre de la actualización: resultado, verificación de cada cambio, pruebas e incidencias. */
function DialogTerminar({ a, onClose }: { a: Actualizacion; onClose: () => void }) {
  const { profile } = useAuth();
  const mover = useMover();
  const [resultado, setResultado] = useState<Resultado>("subido");
  const [cuando, setCuando] = useState(aInputLocal(new Date().toISOString()));
  const [cambios, setCambios] = useState<Cambio[]>(a.cambios);
  const [respaldo, setRespaldo] = useState(a.respaldo_previo);
  const [corte, setCorte] = useState(a.requiere_corte);
  const [minutos, setMinutos] = useState(a.corte_minutos != null ? String(a.corte_minutos) : "");
  const [pruebas, setPruebas] = useState(a.pruebas ?? "");
  const [incidencias, setIncidencias] = useState(a.incidencias ?? "");
  const [guardando, setGuardando] = useState(false);
  const verificados = cambios.filter((c) => c.ok).length;

  const guardar = async () => {
    if (!cuando) return toast.error("Indicá cuándo terminó");
    if (resultado !== "subido" && !incidencias.trim()) return toast.error("Contá qué problema hubo");
    // El campo va al minuto: si quedó antes del inicio (mismo minuto), se toma el inicio.
    const elegido = new Date(cuando);
    const fin = a.iniciada_at && elegido < new Date(a.iniciada_at) ? new Date(a.iniciada_at) : elegido;
    setGuardando(true);
    const ok = await mover(
      a,
      resultado,
      {
        finalizada_at: fin.toISOString(),
        iniciada_at: a.iniciada_at ?? fin.toISOString(),
        fecha: aInputLocal(fin.toISOString()).slice(0, 10),
        hora: aInputLocal(fin.toISOString()).slice(11, 16),
        subido_por_nombre: a.responsable_nombre ?? profile?.full_name ?? null,
        cambios: JSON.stringify(cambios),
        respaldo_previo: respaldo,
        requiere_corte: corte,
        corte_minutos: corte && minutos ? Math.max(0, Math.round(Number(minutos) || 0)) : null,
        pruebas: pruebas.trim() || null,
        incidencias: incidencias.trim() || null,
      },
      resultado === "subido" ? "Actualización terminada" : resultado === "revertido" ? "Registrada como revertida" : undefined,
    );
    setGuardando(false);
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !guardando && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Terminar {nombreVersion(a)}</DialogTitle>
          <DialogDescription>{a.iniciada_at ? `Empezó ${fechaHora(a.iniciada_at)}. ` : ""}Dejá constancia de cómo quedó.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Resultado">
            {(
              [
                ["subido", "Quedó bien", "border-ok/50 bg-ok/10 text-ok"],
                ["con_problemas", "Con problemas", "border-warn/50 bg-warn/12"],
                ["revertido", "Se revirtió", "border-crit/50 bg-crit/10 text-crit"],
              ] as const
            ).map(([v, l, on]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={resultado === v}
                onClick={() => setResultado(v)}
                className={cn(
                  "rounded-lg border px-2 py-2 text-[13px] font-medium",
                  resultado === v ? on : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {l}
              </button>
            ))}
          </div>
          {resultado === "con_problemas" && !a.ticket_id && (
            <p className="text-xs text-muted-foreground">Se abre un ticket de incidente para seguir el problema.</p>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Terminó</Label>
            <Input
              type="datetime-local"
              value={cuando}
              onChange={(e) => setCuando(e.target.value)}
              className="w-56 [color-scheme:light] dark:[color-scheme:dark]"
            />
          </div>
          {cambios.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs">
                  Cambios verificados ({verificados}/{cambios.length})
                </Label>
                <button
                  type="button"
                  className="text-xs text-primary hover:underline"
                  onClick={() => setCambios((cs) => cs.map((c) => ({ ...c, ok: verificados !== cs.length })))}
                >
                  {verificados === cambios.length ? "Desmarcar todos" : "Marcar todos"}
                </button>
              </div>
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border/70 p-2">
                {cambios.map((c, i) => (
                  <li key={i}>
                    <label className="flex items-start gap-2 text-[13px]">
                      <Checkbox
                        className="mt-0.5"
                        checked={!!c.ok}
                        onCheckedChange={(v) => setCambios((cs) => cs.map((x, j) => (j === i ? { ...x, ok: v === true } : x)))}
                      />
                      <span className="leading-snug">
                        <span className="text-muted-foreground">{c.modulo} · </span>
                        {c.detalle}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox checked={respaldo} onCheckedChange={(v) => setRespaldo(v === true)} /> Se hizo respaldo antes
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={corte} onCheckedChange={(v) => setCorte(v === true)} /> Hubo corte de servicio
            </label>
            {corte && (
              <span className="flex items-center gap-1.5">
                <Input value={minutos} onChange={(e) => setMinutos(e.target.value)} inputMode="numeric" className="num h-8 w-16" placeholder="0" /> min
              </span>
            )}
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Qué se probó</Label>
            <Textarea value={pruebas} onChange={(e) => setPruebas(e.target.value)} rows={2} placeholder="Ingreso, alta de usuario de prueba, impresión…" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{resultado === "subido" ? "Observaciones" : "Qué problema hubo *"}</Label>
            <Textarea value={incidencias} onChange={(e) => setIncidencias(e.target.value)} rows={2} placeholder="Errores encontrados, quejas de usuarios…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button onClick={() => void guardar()} disabled={guardando}>
            {guardando ? <Loader2 className="animate-spin" /> : <Check />} Terminar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Borrador = {
  sistema: string;
  version: string;
  titulo: string;
  fecha: string;
  hora: string;
  estado: EstadoActualizacion;
  ambiente: "produccion" | "prueba";
  capas: string[];
  cambios: Cambio[];
  desarrollador: string;
  aviso_fecha: string;
  mensaje_original: string;
  requiere_corte: boolean;
  corte_minutos: string;
  respaldo_previo: boolean;
  pruebas: string;
  incidencias: string;
  como_revertir: string;
  subido_por_nombre: string;
  prioridad: Prioridad;
  responsable_id: string;
  programada_para: string;
};

const FINALIZADOS: EstadoActualizacion[] = ["subido", "con_problemas", "revertido"];

function FormActualizacion({
  a,
  base,
  sistemas,
  todas,
  perfiles,
  onClose,
  onGuardada,
}: {
  a: Actualizacion | null;
  base: Actualizacion | null;
  sistemas: string[];
  todas: Actualizacion[];
  perfiles: { id: string; full_name: string }[];
  onClose: () => void;
  onGuardada: (id: string, fecha: string) => void;
}) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const origen = a ?? base;
  const [f, setF] = useState<Borrador>(() => ({
    sistema: origen?.sistema ?? sistemas[0] ?? "",
    version: a?.version ?? "",
    titulo: a?.titulo ?? "",
    fecha: a?.fecha.slice(0, 10) ?? hoyISO(),
    hora: a?.hora ?? ahoraHora(),
    estado: a?.estado ?? "pendiente",
    ambiente: origen?.ambiente ?? "produccion",
    capas: a?.capas ?? [],
    cambios: a?.cambios ?? [],
    desarrollador: origen?.desarrollador ?? "",
    aviso_fecha: a ? (a.aviso_fecha?.slice(0, 10) ?? "") : hoyISO(),
    mensaje_original: a?.mensaje_original ?? "",
    requiere_corte: a?.requiere_corte ?? false,
    corte_minutos: a?.corte_minutos != null ? String(a.corte_minutos) : "",
    respaldo_previo: a?.respaldo_previo ?? origen?.respaldo_previo ?? true,
    pruebas: a?.pruebas ?? "",
    incidencias: a?.incidencias ?? "",
    como_revertir: a?.como_revertir ?? origen?.como_revertir ?? "",
    subido_por_nombre: a?.subido_por_nombre ?? profile?.full_name ?? "",
    prioridad: a?.prioridad ?? "normal",
    responsable_id: a ? (a.responsable_id ?? "") : "",
    programada_para: aInputLocal(a?.programada_para ?? null),
  }));
  const finalizado = FINALIZADOS.includes(f.estado);
  const [guardando, setGuardando] = useState(false);
  const set = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setF((x) => ({ ...x, [k]: v }));

  const desarrolladores = useMemo(() => [...new Set(todas.map((x) => x.desarrollador).filter((x): x is string => !!x))], [todas]);
  const modulos = useMemo(() => [...new Set([...todas.flatMap((x) => x.cambios.map((c) => c.modulo)), ...MODULOS_SUGERIDOS])], [todas]);
  const ultima = todas.find((x) => x.sistema === f.sistema && x.id !== a?.id);
  const versionRepetida = !!f.version.trim() && todas.some((x) => x.id !== a?.id && x.sistema === f.sistema && x.version === f.version.trim());

  const completarDesdeMensaje = () => {
    if (!f.mensaje_original.trim()) return toast.error("Pegá primero el mensaje del desarrollador");
    const r = leerMensajeDesarrollador(f.mensaje_original);
    setF((x) => ({
      ...x,
      version: x.version || r.version || "",
      capas: [...new Set([...x.capas, ...r.capas])],
      cambios: [...x.cambios, ...r.cambios],
      titulo: x.titulo || (r.cambios[0]?.detalle ?? "").slice(0, 90),
    }));
    toast.success(r.cambios.length ? `Se cargaron ${r.cambios.length} cambios: revisalos abajo` : "No se encontraron cambios; cargalos a mano");
  };

  const cambiarCambio = (i: number, campo: keyof Cambio, v: string) =>
    set(
      "cambios",
      f.cambios.map((c, j) => (j === i ? { ...c, [campo]: v } : c)),
    );

  const guardar = async () => {
    if (!f.sistema.trim()) return toast.error("Indicá el sistema");
    if (finalizado && !f.fecha) return toast.error("Indicá la fecha en que se subió");
    if (f.estado === "programada" && !f.programada_para) return toast.error("Indicá para cuándo está programada");
    const resp = perfiles.find((p) => p.id === f.responsable_id);
    const fecha = finalizado ? f.fecha : f.aviso_fecha || f.fecha || hoyISO();
    const cambios = f.cambios
      .filter((c) => c.detalle.trim())
      .map((c) => ({
        modulo: c.modulo.trim() || "General",
        tipo: c.tipo,
        detalle: c.detalle.trim(),
      }));
    const titulo = f.titulo.trim() || cambios[0]?.detalle.slice(0, 90) || `Actualización${f.version.trim() ? ` v${f.version.trim()}` : ""}`;
    const payload = {
      sistema: f.sistema.trim(),
      version: f.version.trim().replace(/^v/i, "") || null,
      titulo,
      fecha,
      hora: finalizado ? f.hora.trim() || null : null,
      estado: f.estado,
      ambiente: f.ambiente,
      capas: f.capas,
      cambios: JSON.stringify(cambios),
      desarrollador: f.desarrollador.trim() || null,
      aviso_fecha: f.aviso_fecha || null,
      mensaje_original: f.mensaje_original.trim() || null,
      requiere_corte: f.requiere_corte,
      corte_minutos: f.requiere_corte && f.corte_minutos ? Math.max(0, Math.round(Number(f.corte_minutos) || 0)) : null,
      respaldo_previo: f.respaldo_previo,
      pruebas: f.pruebas.trim() || null,
      incidencias: f.incidencias.trim() || null,
      como_revertir: f.como_revertir.trim() || null,
      subido_por_nombre: finalizado ? f.subido_por_nombre.trim() || null : null,
      prioridad: f.prioridad,
      responsable_id: f.responsable_id || null,
      responsable_nombre: resp?.full_name ?? (f.responsable_id && f.responsable_id === a?.responsable_id ? a.responsable_nombre : null),
      programada_para: f.programada_para ? new Date(f.programada_para).toISOString() : null,
      // Si se registra algo que ya se subió, la hora de fin queda tomada de la fecha y hora cargadas.
      ...(finalizado && !a?.finalizada_at ? { finalizada_at: new Date(`${fecha}T${f.hora.trim() || "12:00"}`).toISOString() } : {}),
      updated_at: new Date().toISOString(),
    };
    setGuardando(true);
    const r = a
      ? await api.from("sistema_actualizaciones").update(payload).eq("id", a.id)
      : await api.from("sistema_actualizaciones").insert({ ...payload, created_by: profile?.id ?? null });
    setGuardando(false);
    if (r.error) return toast.error(r.error.message);
    await qc.invalidateQueries({ queryKey: ["sistema_actualizaciones"] });
    toast.success(a ? "Registro actualizado" : "Actualización registrada");
    // Una versión nueva pendiente de subir se avisa al resto del área.
    if (!a && (f.estado === "pendiente" || f.estado === "programada")) {
      const id = (r.data as { id?: string } | null)?.id;
      if (id) void api.rpc("avisar_actualizacion_pendiente", { _id: id });
    }
    onGuardada(a?.id ?? (r.data as { id: string }).id, fecha);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !guardando && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{a ? "Editar versión" : "Registrar versión"}</DialogTitle>
          <DialogDescription>
            Pegá el mensaje del desarrollador y tocá «Completar»: se arma la lista de cambios. Después se sigue desde el tablero.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <section className="space-y-1.5 rounded-xl border border-primary/25 bg-primary/5 p-3">
            <Label className="flex items-center gap-1.5 text-xs">
              <Sparkles className="size-3.5 text-primary" /> Mensaje del desarrollador
            </Label>
            <Textarea
              value={f.mensaje_original}
              onChange={(e) => set("mensaje_original", e.target.value)}
              rows={4}
              placeholder={"Hola! Les dejo la versión 2.4.1…\nBackend:\n- Usuarios: bloqueo por intentos fallidos\nFrontend:\n- Nueva pantalla de turnos"}
              className="bg-card text-[13px]"
            />
            <Button type="button" size="sm" variant="secondary" onClick={completarDesdeMensaje}>
              <Wand2 className="size-3.5" /> Completar desde el mensaje
            </Button>
          </section>

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="space-y-1 sm:col-span-5">
              <Label className="text-xs">Sistema *</Label>
              <Input value={f.sistema} onChange={(e) => set("sistema", e.target.value)} list="sistemas-actualizados" placeholder="Ej.: Sistema de gestión" />
              <datalist id="sistemas-actualizados">
                {sistemas.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs">Versión</Label>
              <Input
                value={f.version}
                onChange={(e) => set("version", e.target.value)}
                placeholder={ultima?.version ? `anterior: ${ultima.version}` : "2.4.1"}
                className="num"
              />
            </div>
            <div className="space-y-1 sm:col-span-4">
              <Label className="text-xs">Etapa</Label>
              <Select value={f.estado} onValueChange={(v) => set("estado", v as EstadoActualizacion)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ESTADOS_ACTUALIZACION.filter((e) => a || ["pendiente", "programada", "subido"].includes(e.value)).map((e) => (
                    <SelectItem key={e.value} value={e.value}>
                      {e.label}
                      {!a && e.value === "subido" ? " (ya se subió)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {versionRepetida && (
              <p className="flex items-center gap-1.5 text-xs text-warn sm:col-span-12">
                <AlertTriangle className="size-3.5" /> Ya hay un registro de {f.sistema} v{f.version.trim()}.
              </p>
            )}
            <div className="space-y-1 sm:col-span-12">
              <Label className="text-xs">Título / resumen</Label>
              <Input value={f.titulo} onChange={(e) => set("titulo", e.target.value)} placeholder="Si lo dejás vacío se usa el primer cambio" />
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs">Prioridad</Label>
              <Select value={f.prioridad} onValueChange={(v) => set("prioridad", v as Prioridad)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORIDADES.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-5">
              <Label className="text-xs">Responsable</Label>
              <Select value={f.responsable_id || "ninguno"} onValueChange={(v) => set("responsable_id", v === "ninguno" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguno">Sin responsable (que alguien la tome)</SelectItem>
                  {a?.responsable_id && !perfiles.some((p) => p.id === a.responsable_id) && (
                    <SelectItem value={a.responsable_id}>{a.responsable_nombre ?? "Usuario"}</SelectItem>
                  )}
                  {perfiles.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.full_name}
                      {p.id === profile?.id ? " (yo)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {(f.estado === "programada" || f.programada_para) && (
              <div className="space-y-1 sm:col-span-4">
                <Label className="text-xs">Programada para{f.estado === "programada" ? " *" : ""}</Label>
                <Input
                  type="datetime-local"
                  value={f.programada_para}
                  onChange={(e) => set("programada_para", e.target.value)}
                  className="[color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
            )}
            {finalizado && (
              <>
                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">Fecha en que se subió *</Label>
                  <Input type="date" value={f.fecha} onChange={(e) => set("fecha", e.target.value)} className="[color-scheme:light] dark:[color-scheme:dark]" />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Hora</Label>
                  <Input type="time" value={f.hora} onChange={(e) => set("hora", e.target.value)} className="[color-scheme:light] dark:[color-scheme:dark]" />
                </div>
              </>
            )}
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs">Ambiente</Label>
              <Select value={f.ambiente} onValueChange={(v) => set("ambiente", v as "produccion" | "prueba")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="produccion">Producción</SelectItem>
                  <SelectItem value="prueba">Prueba</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {finalizado && (
              <div className="space-y-1 sm:col-span-4">
                <Label className="text-xs">Subió</Label>
                <Input value={f.subido_por_nombre} onChange={(e) => set("subido_por_nombre", e.target.value)} />
              </div>
            )}
            <div className="space-y-1 sm:col-span-5">
              <Label className="text-xs">Desarrollador que la envió</Label>
              <Input value={f.desarrollador} onChange={(e) => set("desarrollador", e.target.value)} list="desarrolladores-actualizaciones" />
              <datalist id="desarrolladores-actualizaciones">
                {desarrolladores.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs">Fecha del aviso</Label>
              <Input
                type="date"
                value={f.aviso_fecha}
                onChange={(e) => set("aviso_fecha", e.target.value)}
                className="[color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <section className="space-y-1.5">
            <Label className="text-xs">Qué se tocó</Label>
            <div className="flex flex-wrap gap-1.5">
              {CAPAS.map((c) => {
                const on = f.capas.includes(c.value);
                return (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("capas", on ? f.capas.filter((x) => x !== c.value) : [...f.capas, c.value])}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      on ? c.chip : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Cambios ({f.cambios.length})</Label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => set("cambios", [...f.cambios, { modulo: "", tipo: "mejora", detalle: "" }])}
              >
                <Plus className="size-3.5" /> Agregar cambio
              </Button>
            </div>
            <datalist id="modulos-actualizaciones">
              {modulos.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            {f.cambios.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                Sin cambios cargados. Completalos desde el mensaje o agregalos a mano (por ejemplo: Usuarios · Nuevo · bloqueo por intentos).
              </p>
            ) : (
              <ul className="space-y-1.5">
                {f.cambios.map((c, i) => (
                  <li key={i} className="grid grid-cols-[1fr_auto] gap-1.5 rounded-lg border border-border/70 p-1.5 sm:grid-cols-[150px_130px_1fr_auto]">
                    <Input
                      value={c.modulo}
                      onChange={(e) => cambiarCambio(i, "modulo", e.target.value)}
                      list="modulos-actualizaciones"
                      placeholder="Módulo"
                      className="h-8 text-[13px]"
                    />
                    <Select value={c.tipo} onValueChange={(v) => cambiarCambio(i, "tipo", v as TipoCambio)}>
                      <SelectTrigger className="h-8 text-[13px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TIPOS_CAMBIO.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      value={c.detalle}
                      onChange={(e) => cambiarCambio(i, "detalle", e.target.value)}
                      placeholder="Qué cambió"
                      className="col-span-2 h-8 text-[13px] sm:col-span-1"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 sm:row-start-1 sm:col-start-4"
                      aria-label="Quitar cambio"
                      onClick={() =>
                        set(
                          "cambios",
                          f.cambios.filter((_, j) => j !== i),
                        )
                      }
                    >
                      <X className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-lg border border-border/70 p-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={f.respaldo_previo} onCheckedChange={(v) => set("respaldo_previo", v === true)} />{" "}
                {finalizado ? "Se hizo respaldo antes de subir" : "Hacer respaldo antes de subir"}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={f.requiere_corte} onCheckedChange={(v) => set("requiere_corte", v === true)} />{" "}
                {finalizado ? "Hubo corte de servicio" : "Requiere corte de servicio"}
              </label>
              {f.requiere_corte && (
                <div className="flex items-center gap-2 pl-6 text-sm">
                  <Input
                    value={f.corte_minutos}
                    onChange={(e) => set("corte_minutos", e.target.value)}
                    inputMode="numeric"
                    className="num h-8 w-20"
                    placeholder="0"
                  />{" "}
                  minutos
                </div>
              )}
            </div>
            {finalizado && (
              <>
                <div className="space-y-1">
                  <Label className="text-xs">Qué se probó después de subir</Label>
                  <Textarea
                    value={f.pruebas}
                    onChange={(e) => set("pruebas", e.target.value)}
                    rows={3}
                    placeholder="Ingreso, alta de usuario de prueba, impresión…"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Incidencias / observaciones</Label>
                  <Textarea
                    value={f.incidencias}
                    onChange={(e) => set("incidencias", e.target.value)}
                    rows={3}
                    placeholder="Errores encontrados, quejas de usuarios…"
                  />
                </div>
              </>
            )}
            <div className="space-y-1">
              <Label className="text-xs">Cómo volver atrás</Label>
              <Textarea
                value={f.como_revertir}
                onChange={(e) => set("como_revertir", e.target.value)}
                rows={3}
                placeholder="Restaurar la versión anterior desde…"
              />
            </div>
          </section>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="button" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? <Loader2 className="animate-spin" /> : <Plus />} {a ? "Guardar cambios" : "Registrar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
