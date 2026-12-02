import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Inbox,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Printer,
  QrCode,
  Ticket,
  UserRound,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useQrAjustes } from "@/components/activos/useQrAjustes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { imprimirCartelesSolicitud, urlSolicitud, type LugarQr } from "@/lib/solicitudes-qr";
import { cn } from "@/lib/utils";
import { CATEGORIAS, PRIORIDADES } from "./constants";

export type Solicitud = {
  id: string;
  numero: number;
  lugar_id: string | null;
  lugar_nombre: string | null;
  sector: string | null;
  nombre: string;
  interno: string | null;
  descripcion: string;
  urgente: boolean;
  estado: "nueva" | "aceptada" | "rechazada";
  motivo: string | null;
  tarea_id: string | null;
  atendida_por_nombre: string | null;
  atendida_at: string | null;
  created_at: string;
};

type Lugar = LugarQr & { id: string; activo: boolean };
type Perfil = { id: string; full_name: string | null };

const PRIORIDAD_LABEL: Record<string, string> = {
  critica: "Crítica",
  alta: "Alta",
  media: "Media",
  baja: "Baja",
};
const MOTIVOS_RAPIDOS = [
  "Ya está resuelto",
  "No corresponde a Sistemas",
  "Pedido duplicado",
  "Falta información: llamanos",
];

function haceCuanto(f: string) {
  const min = Math.round((Date.now() - new Date(f).getTime()) / 60_000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `hace ${h} h` : `hace ${Math.round(h / 24)} días`;
}

export const consultaSolicitudes = {
  queryKey: ["solicitudes"],
  queryFn: async () => {
    const { data, error } = await api
      .from("solicitudes")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw error;
    return (data ?? []) as Solicitud[];
  },
};

/** Cuántas solicitudes nuevas esperan (para el contador de la solapa). */
export function useSolicitudesNuevas(enabled = true) {
  const { data = [] } = useQuery({ ...consultaSolicitudes, enabled, refetchInterval: 60_000 });
  return data.filter((s) => s.estado === "nueva").length;
}

/** Tickets → Solicitudes: lo que llega por los QR de cada lugar, separado de los tickets internos. */
export function Solicitudes({
  perfiles,
  onAbrirTicket,
}: {
  perfiles: Perfil[];
  onAbrirTicket: (id: string) => void;
}) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<"nueva" | "aceptada" | "rechazada" | "todas">("nueva");
  const [aceptar, setAceptar] = useState<Solicitud | null>(null);
  const [rechazar, setRechazar] = useState<Solicitud | null>(null);
  const [lugaresAbierto, setLugaresAbierto] = useState(false);
  const { data = [], isLoading } = useQuery({ ...consultaSolicitudes, refetchInterval: 30_000 });
  const canEdit = can("tareas", "edit");
  const canCreate = can("tareas", "create");

  const cuenta = useMemo(
    () => ({
      nueva: data.filter((s) => s.estado === "nueva").length,
      aceptada: data.filter((s) => s.estado === "aceptada").length,
      rechazada: data.filter((s) => s.estado === "rechazada").length,
      todas: data.length,
    }),
    [data],
  );
  const lista = data
    .filter((s) => filtro === "todas" || s.estado === filtro)
    // Las urgentes nuevas primero.
    .sort((a, b) => (filtro === "nueva" ? Number(b.urgente) - Number(a.urgente) : 0));

  const refrescar = () => void qc.invalidateQueries({ queryKey: ["solicitudes"] });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-1 shadow-xs">
          {(
            [
              ["nueva", "Nuevas"],
              ["aceptada", "Aceptadas"],
              ["rechazada", "Rechazadas"],
              ["todas", "Todas"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filtro === k}
              onClick={() => setFiltro(k)}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium transition",
                filtro === k
                  ? "bg-primary/12 text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {l}
              <span
                className={cn(
                  "num inline-flex min-w-5 justify-center rounded px-1.5 text-[11px] font-semibold",
                  filtro === k
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {cuenta[k]}
              </span>
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">
          Llegan por los QR de cada lugar. Aceptar crea el ticket; rechazar le avisa el motivo a
          quien pidió.
        </span>
        {canEdit && (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto h-8"
            onClick={() => setLugaresAbierto(true)}
          >
            <QrCode className="size-4" /> Lugares y QR
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="skeleton h-40" />
      ) : lista.length === 0 ? (
        <div className="empty-state panel">
          <Inbox className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 text-sm font-semibold">
            {filtro === "nueva"
              ? "No hay solicitudes esperando"
              : "No hay solicitudes en esta lista"}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {data.length === 0
              ? "Creá los lugares en «Lugares y QR», imprimí los carteles y pegalos: las solicitudes van a aparecer acá."
              : "Cuando alguien pida algo escaneando un QR, va a aparecer acá."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-2.5 lg:grid-cols-2">
          {lista.map((s) => (
            <li
              key={s.id}
              className={cn(
                "panel flex flex-col gap-2 p-3.5",
                s.estado === "nueva" && s.urgente && "border-crit/40",
                s.estado !== "nueva" && "opacity-90",
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="num font-semibold">#{s.numero}</span>
                <span className="flex min-w-0 items-center gap-1 truncate text-sm">
                  <MapPin className="size-3.5 shrink-0 text-muted-foreground" />{" "}
                  {s.lugar_nombre ?? "—"}
                  {s.sector ? <span className="text-muted-foreground"> · {s.sector}</span> : null}
                </span>
                {s.urgente && <Badge variant="crit">Urgente</Badge>}
                {s.estado === "aceptada" && <Badge variant="ok">Aceptada</Badge>}
                {s.estado === "rechazada" && <Badge variant="outline">Rechazada</Badge>}
                <span className="ml-auto text-xs text-muted-foreground">
                  {haceCuanto(s.created_at)}
                </span>
              </div>
              <p className="whitespace-pre-wrap text-sm">{s.descripcion}</p>
              <p className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <UserRound className="size-3.5" /> {s.nombre}
                </span>
                {s.interno && (
                  <span className="flex items-center gap-1">
                    <Phone className="size-3.5" /> {s.interno}
                  </span>
                )}
              </p>
              {s.estado === "aceptada" && s.tarea_id && (
                <button
                  type="button"
                  onClick={() => onAbrirTicket(s.tarea_id!)}
                  className="flex items-center gap-1.5 self-start text-xs font-medium text-primary hover:underline"
                >
                  <Ticket className="size-3.5" /> Ver el ticket
                  {s.atendida_por_nombre ? (
                    <span className="text-muted-foreground"> · aceptó {s.atendida_por_nombre}</span>
                  ) : null}
                </button>
              )}
              {s.estado === "rechazada" && (
                <p className="text-xs text-muted-foreground">
                  Motivo: <span className="text-foreground">{s.motivo}</span>
                  {s.atendida_por_nombre ? ` · ${s.atendida_por_nombre}` : ""}
                </p>
              )}
              {s.estado === "nueva" && (canCreate || canEdit) && (
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  {canCreate && (
                    <Button size="sm" onClick={() => setAceptar(s)}>
                      <CheckCircle2 className="size-4" /> Aceptar y crear ticket
                    </Button>
                  )}
                  {canEdit && (
                    <Button size="sm" variant="outline" onClick={() => setRechazar(s)}>
                      <XCircle className="size-4" /> Rechazar
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <AceptarDialog
        solicitud={aceptar}
        perfiles={perfiles}
        onCerrar={() => setAceptar(null)}
        onListo={(ticketId) => {
          setAceptar(null);
          refrescar();
          void qc.invalidateQueries({ queryKey: ["tareas"] });
          onAbrirTicket(ticketId);
        }}
      />
      <RechazarDialog
        solicitud={rechazar}
        onCerrar={() => setRechazar(null)}
        onListo={() => {
          setRechazar(null);
          refrescar();
        }}
      />
      <LugaresDialog open={lugaresAbierto} onOpenChange={setLugaresAbierto} />
    </div>
  );
}

function AceptarDialog({
  solicitud,
  perfiles,
  onCerrar,
  onListo,
}: {
  solicitud: Solicitud | null;
  perfiles: Perfil[];
  onCerrar: () => void;
  onListo: (ticketId: string) => void;
}) {
  const { user } = useAuth();
  const [titulo, setTitulo] = useState("");
  const [prioridad, setPrioridad] = useState("media");
  const [categoria, setCategoria] = useState("Otro");
  const [asignado, setAsignado] = useState("nadie");
  const [guardando, setGuardando] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  if (solicitud && abierta !== solicitud.id) {
    setAbierta(solicitud.id);
    setTitulo(
      `${solicitud.lugar_nombre ?? solicitud.sector ?? "Solicitud"} · ${solicitud.descripcion.split(/\r?\n/)[0].slice(0, 90)}`,
    );
    setPrioridad(solicitud.urgente ? "alta" : "media");
    setCategoria("Otro");
    setAsignado("nadie");
  }

  const confirmar = async () => {
    if (!solicitud) return;
    setGuardando(true);
    const { data, error } = await api.rpc("solicitud_aceptar", {
      _id: solicitud.id,
      _titulo: titulo,
      _prioridad: prioridad,
      _categoria: categoria,
      _asignado_a: asignado === "nadie" ? null : asignado,
    });
    setGuardando(false);
    if (error) return toast.error(error.message);
    const t = (data as { ticket: { id: string; numero: number } }).ticket;
    toast.success(`Solicitud #${solicitud.numero} aceptada · ticket #${t.numero}`);
    onListo(t.id);
  };

  return (
    <Dialog open={!!solicitud} onOpenChange={(v) => !v && !guardando && onCerrar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Aceptar la solicitud #{solicitud?.numero}</DialogTitle>
          <DialogDescription>
            Se crea un ticket con los datos de {solicitud?.nombre}. Quien la pidió ve el avance con
            su código.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Título del ticket</Label>
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={140} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Prioridad</Label>
              <Select value={prioridad} onValueChange={setPrioridad}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORIDADES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRIORIDAD_LABEL[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Categoría</Label>
              <Select value={categoria} onValueChange={setCategoria}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIAS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Asignar a</Label>
              <Select value={asignado} onValueChange={setAsignado}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nadie">Sin asignar</SelectItem>
                  {user?.id && <SelectItem value={user.id}>Me lo asigno</SelectItem>}
                  {perfiles
                    .filter((p) => p.id !== user?.id)
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {solicitud && (
            <p className="whitespace-pre-wrap rounded-lg bg-muted/40 px-3 py-2 text-[13px] text-muted-foreground">
              {solicitud.descripcion}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button onClick={() => void confirmar()} disabled={guardando || titulo.trim().length < 3}>
            {guardando ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Crear ticket
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RechazarDialog({
  solicitud,
  onCerrar,
  onListo,
}: {
  solicitud: Solicitud | null;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const confirmar = async () => {
    if (!solicitud) return;
    setGuardando(true);
    const { error } = await api.rpc("solicitud_rechazar", { _id: solicitud.id, _motivo: motivo });
    setGuardando(false);
    if (error) return toast.error(error.message);
    toast.success(`Solicitud #${solicitud.numero} rechazada`);
    setMotivo("");
    onListo();
  };
  return (
    <Dialog open={!!solicitud} onOpenChange={(v) => !v && !guardando && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rechazar la solicitud #{solicitud?.numero}</DialogTitle>
          <DialogDescription>
            Quien la pidió va a ver este motivo al consultar su código.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {MOTIVOS_RAPIDOS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMotivo(m)}
              className="rounded-full border border-border px-2.5 py-1 text-xs hover:bg-muted"
            >
              {m}
            </button>
          ))}
        </div>
        <Textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={3}
          placeholder="Motivo"
          maxLength={500}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            onClick={() => void confirmar()}
            disabled={guardando || motivo.trim().length < 3}
          >
            {guardando ? <Loader2 className="animate-spin" /> : <XCircle />} Rechazar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lugares con su QR: alta, activar o desactivar e imprimir carteles. */
function LugaresDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { ajustes } = useQrAjustes(open);
  const [nuevo, setNuevo] = useState({ nombre: "", sector: "", planta: "" });
  const [guardando, setGuardando] = useState(false);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const { data: lugares = [], isLoading } = useQuery({
    queryKey: ["solicitud_lugares"],
    enabled: open,
    queryFn: async () =>
      ((await api.from("solicitud_lugares").select("*").order("sector").order("nombre")).data ??
        []) as Lugar[],
  });
  const sectores = [...new Set(lugares.map((l) => l.sector))];
  const refrescar = () => void qc.invalidateQueries({ queryKey: ["solicitud_lugares"] });

  const agregar = async () => {
    if (nuevo.nombre.trim().length < 2 || nuevo.sector.trim().length < 2)
      return toast.error("Completá el lugar y el sector");
    setGuardando(true);
    const { error } = await api.from("solicitud_lugares").insert({
      nombre: nuevo.nombre.trim(),
      sector: nuevo.sector.trim(),
      planta: nuevo.planta.trim() || null,
      created_by: user?.id ?? null,
    });
    setGuardando(false);
    if (error) return toast.error(error.message);
    toast.success("Lugar agregado");
    setNuevo({ nombre: "", sector: nuevo.sector, planta: nuevo.planta });
    refrescar();
  };
  const alternar = async (l: Lugar) => {
    const { error } = await api
      .from("solicitud_lugares")
      .update({ activo: !l.activo })
      .eq("id", l.id);
    if (error) return toast.error(error.message);
    refrescar();
  };
  const imprimir = (lista: Lugar[], formato: "a4" | "chico") => {
    if (!lista.length) return toast.error("Elegí al menos un lugar activo");
    void imprimirCartelesSolicitud(lista, ajustes.urlBase, formato);
  };
  const activos = lugares.filter((l) => l.activo);
  const aImprimir = elegidos.size ? activos.filter((l) => elegidos.has(l.id)) : activos;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Lugares y QR de solicitudes</DialogTitle>
          <DialogDescription>
            Cada lugar tiene su QR. Imprimí el cartel y pegalo: quien lo escanea con el celular hace
            su pedido sin usuario. Funciona dentro de la red del lugar.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1.4fr_1fr_0.8fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label className="text-xs">Lugar</Label>
            <Input
              value={nuevo.nombre}
              onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
              placeholder="Consultorio 3"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Sector</Label>
            <Input
              value={nuevo.sector}
              onChange={(e) => setNuevo({ ...nuevo, sector: e.target.value })}
              placeholder="Consultorios"
              list="sectores-lugares"
            />
            <datalist id="sectores-lugares">
              {sectores.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Planta</Label>
            <Input
              value={nuevo.planta}
              onChange={(e) => setNuevo({ ...nuevo, planta: e.target.value })}
              placeholder="Opcional"
            />
          </div>
          <Button onClick={() => void agregar()} disabled={guardando}>
            {guardando ? <Loader2 className="animate-spin" /> : <Plus />} Agregar
          </Button>
        </div>
        <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-border">
          {isLoading ? (
            <div className="skeleton m-3 h-20" />
          ) : lugares.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              Todavía no hay lugares. Agregá el primero arriba.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {lugares.map((l) => (
                <li
                  key={l.id}
                  className={cn(
                    "flex flex-wrap items-center gap-2 px-3 py-2 text-sm",
                    !l.activo && "opacity-55",
                  )}
                >
                  <Checkbox
                    checked={elegidos.has(l.id)}
                    disabled={!l.activo}
                    onCheckedChange={(v) => {
                      const s = new Set(elegidos);
                      if (v === true) s.add(l.id);
                      else s.delete(l.id);
                      setElegidos(s);
                    }}
                    aria-label={`Elegir ${l.nombre} para imprimir`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{l.nombre}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {l.sector}
                      {l.planta ? ` · ${l.planta}` : ""}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7"
                    title="Copiar el link"
                    onClick={() => {
                      void navigator.clipboard.writeText(urlSolicitud(l.codigo, ajustes.urlBase));
                      toast.success("Link copiado");
                    }}
                  >
                    <Copy className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7"
                    disabled={!l.activo}
                    onClick={() => imprimir([l], "a4")}
                  >
                    <Printer className="size-3.5" /> Cartel
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => void alternar(l)}
                  >
                    {l.activo ? "Desactivar" : "Activar"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <p className="self-center text-xs text-muted-foreground">
            {elegidos.size
              ? `${aImprimir.length} elegidos`
              : `Todos los activos (${activos.length})`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => imprimir(aImprimir, "chico")}>
              <Printer /> 4 por hoja
            </Button>
            <Button onClick={() => imprimir(aImprimir, "a4")}>
              <Printer /> Un cartel por hoja
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
