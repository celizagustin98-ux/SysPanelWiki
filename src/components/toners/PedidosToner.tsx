import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  Loader2,
  MessageSquarePlus,
  PackageCheck,
  PackagePlus,
  RotateCcw,
  Search,
  Send,
  ThumbsUp,
  Trash2,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Adjuntos } from "@/components/Adjuntos";
import { confirmar } from "@/components/Confirmar";
import { StatTile } from "@/components/StatTile";
import { exportarCsv } from "@/components/tabla/Tabla";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api/client";
import { clicDeFila, pasoAnimado } from "@/lib/fila-clic";
import { cn } from "@/lib/utils";
import { colapsar } from "@/lib/movimiento";

export type PedidoToner = {
  id: string;
  numero: number;
  estado: string;
  proveedor: string | null;
  notas: string | null;
  created_by_nombre: string | null;
  enviado_at: string | null;
  recibido_at: string | null;
  created_at: string;
  fecha_estimada?: string | null;
  nro_orden?: string | null;
  confirmado_at?: string | null;
  cancelado_at?: string | null;
  motivo_cancelacion?: string | null;
};

export type ItemPedidoToner = {
  id: string;
  pedido_id: string;
  modelo_id: string;
  cantidad: number;
  stock_al_pedir: number | null;
  cantidad_recibida: number;
  toner_modelos: { nombre: string } | null;
};

type Evento = {
  id: string;
  tipo: string;
  texto: string;
  autor_nombre: string | null;
  created_at: string;
};

export const ESTADOS_PEDIDO_TONER: Record<string, { label: string; chip: string; barra: string }> =
  {
    borrador: { label: "Borrador", chip: "bg-muted text-muted-foreground", barra: "bg-slate-400" },
    enviado: {
      label: "Enviado",
      chip: "bg-sky-500/12 text-sky-800 dark:text-sky-300",
      barra: "bg-sky-500",
    },
    confirmado: {
      label: "Confirmado",
      chip: "bg-violet-500/12 text-violet-800 dark:text-violet-300",
      barra: "bg-violet-500",
    },
    parcial: {
      label: "Recibido parcial",
      chip: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
      barra: "bg-amber-500",
    },
    recibido: {
      label: "Recibido",
      chip: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
      barra: "bg-emerald-500",
    },
    cancelado: {
      label: "Cancelado",
      chip: "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 line-through",
      barra: "bg-zinc-400",
    },
  };
const estadoDe = (e: string) => ESTADOS_PEDIDO_TONER[e] ?? ESTADOS_PEDIDO_TONER.borrador;
const PASOS = ["borrador", "enviado", "confirmado", "recibido"] as const;
const ABIERTOS = ["borrador", "enviado", "confirmado", "parcial"];

const hoy = () => new Date().toLocaleDateString("sv-SE");
const fechaCorta = (f?: string | null) =>
  f
    ? new Date(f.length === 10 ? `${f}T00:00:00` : f).toLocaleDateString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
      })
    : "—";
const dias = (desde: string, hasta: string) =>
  Math.max(0, Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 86_400_000));

/** Pedido abierto con la fecha estimada vencida. */
export const demorado = (p: PedidoToner) =>
  ABIERTOS.includes(p.estado) &&
  p.estado !== "borrador" &&
  !!p.fecha_estimada &&
  p.fecha_estimada.slice(0, 10) < hoy();

const ICONO_EVENTO: Record<string, typeof Send> = {
  creado: ClipboardList,
  enviado: Send,
  confirmado: ThumbsUp,
  fecha: CalendarClock,
  parcial: PackagePlus,
  recibido: PackageCheck,
  cancelado: XCircle,
  reabierto: RotateCcw,
  nota: MessageSquarePlus,
};

async function accion(args: Record<string, unknown>) {
  const { data, error } = await api.rpc("pedido_toner", args);
  if (error) {
    toast.error(error.message);
    return false;
  }
  toast.success((data as { mensaje?: string })?.mensaje ?? "Listo");
  return true;
}

/** Pedidos al proveedor: indicadores, histórico con filtros y el detalle de cada pedido con su seguimiento. */
export function PedidosToner({
  pedidos,
  items,
  canWrite,
  responsable,
  onRefresh,
  onPdf,
  onCsv,
  acciones,
}: {
  pedidos: PedidoToner[];
  items: ItemPedidoToner[];
  canWrite: boolean;
  responsable: string;
  onRefresh: () => void;
  onPdf: (p: PedidoToner, items: ItemPedidoToner[]) => void;
  onCsv: (p: PedidoToner, items: ItemPedidoToner[]) => void;
  acciones?: ReactNode;
}) {
  const [filtro, setFiltro] = useState<"curso" | "recibidos" | "cancelados" | "todos">("curso");
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const itemsDe = (id: string) => items.filter((i) => i.pedido_id === id);

  const resumen = useMemo(() => {
    const enCurso = pedidos.filter((p) => ABIERTOS.includes(p.estado));
    const porLlegar = enCurso.reduce(
      (s, p) =>
        s + itemsDe(p.id).reduce((t, i) => t + Math.max(0, i.cantidad - i.cantidad_recibida), 0),
      0,
    );
    const recibidos90 = pedidos.filter(
      (p) =>
        p.estado === "recibido" &&
        p.enviado_at &&
        p.recibido_at &&
        new Date(p.recibido_at).getTime() > Date.now() - 90 * 86_400_000,
    );
    const demora = recibidos90.length
      ? Math.round(
          recibidos90.reduce((s, p) => s + dias(p.enviado_at!, p.recibido_at!), 0) /
            recibidos90.length,
        )
      : null;
    return {
      enCurso: enCurso.length,
      porLlegar,
      demorados: pedidos.filter(demorado).length,
      demora,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidos, items]);

  const texto = q.trim().toLowerCase();
  const visibles = pedidos.filter((p) => {
    const okFiltro =
      filtro === "todos" ||
      (filtro === "curso" && ABIERTOS.includes(p.estado)) ||
      (filtro === "recibidos" && p.estado === "recibido") ||
      (filtro === "cancelados" && p.estado === "cancelado");
    if (!okFiltro) return false;
    if (!texto) return true;
    return [
      `ped-${p.numero}`,
      p.proveedor,
      p.nro_orden,
      p.created_by_nombre,
      ...itemsDe(p.id).map((i) => i.toner_modelos?.nombre),
    ].some((v) =>
      String(v ?? "")
        .toLowerCase()
        .includes(texto),
    );
  });

  const exportarHistorico = () =>
    exportarCsv(
      "pedidos-toner",
      [
        { titulo: "Pedido", valor: (p: PedidoToner) => `PED-${p.numero}` },
        { titulo: "Estado", valor: (p) => estadoDe(p.estado).label },
        { titulo: "Proveedor", valor: (p) => p.proveedor ?? "" },
        { titulo: "Orden proveedor", valor: (p) => p.nro_orden ?? "" },
        { titulo: "Creado", valor: (p) => fechaCorta(p.created_at) },
        { titulo: "Enviado", valor: (p) => fechaCorta(p.enviado_at) },
        { titulo: "Entrega estimada", valor: (p) => fechaCorta(p.fecha_estimada) },
        { titulo: "Recibido", valor: (p) => fechaCorta(p.recibido_at) },
        {
          titulo: "Días de entrega",
          valor: (p) => (p.enviado_at && p.recibido_at ? dias(p.enviado_at, p.recibido_at) : ""),
        },
        { titulo: "Pedido (u.)", valor: (p) => itemsDe(p.id).reduce((s, i) => s + i.cantidad, 0) },
        {
          titulo: "Recibido (u.)",
          valor: (p) => itemsDe(p.id).reduce((s, i) => s + i.cantidad_recibida, 0),
        },
        {
          titulo: "Detalle",
          valor: (p) =>
            itemsDe(p.id)
              .map(
                (i) =>
                  `${i.toner_modelos?.nombre ?? i.modelo_id} ${i.cantidad_recibida}/${i.cantidad}`,
              )
              .join(" | "),
        },
        { titulo: "Pidió", valor: (p) => p.created_by_nombre ?? "" },
      ],
      visibles,
    );

  const detalle = pedidos.find((p) => p.id === abierto) ?? null;
  const cuenta = (f: typeof filtro) =>
    f === "todos"
      ? pedidos.length
      : f === "curso"
        ? pedidos.filter((p) => ABIERTOS.includes(p.estado)).length
        : pedidos.filter((p) => p.estado === (f === "recibidos" ? "recibido" : "cancelado")).length;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatTile
          label="Pedidos en curso"
          value={resumen.enCurso}
          hint="enviados, confirmados o parciales"
        />
        <StatTile
          label="Unidades por llegar"
          value={resumen.porLlegar}
          hint="de los pedidos en curso"
          tone={resumen.porLlegar ? "info" : "neutral"}
        />
        <StatTile
          label="Demorados"
          value={resumen.demorados}
          hint="pasó la entrega estimada"
          tone={resumen.demorados ? "crit" : "ok"}
        />
        <StatTile
          label="Entrega promedio"
          value={resumen.demora == null ? "—" : `${resumen.demora} d`}
          hint="de envío a recepción, 90 días"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-border bg-card p-0.5 text-xs shadow-xs">
          {(
            [
              ["curso", "En curso"],
              ["recibidos", "Recibidos"],
              ["cancelados", "Cancelados"],
              ["todos", "Todos"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFiltro(k)}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium",
                filtro === k
                  ? "bg-primary/12 text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {l} <span className="num">{cuenta(k)}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar pedido, proveedor, modelo…"
            className="h-8 pl-8"
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-8"
          onClick={exportarHistorico}
          disabled={!visibles.length}
        >
          <Download className="size-3.5" /> Excel
        </Button>
        {acciones}
      </div>

      {visibles.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/70 py-12 text-center">
          <ClipboardList className="mx-auto mb-2 size-8 text-muted-foreground" />
          <p className="text-sm font-medium">
            {pedidos.length ? "No hay pedidos con ese filtro" : "Todavía no hay pedidos"}
          </p>
        </div>
      ) : (
        <div className="panel stagger divide-y divide-border/60 overflow-hidden">
          {visibles.map((p) => {
            const its = itemsDe(p.id);
            const pedido = its.reduce((s, i) => s + i.cantidad, 0);
            const recibido = its.reduce((s, i) => s + i.cantidad_recibida, 0);
            const est = estadoDe(p.estado);
            const tarde = demorado(p);
            return (
              <div
                key={p.id}
                data-fila={p.id}
                onClick={(e) => clicDeFila(e, () => setAbierto(p.id))}
                className="fila-clic relative grid gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_200px_auto] md:items-center"
              >
                <span
                  aria-hidden
                  className={cn("absolute inset-y-2 left-0 w-1 rounded-r-full", est.barra)}
                />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="num text-sm font-semibold text-primary">PED-{p.numero}</span>
                    <span
                      className={cn("rounded-full px-2 py-0.5 text-2xs font-semibold", est.chip)}
                    >
                      {est.label}
                    </span>
                    {tarde && <Badge variant="crit">Demorado</Badge>}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {p.proveedor || "Sin proveedor"} ·{" "}
                    {its
                      .map((i) => i.toner_modelos?.nombre)
                      .filter(Boolean)
                      .join(", ") || "sin modelos"}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <span
                      className={cn(
                        "crece-x block h-full rounded-full",
                        recibido >= pedido && pedido ? "bg-emerald-500" : "bg-primary",
                      )}
                      style={{ width: `${pedido ? (recibido / pedido) * 100 : 0}%` }}
                    />
                  </div>
                  <p className="text-2xs text-muted-foreground">
                    <span className="num font-semibold text-foreground">{recibido}</span> de{" "}
                    {pedido} u. recibidas
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p>{fechaCorta(p.created_at)}</p>
                  {p.fecha_estimada && ABIERTOS.includes(p.estado) && (
                    <p className={cn(tarde && "font-semibold text-crit")}>
                      Entrega {fechaCorta(p.fecha_estimada)}
                    </p>
                  )}
                  {p.estado === "recibido" && p.enviado_at && p.recibido_at && (
                    <p>Llegó en {dias(p.enviado_at, p.recibido_at)} d</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {detalle && (
        <DetallePedidoToner
          pedido={detalle}
          items={itemsDe(detalle.id)}
          canWrite={canWrite}
          responsable={responsable}
          onClose={() => setAbierto(null)}
          onRefresh={onRefresh}
          onPdf={onPdf}
          onCsv={onCsv}
        />
      )}
    </div>
  );
}

function DetallePedidoToner({
  pedido: p,
  items,
  canWrite,
  responsable,
  onClose,
  onRefresh,
  onPdf,
  onCsv,
}: {
  pedido: PedidoToner;
  items: ItemPedidoToner[];
  canWrite: boolean;
  responsable: string;
  onClose: () => void;
  onRefresh: () => void;
  onPdf: (p: PedidoToner, items: ItemPedidoToner[]) => void;
  onCsv: (p: PedidoToner, items: ItemPedidoToner[]) => void;
}) {
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  const [modo, setModo] = useState<
    null | "enviar" | "confirmar" | "recibir" | "cancelar" | "fecha"
  >(null);
  const [fechaEst, setFechaEst] = useState(p.fecha_estimada?.slice(0, 10) ?? "");
  const [orden, setOrden] = useState(p.nro_orden ?? "");
  const [motivo, setMotivo] = useState("");
  const [remito, setRemito] = useState("");
  const [cantidades, setCantidades] = useState<Record<string, string>>({});
  const [nota, setNota] = useState("");
  const est = estadoDe(p.estado);
  const abierto = ABIERTOS.includes(p.estado);
  const pedido = items.reduce((s, i) => s + i.cantidad, 0);
  const recibido = items.reduce((s, i) => s + i.cantidad_recibida, 0);
  const idx = p.estado === "parcial" ? 2.5 : PASOS.indexOf(p.estado as (typeof PASOS)[number]);

  const { data: eventos = [] } = useQuery({
    queryKey: ["toner_pedido_eventos", p.id],
    queryFn: async () =>
      ((
        await api
          .from("toner_pedido_eventos")
          .select("*")
          .eq("pedido_id", p.id)
          .order("created_at", { ascending: false })
      ).data ?? []) as Evento[],
  });

  const ejecutar = async (args: Record<string, unknown>) => {
    setOcupado(true);
    const ok = await accion({ _id: p.id, ...args });
    setOcupado(false);
    if (ok) {
      setModo(null);
      setNota("");
      void qc.invalidateQueries({ queryKey: ["toner_pedido_eventos", p.id] });
      onRefresh();
    }
    return ok;
  };

  const abrirRecepcion = () => {
    setCantidades(
      Object.fromEntries(
        items.map((i) => [i.id, String(Math.max(0, i.cantidad - i.cantidad_recibida))]),
      ),
    );
    setRemito("");
    setModo("recibir");
  };

  const eliminar = async () => {
    if (
      !(await confirmar(`¿Eliminar PED-${p.numero}?`, {
        detalle: "Solo se pueden eliminar borradores. No se puede deshacer.",
        peligro: true,
      }))
    )
      return;
    await api.from("toner_pedido_items").delete().eq("pedido_id", p.id);
    const { error } = await api.from("toner_pedidos").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    toast.success("Pedido eliminado");
    onClose();
    await colapsar(p.id);
    onRefresh();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">
            <span className="num">PED-{p.numero}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", est.chip)}>
              {est.label}
            </span>
            {demorado(p) && <Badge variant="crit">Demorado</Badge>}
          </DialogTitle>
          <DialogDescription>
            {p.proveedor || "Sin proveedor"}
            {p.nro_orden ? ` · orden ${p.nro_orden}` : ""} · creado {fechaCorta(p.created_at)}
            {p.created_by_nombre ? ` por ${p.created_by_nombre}` : ""}
          </DialogDescription>
        </DialogHeader>

        {p.estado === "cancelado" ? (
          <p className="rounded-lg border border-zinc-500/30 bg-zinc-500/8 px-3 py-2 text-sm text-muted-foreground">
            Pedido cancelado {fechaCorta(p.cancelado_at)}
            {p.motivo_cancelacion ? `: ${p.motivo_cancelacion}` : ""}.
          </p>
        ) : (
          <ol className="grid grid-cols-4 gap-1.5" aria-label="Avance del pedido">
            {PASOS.map((k, i) => {
              const e = estadoDe(k);
              const actual = i === Math.ceil(idx) && !(p.estado === "recibido" && i < 3);
              const pasado = i < idx;
              const fecha =
                k === "borrador"
                  ? p.created_at
                  : k === "enviado"
                    ? p.enviado_at
                    : k === "confirmado"
                      ? p.confirmado_at
                      : p.recibido_at;
              return (
                <li key={k} className="min-w-0">
                  <div
                    style={pasoAnimado(i)}
                    className={cn(
                      "h-2 rounded-full",
                      pasado || actual ? e.barra : "bg-muted",
                      actual ? "paso-actual" : pasado && "crece-x opacity-60",
                    )}
                  />
                  <p
                    className={cn(
                      "mt-1 flex items-center gap-1 truncate text-2xs",
                      actual ? "font-semibold text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {pasado && <CheckCircle2 className="size-3 shrink-0" />}
                    {k === "recibido" && p.estado === "parcial" ? "Recibiendo" : e.label}
                  </p>
                  {fecha && (pasado || actual) && (
                    <p className="text-2xs text-muted-foreground">{fechaCorta(fecha)}</p>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-sm">
          <span className="flex items-center gap-1.5">
            <Truck className="size-4 text-muted-foreground" />
            Entrega estimada:{" "}
            <b className={cn(demorado(p) && "text-crit")}>
              {p.fecha_estimada ? fechaCorta(p.fecha_estimada) : "sin fecha"}
            </b>
          </span>
          {canWrite && abierto && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => setModo("fecha")}
            >
              cambiar
            </button>
          )}
          {p.enviado_at && p.recibido_at && (
            <span className="text-muted-foreground">
              · llegó en {dias(p.enviado_at, p.recibido_at)} días
            </span>
          )}
          <span className="ml-auto text-muted-foreground">
            <b className="num text-foreground">{recibido}</b> / {pedido} u. recibidas
          </span>
        </div>

        {/* Acciones según el estado */}
        {canWrite && (
          <div className="flex flex-wrap gap-1.5">
            {p.estado === "borrador" && (
              <Button size="sm" onClick={() => setModo("enviar")}>
                <Send className="size-3.5" /> Marcar enviado
              </Button>
            )}
            {(p.estado === "enviado" || p.estado === "borrador") && (
              <Button
                size="sm"
                variant={p.estado === "enviado" ? "default" : "outline"}
                onClick={() => setModo("confirmar")}
              >
                <ThumbsUp className="size-3.5" /> Confirmado por el proveedor
              </Button>
            )}
            {abierto && (
              <Button
                size="sm"
                variant={
                  p.estado === "confirmado" || p.estado === "parcial" ? "default" : "outline"
                }
                onClick={abrirRecepcion}
              >
                <PackagePlus className="size-3.5" />{" "}
                {p.estado === "parcial" ? "Recibir lo que falta" : "Registrar recepción"}
              </Button>
            )}
            {abierto && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={() => setModo("cancelar")}
              >
                <XCircle className="size-3.5" /> Cancelar pedido
              </Button>
            )}
            {p.estado === "cancelado" && (
              <Button
                size="sm"
                variant="outline"
                disabled={ocupado}
                onClick={() => void ejecutar({ _accion: "reabrir" })}
              >
                <RotateCcw className="size-3.5" /> Reabrir
              </Button>
            )}
            <span className="ml-auto flex gap-1.5">
              <Button size="sm" variant="outline" onClick={() => onPdf(p, items)}>
                <FileText className="size-3.5" /> PDF
              </Button>
              <Button size="sm" variant="outline" onClick={() => onCsv(p, items)}>
                <Download className="size-3.5" /> CSV
              </Button>
              {p.estado === "borrador" && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8 text-destructive"
                  aria-label="Eliminar"
                  onClick={() => void eliminar()}
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
            </span>
          </div>
        )}

        {/* Formularios de cada acción */}
        {modo && (
          <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3 animate-in fade-in slide-in-from-top-1">
            {(modo === "enviar" || modo === "confirmar" || modo === "fecha") && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Entrega estimada</Label>
                  <Input
                    type="date"
                    value={fechaEst}
                    onChange={(e) => setFechaEst(e.target.value)}
                    className="[color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
                {modo === "confirmar" && (
                  <div className="space-y-1">
                    <Label className="text-xs">Nº de orden / presupuesto del proveedor</Label>
                    <Input
                      value={orden}
                      onChange={(e) => setOrden(e.target.value)}
                      placeholder="Opcional"
                    />
                  </div>
                )}
              </div>
            )}
            {modo === "cancelar" && (
              <div className="space-y-1">
                <Label className="text-xs">Motivo</Label>
                <Input
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Sin stock en el proveedor, se pidió a otro…"
                  autoFocus
                />
              </div>
            )}
            {modo === "recibir" && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Cargá lo que llegó. Si falta algo, el pedido queda como «Recibido parcial» y
                  después recibís el resto.
                </p>
                {items.map((i) => {
                  const falta = Math.max(0, i.cantidad - i.cantidad_recibida);
                  return (
                    <div key={i.id} className="grid grid-cols-[1fr_90px] items-center gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {i.toner_modelos?.nombre ?? i.modelo_id}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Pedido {i.cantidad} · recibido {i.cantidad_recibida} · falta {falta}
                        </p>
                      </div>
                      <Input
                        type="number"
                        min={0}
                        max={falta}
                        disabled={!falta}
                        className="num h-9 text-right"
                        value={cantidades[i.id] ?? ""}
                        onChange={(e) => setCantidades((c) => ({ ...c, [i.id]: e.target.value }))}
                      />
                    </div>
                  );
                })}
                <div className="space-y-1">
                  <Label className="text-xs">Nº de remito</Label>
                  <Input
                    value={remito}
                    onChange={(e) => setRemito(e.target.value)}
                    placeholder="Opcional"
                  />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setModo(null)} disabled={ocupado}>
                Volver
              </Button>
              <Button
                size="sm"
                disabled={ocupado}
                variant={modo === "cancelar" ? "destructive" : "default"}
                onClick={() =>
                  void ejecutar(
                    modo === "enviar"
                      ? { _accion: "enviar", _fecha_estimada: fechaEst }
                      : modo === "confirmar"
                        ? { _accion: "confirmar", _fecha_estimada: fechaEst, _nro_orden: orden }
                        : modo === "fecha"
                          ? { _accion: "fecha", _fecha_estimada: fechaEst }
                          : modo === "cancelar"
                            ? { _accion: "cancelar", _motivo: motivo }
                            : {
                                _accion: "recibir",
                                _remito: remito,
                                _responsable: responsable,
                                _items: items.map((i) => ({
                                  id: i.id,
                                  cantidad: Number(cantidades[i.id] || 0),
                                })),
                              },
                  )
                }
              >
                {ocupado && <Loader2 className="animate-spin" />}
                {modo === "enviar"
                  ? "Marcar enviado"
                  : modo === "confirmar"
                    ? "Confirmar"
                    : modo === "fecha"
                      ? "Guardar fecha"
                      : modo === "cancelar"
                        ? "Cancelar pedido"
                        : "Ingresar al depósito"}
              </Button>
            </div>
          </div>
        )}

        <section className="space-y-2">
          <p className="eyebrow">Modelos</p>
          <div className="overflow-hidden rounded-lg border border-border/70">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Modelo</th>
                  <th className="px-3 py-2 text-right">Stock al pedir</th>
                  <th className="px-3 py-2 text-right">Pedido</th>
                  <th className="w-40 px-3 py-2 text-left">Recibido</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-t border-border/50">
                    <td className="px-3 py-2 font-medium">
                      {i.toner_modelos?.nombre ?? i.modelo_id}
                    </td>
                    <td className="num px-3 py-2 text-right text-muted-foreground">
                      {i.stock_al_pedir ?? "—"}
                    </td>
                    <td className="num px-3 py-2 text-right">{i.cantidad}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn(
                              "crece-x block h-full rounded-full",
                              i.cantidad_recibida >= i.cantidad ? "bg-emerald-500" : "bg-primary",
                            )}
                            style={{
                              width: `${(i.cantidad_recibida / Math.max(1, i.cantidad)) * 100}%`,
                            }}
                          />
                        </div>
                        <span className="num text-xs">
                          {i.cantidad_recibida}/{i.cantidad}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="space-y-2">
            <p className="eyebrow">Historial</p>
            {canWrite && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (nota.trim()) void ejecutar({ _accion: "nota", _texto: nota });
                }}
              >
                <Input
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Agregar una nota (llamé al proveedor, cambió la fecha…)"
                  className="h-8"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={ocupado || !nota.trim()}
                >
                  <MessageSquarePlus className="size-3.5" />
                </Button>
              </form>
            )}
            <ol className="linea-tiempo relative space-y-3 border-l border-border pl-5">
              {eventos.map((e) => {
                const Icono = ICONO_EVENTO[e.tipo] ?? ClipboardList;
                return (
                  <li key={e.id} className="relative">
                    <span
                      className={cn(
                        "absolute -left-[31px] grid size-5 place-items-center rounded-full bg-card ring-2 ring-border",
                        e.tipo === "recibido" && "text-emerald-800 dark:text-emerald-300 ring-emerald-500/40",
                        e.tipo === "cancelado" && "text-crit",
                      )}
                    >
                      <Icono className="size-3" />
                    </span>
                    <p className="text-2sm leading-snug">{e.texto}</p>
                    <p className="text-2xs text-muted-foreground">
                      {new Date(e.created_at).toLocaleString("es-AR", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                        hourCycle: "h23",
                      })}
                      {e.autor_nombre ? ` · ${e.autor_nombre}` : ""}
                    </p>
                  </li>
                );
              })}
              {eventos.length === 0 && (
                <li className="text-xs text-muted-foreground">Sin movimientos registrados.</li>
              )}
            </ol>
          </div>
          <div className="space-y-1.5">
            <p className="eyebrow">Remitos y facturas</p>
            <Adjuntos entidad="toner_pedido" entidadId={p.id} canEdit={canWrite} compacto />
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
