import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Loader2, PackageMinus, PackagePlus, Printer, Tags } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { api } from "@/lib/api/client";
import { imprimirEtiquetasToner } from "@/lib/etiquetas-toner";
import { cn } from "@/lib/utils";

export type ModeloDeposito = {
  id: string;
  nombre: string;
  stock: number;
  stock_minimo: number;
  prefijo: string;
  correlativo: number;
};

const MOTIVOS = [
  ["otra_sede", "Se llevó a otra sede / sector sin cambio registrado"],
  ["falla", "Vino fallado o se rompió"],
  ["prestamo", "Préstamo"],
  ["ajuste", "Ajuste de inventario (no estaba)"],
  ["otro", "Otro"],
] as const;
export const motivoSalida = (m?: string | null) => MOTIVOS.find(([k]) => k === m)?.[1] ?? m ?? "";

/** Ingresar unidades al depósito (compra, devolución), con la opción de generar sus códigos de etiqueta en el mismo paso. */
export function IngresarStock({
  modelos,
  modeloFijo,
  responsable,
  onDone,
  trigger,
}: {
  modelos: ModeloDeposito[];
  modeloFijo?: ModeloDeposito;
  responsable: string;
  onDone: () => void;
  trigger?: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const [modeloId, setModeloId] = useState(modeloFijo?.id ?? "");
  const [cantidad, setCantidad] = useState("1");
  const [notas, setNotas] = useState("");
  const [conCodigos, setConCodigos] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [generados, setGenerados] = useState<string[]>([]);
  const modelo = modelos.find((m) => m.id === (modeloFijo?.id || modeloId));
  const n = Math.max(0, Math.floor(Number(cantidad) || 0));

  const guardar = async () => {
    if (!modelo) return toast.error("Elegí el modelo");
    if (n < 1) return toast.error("Indicá la cantidad");
    setGuardando(true);
    const { error } = await api
      .from("toner_movimientos")
      .insert({
        modelo_id: modelo.id,
        tipo: "ingreso",
        cantidad: n,
        responsable,
        notas: notas.trim() || null,
        motivo: "ingreso",
      });
    if (error) {
      setGuardando(false);
      return toast.error(error.message);
    }
    let codigos: string[] = [];
    if (conCodigos) {
      const r = await api.rpc("generar_codigos_toner", { _modelo_id: modelo.id, _cantidad: n });
      if (r.error)
        toast.error(
          `Se ingresó el stock, pero no se pudieron generar los códigos: ${r.error.message}`,
        );
      else codigos = (r.data ?? []) as string[];
    }
    setGuardando(false);
    toast.success(`+${n} ${modelo.nombre} al depósito`);
    onDone();
    if (codigos.length) setGenerados(codigos);
    else setAbierto(false);
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(o) => {
        setAbierto(o);
        if (o) {
          setModeloId(modeloFijo?.id ?? "");
          setCantidad("1");
          setNotas("");
          setGenerados([]);
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <PackagePlus className="size-4" /> Ingresar stock
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        {generados.length ? (
          <>
            <DialogHeader>
              <DialogTitle>Códigos generados</DialogTitle>
              <DialogDescription>
                {generados.length} etiquetas para {modelo?.nombre}. Imprimilas y pegá una en cada
                tóner.
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border p-2">
              {generados.map((c) => (
                <span key={c} className="rounded bg-muted px-2 py-0.5 font-mono text-xs">
                  {c}
                </span>
              ))}
            </div>
            <DialogFooter className="gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  void imprimirEtiquetasToner(
                    generados.map((codigo) => ({ codigo, modelo: modelo?.nombre ?? "" })),
                    "rollo",
                  )
                }
              >
                <Printer className="size-4" /> Rollo
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  void imprimirEtiquetasToner(
                    generados.map((codigo) => ({ codigo, modelo: modelo?.nombre ?? "" })),
                    "a4",
                  )
                }
              >
                <Printer className="size-4" /> Hoja A4
              </Button>
              <Button onClick={() => setAbierto(false)}>Listo</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Ingresar stock</DialogTitle>
              <DialogDescription>
                Tóners que entran al depósito físico (compra, devolución). Los pedidos al proveedor
                se reciben desde Pedidos.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3">
              {modeloFijo ? (
                <p className="text-sm font-medium">{modeloFijo.nombre}</p>
              ) : (
                <div className="space-y-1.5">
                  <Label>Modelo</Label>
                  <Select value={modeloId} onValueChange={setModeloId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Elegí el tóner" />
                    </SelectTrigger>
                    <SelectContent>
                      {modelos.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.nombre} (hay {m.stock})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Cantidad</Label>
                  <Input
                    type="number"
                    min={1}
                    max={200}
                    value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)}
                    className="num"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Remito / notas</Label>
                  <Input
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    placeholder="Opcional"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2.5 rounded-lg border border-border/70 p-2.5 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={conCodigos}
                  onCheckedChange={(v) => setConCodigos(v === true)}
                />
                <span>
                  <span className="flex items-center gap-1.5 font-medium">
                    <Tags className="size-3.5" /> Generar {n || ""} código{n === 1 ? "" : "s"} de
                    etiqueta
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {modelo
                      ? `Del ${modelo.prefijo} ${String(modelo.correlativo + 1).padStart(3, "0")} en adelante. `
                      : ""}
                    Sirven para seguir cada tóner hasta la impresora.
                  </span>
                </span>
              </label>
            </div>
            <DialogFooter>
              <Button onClick={() => void guardar()} disabled={guardando}>
                {guardando ? <Loader2 className="animate-spin" /> : <PackagePlus />} Ingresar
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Sacar del depósito sin que sea un cambio en una impresora (otra sede, falla, préstamo, ajuste).
 * Los cambios en impresoras se cargan en «Cambios de tóner» y descuentan solos.
 */
export function SacarDeposito({
  modelos,
  modeloFijo,
  responsable,
  onDone,
  trigger,
}: {
  modelos: ModeloDeposito[];
  modeloFijo?: ModeloDeposito;
  responsable: string;
  onDone: () => void;
  trigger?: ReactNode;
}) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [modeloId, setModeloId] = useState(modeloFijo?.id ?? "");
  const [cantidad, setCantidad] = useState("1");
  const [motivo, setMotivo] = useState<string>("");
  const [detalle, setDetalle] = useState("");
  const [destino, setDestino] = useState("");
  const [codigos, setCodigos] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);
  const mid = modeloFijo?.id || modeloId;
  const modelo = modelos.find((m) => m.id === mid);
  const { data: disponibles = [] } = useQuery({
    queryKey: ["toner_unidades", "en_stock", mid],
    enabled: abierto && !!mid,
    queryFn: async () =>
      ((
        await api
          .from("toner_unidades")
          .select("id, codigo")
          .eq("modelo_id", mid)
          .eq("estado", "en_stock")
          .order("codigo")
      ).data ?? []) as { id: string; codigo: string }[],
  });
  const n = codigos.length || Math.max(0, Math.floor(Number(cantidad) || 0));

  const guardar = async () => {
    if (!modelo) return toast.error("Elegí el modelo");
    if (!motivo) return toast.error("Elegí el motivo");
    setGuardando(true);
    const { error } = await api.rpc("sacar_toner_deposito", {
      _modelo_id: modelo.id,
      _cantidad: n,
      _motivo: motivo,
      _detalle: detalle,
      _destino: destino,
      _codigos: codigos,
      _responsable: responsable,
    });
    setGuardando(false);
    if (error) return toast.error(error.message);
    toast.success(`-${n} ${modelo.nombre} del depósito`);
    void qc.invalidateQueries({ queryKey: ["toner_unidades"] });
    setAbierto(false);
    onDone();
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(o) => {
        setAbierto(o);
        if (o) {
          setModeloId(modeloFijo?.id ?? "");
          setCantidad("1");
          setMotivo("");
          setDetalle("");
          setDestino("");
          setCodigos([]);
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <PackageMinus className="size-4" /> Sacar del depósito
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sacar del depósito</DialogTitle>
          <DialogDescription>
            Para salidas que no son un cambio en una impresora. Los cambios se registran en «Cambios
            de tóner» y descuentan solos.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {modeloFijo ? (
            <p className="text-sm font-medium">
              {modeloFijo.nombre}{" "}
              <span className="text-muted-foreground">· hay {modeloFijo.stock}</span>
            </p>
          ) : (
            <div className="space-y-1.5">
              <Label>Modelo</Label>
              <Select
                value={modeloId}
                onValueChange={(v) => {
                  setModeloId(v);
                  setCodigos([]);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Elegí el tóner" />
                </SelectTrigger>
                <SelectContent>
                  {modelos.map((m) => (
                    <SelectItem key={m.id} value={m.id} disabled={m.stock < 1}>
                      {m.nombre} (hay {m.stock})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Select value={motivo} onValueChange={setMotivo}>
              <SelectTrigger>
                <SelectValue placeholder="¿Por qué sale?" />
              </SelectTrigger>
              <SelectContent>
                {MOTIVOS.map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {disponibles.length > 0 && (
            <div className="space-y-1.5">
              <Label className="flex justify-between">
                <span>Códigos que salen (opcional)</span>
                {codigos.length > 0 && (
                  <span className="text-xs font-normal text-muted-foreground">
                    {codigos.length} elegidos
                  </span>
                )}
              </Label>
              <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto rounded-lg border border-border p-1.5">
                {disponibles.map((u) => {
                  const sel = codigos.includes(u.codigo);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() =>
                        setCodigos((c) =>
                          sel ? c.filter((x) => x !== u.codigo) : [...c, u.codigo],
                        )
                      }
                      className={cn(
                        "rounded px-2 py-0.5 font-mono text-xs transition-colors",
                        sel ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70",
                      )}
                    >
                      {u.codigo}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Cantidad</Label>
              <Input
                type="number"
                min={1}
                value={codigos.length ? String(codigos.length) : cantidad}
                disabled={codigos.length > 0}
                onChange={(e) => setCantidad(e.target.value)}
                className="num"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Destino</Label>
              <Input
                value={destino}
                onChange={(e) => setDestino(e.target.value)}
                placeholder="Opcional"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Detalle</Label>
            <Input
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              placeholder="Opcional"
            />
          </div>
          {modelo && n > modelo.stock && (
            <p className="text-xs text-crit">Solo hay {modelo.stock} en el depósito.</p>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="destructive"
            onClick={() => void guardar()}
            disabled={guardando || !modelo || n < 1 || (modelo && n > modelo.stock)}
          >
            {guardando ? <Loader2 className="animate-spin" /> : <PackageMinus />} Sacar{" "}
            {n > 0 ? n : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
