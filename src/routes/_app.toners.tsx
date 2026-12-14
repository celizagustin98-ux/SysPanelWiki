import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, queryOptions } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Boxes,
  Copy,
  Download,
  Edit3,
  FileText,
  Loader2,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  PackageX,
  Plus,
  Printer,
  Save,
  Search,
  ShoppingCart,
  Trash2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AvisoPedidoSugerido,
  ConsumoToners,
  type PresetPedido,
} from "@/components/toners/ConsumoToners";
import {
  PedidosToner,
  type ItemPedidoToner,
  type PedidoToner,
} from "@/components/toners/PedidosToner";
import { CambiosToner } from "@/components/toners/CambiosToner";
import { CodigosToner } from "@/components/toners/CodigosToner";
import { IngresarStock, SacarDeposito } from "@/components/toners/DepositoAcciones";

import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { abrirPdfPedido } from "@/lib/toner-pedido-pdf";
import { cn } from "@/lib/utils";
import { imprimirEtiquetasToner } from "@/lib/etiquetas-toner";
import { StatTile } from "@/components/StatTile";

export const Route = createFileRoute("/_app/toners")({
  // Precarga los datos al pasar el mouse por el menú (preload "intent"): la pantalla abre ya cargada.
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(consultaModelosToner);
  },
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { tab?: string } =>
    typeof s.tab === "string" ? { tab: s.tab } : {},
  head: () => ({
    meta: [
      { title: "Tóners · Nodara" },
      {
        name: "description",
        content: "Inventario en tiempo real: ingreso, uso y pedidos al proveedor.",
      },
    ],
  }),
  component: TonersPage,
});

type Modelo = {
  id: string;
  nombre: string;
  marca: string | null;
  prefijo: string;
  correlativo: number;
  stock: number;
  stock_minimo: number;
};

type Movimiento = {
  id: string;
  modelo_id: string;
  tipo: string;
  cantidad: number;
  sector: string | null;
  responsable: string | null;
  toner_entra: string | null;
  toner_sale: string | null;
  notas: string | null;
  created_at: string;
  toner_modelos: { nombre: string } | null;
};

type Pedido = PedidoToner;
type PedidoItem = ItemPedidoToner;

/** Consultas principales del módulo (las comparten la pantalla y la precarga del menú). */
const consultaModelosToner = queryOptions({
  queryKey: ["toner_modelos"],
  queryFn: async () => {
    const { data, error } = await api.from("toner_modelos").select("*").order("nombre");
    if (error) throw error;
    return data as Modelo[];
  },
});

function TonersPage() {
  const { profile, user, puedeEscribir, can } = useAuth();
  const canWrite = puedeEscribir("toners");
  const qc = useQueryClient();
  const { tab: tabUrl } = Route.useSearch();
  const [tab, setTab] = useState(tabUrl === "movimientos" ? "cambios" : (tabUrl ?? "deposito"));
  const [stockQuery, setStockQuery] = useState("");
  const [stockEstado, setStockEstado] = useState<"todos" | "ok" | "critico">("todos");
  const [genOpen, setGenOpen] = useState(false);
  const [modeloSel, setModeloSel] = useState("");
  const [generados, setGenerados] = useState<string[]>([]);
  const [presetPedido, setPresetPedido] = useState<PresetPedido | null>(null);
  const armarSugerido = (preset: PresetPedido) => {
    setPresetPedido(preset);
    setTab("pedidos");
  };

  const { data: modelos = [] } = useQuery({ ...consultaModelosToner });

  const { data: movimientos = [] } = useQuery({
    queryKey: ["toner_movimientos", "90"],
    queryFn: async () => {
      const { data, error } = await api
        .from("toner_movimientos")
        .select("*")
        .gte("created_at", new Date(Date.now() - 90 * 86_400_000).toISOString())
        .order("created_at", { ascending: false })
        .limit(3000);
      if (error) throw error;
      return data as Movimiento[];
    },
  });

  const { data: pedidos = [] } = useQuery({
    queryKey: ["toner_pedidos"],
    queryFn: async () => {
      const { data, error } = await api
        .from("toner_pedidos")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data as Pedido[];
    },
  });

  const { data: pedidoItems = [] } = useQuery({
    queryKey: ["toner_pedido_items"],
    queryFn: async () => {
      const { data, error } = await api
        .from("toner_pedido_items")
        .select("*, toner_modelos(nombre)");
      if (error) throw error;
      return data as PedidoItem[];
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["toner_modelos"] });
    qc.invalidateQueries({ queryKey: ["toner_movimientos"] });
    qc.invalidateQueries({ queryKey: ["toner_unidades"] });
    qc.invalidateQueries({ queryKey: ["toner_pedidos"] });
    qc.invalidateQueries({ queryKey: ["toner_pedido_items"] });
    // El pedido sugerido descuenta lo que está en camino: se recalcula al crear, eliminar o mover un pedido.
    qc.invalidateQueries({ queryKey: ["toner_consumo"] });
  };

  const generar = useMutation({
    mutationFn: async ({ modelo_id, cantidad }: { modelo_id: string; cantidad: number }) => {
      const { data, error } = await api.rpc("generar_codigos_toner", {
        _modelo_id: modelo_id,
        _cantidad: cantidad,
      });
      if (error) throw error;
      return (data ?? []) as unknown as string[];
    },
    onSuccess: (codes) => {
      setGenerados(codes);
      toast.success(`${codes.length} código(s) generado(s)`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const criticos = modelos.filter((m) => m.stock <= m.stock_minimo);
  const pedidosAbiertos = pedidos.filter((p) =>
    ["borrador", "enviado", "confirmado", "parcial"].includes(p.estado),
  );
  const modeloIdsPendientes = new Set(
    pedidoItems
      .filter((i) => pedidosAbiertos.some((p) => p.id === i.pedido_id))
      .map((i) => i.modelo_id),
  );
  const totalUnidades = modelos.reduce((s, m) => s + m.stock, 0);
  const responsableDefault = profile?.full_name || user?.email || "";

  const modelosFiltrados = useMemo(() => {
    const q = stockQuery.trim().toLowerCase();
    return modelos.filter((m) => {
      const coincide =
        !q ||
        m.nombre.toLowerCase().includes(q) ||
        (m.marca ?? "").toLowerCase().includes(q) ||
        m.prefijo.toLowerCase().includes(q);
      const critico = m.stock <= m.stock_minimo;
      const estadoOk = stockEstado === "todos" || (stockEstado === "critico" ? critico : !critico);
      return coincide && estadoOk;
    });
  }, [modelos, stockEstado, stockQuery]);

  const ultimoPorModelo = useMemo(() => {
    const map = new Map<string, Movimiento>();
    for (const m of movimientos) {
      if (!map.has(m.modelo_id)) map.set(m.modelo_id, m);
    }
    return map;
  }, [movimientos]);

  const descargarPdfPedido = (p: Pedido, items: PedidoItem[]) => {
    try {
      abrirPdfPedido({
        numero: p.numero,
        proveedor: p.proveedor,
        notas: p.notas,
        solicitante: p.created_by_nombre || responsableDefault,
        fecha: new Date(p.created_at),
        lineas: items.map((i) => {
          const mod = modelos.find((m) => m.id === i.modelo_id);
          return {
            nombre: i.toner_modelos?.nombre ?? mod?.nombre ?? i.modelo_id,
            marca: mod?.marca,
            stock: i.stock_al_pedir ?? mod?.stock ?? null,
            minimo: mod?.stock_minimo ?? null,
            cantidad: i.cantidad,
          };
        }),
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo abrir el PDF");
    }
  };

  return (
    <div>
      <PageHeader
        title="Tóners"
        description="Depósito en tiempo real: stock, movimientos y pedidos al proveedor."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3 stagger">
        <Kpi label="Modelos" value={modelos.length} icon={<Boxes className="size-4" />} />
        <Kpi
          label="Unidades en depósito"
          value={totalUnidades}
          icon={<PackageCheck className="size-4" />}
        />
        <Kpi
          label="Stock crítico"
          value={criticos.length}
          icon={<AlertTriangle className="size-4" />}
          danger
        />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="deposito">Depósito</TabsTrigger>
          <TabsTrigger value="cambios">Cambios de tóner</TabsTrigger>
          <TabsTrigger value="pedidos" className="gap-1.5">
            Pedidos
            {criticos.length > 0 && (
              <Badge variant="destructive" className="h-5 px-1.5 text-[10px]">
                {criticos.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="codigos">Códigos</TabsTrigger>
          <TabsTrigger value="consumo">Consumo</TabsTrigger>
        </TabsList>

        <TabsContent value="consumo" className="mt-4">
          <ConsumoToners canWrite={!!canWrite} onSugerido={armarSugerido} />
        </TabsContent>

        <TabsContent value="deposito" className="mt-4 space-y-3">
          {criticos.length > 0 && (
            <Card className="panel border-destructive/40">
              <CardContent className="flex flex-wrap items-center gap-2 p-3">
                <AlertTriangle className="size-4 text-destructive" />
                <span className="text-sm font-medium text-destructive">
                  Críticos (hasta recibir pedido):
                </span>
                {criticos.map((m) => (
                  <Badge key={m.id} variant="destructive">
                    {m.nombre} · {m.stock}/{m.stock_minimo}
                  </Badge>
                ))}
                {canWrite && (
                  <Button
                    size="sm"
                    className="ml-auto"
                    variant="secondary"
                    onClick={() => setTab("pedidos")}
                  >
                    <ShoppingCart className="size-4" /> Ir a Pedidos
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
          <AvisoPedidoSugerido canWrite={!!canWrite} onSugerido={armarSugerido} />
          <Card className="panel overflow-hidden">
            <CardHeader className="border-b border-border/70 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Stock del depósito</CardTitle>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Ingresar suma al depósito. Los cambios en impresoras descuentan solos; «Sacar»
                    es para otras salidas.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canWrite && (
                    <>
                      <IngresarStock
                        modelos={modelos}
                        responsable={responsableDefault}
                        onDone={refresh}
                      />
                      <SacarDeposito
                        modelos={modelos}
                        responsable={responsableDefault}
                        onDone={refresh}
                      />
                      <ModeloDialog onDone={refresh} />
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      exportCsv(
                        "deposito-toners.csv",
                        ["Modelo", "Marca", "Prefijo", "Stock", "Minimo", "Estado"],
                        modelosFiltrados.map((m) => [
                          m.nombre,
                          m.marca ?? "",
                          m.prefijo,
                          m.stock,
                          m.stock_minimo,
                          m.stock <= m.stock_minimo ? "Critico" : "OK",
                        ]),
                      )
                    }
                  >
                    <Download className="size-4" /> Exportar
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    value={stockQuery}
                    onChange={(e) => setStockQuery(e.target.value)}
                    placeholder="Buscar modelo, marca, prefijo…"
                  />
                </div>
                <Select
                  value={stockEstado}
                  onValueChange={(v) => setStockEstado(v as typeof stockEstado)}
                >
                  <SelectTrigger className="w-full sm:w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos</SelectItem>
                    <SelectItem value="ok">Stock OK</SelectItem>
                    <SelectItem value="critico">Críticos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Modelo</TableHead>
                      <TableHead>Disponibles</TableHead>
                      <TableHead>Mínimo</TableHead>
                      <TableHead>Último movimiento</TableHead>
                      {canWrite && <TableHead className="text-right">Acciones</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {modelosFiltrados.map((m) => {
                      const bajo = m.stock <= m.stock_minimo;
                      const ultimo = ultimoPorModelo.get(m.id);
                      return (
                        <TableRow key={m.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div
                                className={cn(
                                  "grid size-8 place-items-center rounded-md",
                                  bajo
                                    ? "bg-destructive/10 text-destructive"
                                    : "bg-primary/10 text-primary",
                                )}
                              >
                                {bajo ? (
                                  <PackageX className="size-4" />
                                ) : (
                                  <PackageCheck className="size-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold">{m.nombre}</p>
                                <p className="truncate text-xs text-muted-foreground">
                                  {m.marca || "—"} · <span className="font-mono">{m.prefijo}</span>
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="min-w-44">
                            <div className="flex items-center gap-2">
                              <span className="num text-lg font-semibold">{m.stock}</span>
                              <Badge
                                variant={
                                  bajo ? "crit" : m.stock <= m.stock_minimo * 2 ? "warn" : "ok"
                                }
                              >
                                {bajo ? "Crítico" : m.stock <= m.stock_minimo * 2 ? "Bajo" : "OK"}
                              </Badge>
                            </div>
                            <div
                              className="meter mt-1.5 w-32"
                              style={{
                                ["--meter" as string]: bajo
                                  ? "var(--crit)"
                                  : m.stock <= m.stock_minimo * 2
                                    ? "var(--warn)"
                                    : "var(--ok)",
                              }}
                              title={`${m.stock} de ${Math.max(m.stock_minimo * 3, 1)} recomendadas`}
                            >
                              <span
                                style={{
                                  width: `${Math.min(100, (m.stock / Math.max(m.stock_minimo * 3, 1)) * 100)}%`,
                                }}
                              />
                            </div>
                            {modeloIdsPendientes.has(m.id) && (
                              <Badge
                                variant="outline"
                                className="ml-1 border-warn/50 text-[color-mix(in_oklab,var(--warn),var(--foreground)_30%)]"
                              >
                                En pedido
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="font-mono tabular-nums">{m.stock_minimo}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {ultimo
                              ? `${movimientoLabel(ultimo.tipo)} · ${new Date(ultimo.created_at).toLocaleDateString("es-AR")}`
                              : "—"}
                          </TableCell>
                          {canWrite && (
                            <TableCell className="text-right">
                              <div className="flex flex-wrap justify-end gap-1">
                                <IngresarStock
                                  modelos={modelos}
                                  modeloFijo={m}
                                  responsable={responsableDefault}
                                  onDone={refresh}
                                  trigger={
                                    <Button size="sm" variant="secondary" className="h-8">
                                      <PackagePlus className="size-3.5" /> Ingresar
                                    </Button>
                                  }
                                />
                                <SacarDeposito
                                  modelos={modelos}
                                  modeloFijo={m}
                                  responsable={responsableDefault}
                                  onDone={refresh}
                                  trigger={
                                    <Button size="sm" variant="outline" className="h-8">
                                      <PackageMinus className="size-3.5" /> Sacar
                                    </Button>
                                  }
                                />
                                <ModeloDialog modelo={m} onDone={refresh} />
                                <EliminarModeloDialog modelo={m} onDone={refresh} />
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                    {modelosFiltrados.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={canWrite ? 5 : 4}
                          className="py-12 text-center text-sm text-muted-foreground"
                        >
                          No hay modelos.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cambios" className="mt-4">
          <CambiosToner
            modelos={modelos}
            canWrite={!!canWrite}
            canDelete={can("toners", "delete")}
            onRefresh={refresh}
          />
        </TabsContent>

        <TabsContent value="pedidos" className="mt-4 space-y-4">
          <Card className="panel">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShoppingCart className="size-4 text-primary" /> Pedidos al proveedor
                </CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  Seguimiento de cada pedido: envío, confirmación, recepciones parciales e
                  historial.
                </p>
              </div>
              {canWrite && (
                <PedidoDialog
                  modelos={modelos}
                  criticos={criticos}
                  userId={user?.id}
                  userName={profile?.full_name}
                  onDone={refresh}
                  preset={presetPedido}
                  onPresetUsado={() => setPresetPedido(null)}
                />
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {criticos.length > 0 && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-destructive">
                    Stock crítico ({criticos.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {criticos.map((m) => (
                      <Badge key={m.id} variant="outline" className="font-normal">
                        {m.nombre}: {m.stock}/{m.stock_minimo}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              <PedidosToner
                pedidos={pedidos}
                items={pedidoItems}
                canWrite={!!canWrite}
                responsable={responsableDefault}
                onRefresh={refresh}
                onPdf={descargarPdfPedido}
                onCsv={exportPedidoCsv}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="codigos" className="mt-4">
          <CodigosToner
            acciones={
              canWrite && (
                <Button size="sm" className="h-8" onClick={() => setGenOpen(true)}>
                  <Wand2 className="size-4" /> Generar códigos
                </Button>
              )
            }
          />
          <GenerarCodigosDialog
            open={genOpen}
            setOpen={setGenOpen}
            modelos={modelos}
            modeloSel={modeloSel}
            setModeloSel={setModeloSel}
            generados={generados}
            setGenerados={setGenerados}
            generar={generar}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Kpi({
  label,
  value,
  icon,
  danger,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  danger?: boolean;
}) {
  return (
    <StatTile
      label={label}
      value={value}
      icon={icon}
      tone={danger ? (value > 0 ? "crit" : "ok") : "neutral"}
    />
  );
}

/** Resultado de buscar un código puntual: en qué estado está y dónde se usó. */

function PedidoDialog({
  modelos,
  criticos,
  userId,
  userName,
  onDone,
  preset,
  onPresetUsado,
}: {
  modelos: Modelo[];
  criticos: Modelo[];
  userId?: string;
  userName?: string | null;
  onDone: () => void;
  /** Pedido sugerido para revisar: abre el formulario con esos modelos y cantidades. */
  preset?: PresetPedido | null;
  onPresetUsado?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [proveedor, setProveedor] = useState("");
  const [notas, setNotas] = useState("");
  const [filtro, setFiltro] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cantidades, setCantidades] = useState<Record<string, string>>({});

  const abrir = (o: boolean) => {
    setOpen(o);
    if (o) {
      setProveedor("");
      setNotas("");
      setFiltro("");
      setSelected(new Set(criticos.map((m) => m.id)));
      setCantidades({});
    }
  };

  useEffect(() => {
    if (!preset) return;
    setOpen(true);
    setProveedor("");
    setNotas(preset.notas);
    setFiltro("");
    setSelected(new Set(Object.keys(preset.cantidades)));
    setCantidades(
      Object.fromEntries(Object.entries(preset.cantidades).map(([id, n]) => [id, String(n)])),
    );
    onPresetUsado?.();
  }, [preset, onPresetUsado]);

  const modelosVisibles = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    const list = [...modelos].sort((a, b) => {
      const ac = a.stock <= a.stock_minimo ? 0 : 1;
      const bc = b.stock <= b.stock_minimo ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return a.nombre.localeCompare(b.nombre, "es");
    });
    if (!q) return list;
    return list.filter(
      (m) =>
        m.nombre.toLowerCase().includes(q) ||
        (m.marca ?? "").toLowerCase().includes(q) ||
        m.prefijo.toLowerCase().includes(q),
    );
  }, [modelos, filtro]);

  const seleccionados = modelos
    .filter((m) => selected.has(m.id))
    .map((m) => ({ modelo: m, cantidad: Number(cantidades[m.id] || 0) }))
    .filter((x) => x.cantidad > 0);
  const totalUnidades = seleccionados.reduce((s, x) => s + x.cantidad, 0);

  return (
    <Dialog open={open} onOpenChange={abrir}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> Nuevo pedido
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(var(--av)*0.92)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-border/70 px-5 py-4">
          <DialogTitle>Nuevo pedido a proveedor</DialogTitle>
          <DialogDescription>Críticos primero. Definí vos la cantidad.</DialogDescription>
        </DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Proveedor</Label>
              <Input
                value={proveedor}
                onChange={(e) => setProveedor(e.target.value)}
                placeholder="Nombre"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notas</Label>
              <Input
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Opcional"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                placeholder="Filtrar…"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setSelected(new Set(criticos.map((m) => m.id)))}
            >
              Marcar críticos
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSelected(new Set());
                setCantidades({});
              }}
            >
              Limpiar
            </Button>
          </div>
          <div className="overflow-hidden rounded-lg border border-border/70">
            <div className="grid grid-cols-[auto_1fr_72px_96px] gap-2 border-b border-border/70 bg-muted/40 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span />
              <span>Modelo</span>
              <span className="text-right">Stock</span>
              <span className="text-right">Cantidad</span>
            </div>
            <div className="max-h-[calc(var(--av)*0.38)] overflow-y-auto">
              {modelosVisibles.map((m) => {
                const critico = m.stock <= m.stock_minimo;
                const checked = selected.has(m.id);
                return (
                  <div
                    key={m.id}
                    className={cn(
                      "grid grid-cols-[auto_1fr_72px_96px] items-center gap-2 border-b border-border/50 px-3 py-2.5",
                      checked && "bg-primary/5",
                      critico && "bg-destructive/[0.04]",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-teal-500"
                      checked={checked}
                      onChange={(e) => {
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(m.id);
                          else next.delete(m.id);
                          return next;
                        });
                        if (!e.target.checked)
                          setCantidades((prev) => {
                            const next = { ...prev };
                            delete next[m.id];
                            return next;
                          });
                      }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{m.nombre}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {m.marca || "Sin marca"}
                        {critico && <span className="ml-2 text-destructive">· crítico</span>}
                      </p>
                    </div>
                    <span className="text-right font-mono text-sm tabular-nums">
                      {m.stock}
                      <span className="text-muted-foreground">/{m.stock_minimo}</span>
                    </span>
                    <Input
                      type="number"
                      min={1}
                      className="h-8 text-right"
                      disabled={!checked}
                      value={cantidades[m.id] ?? ""}
                      placeholder={checked ? "¿Cuántos?" : "—"}
                      onChange={(e) => {
                        const v = e.target.value;
                        setCantidades((prev) => ({ ...prev, [m.id]: v }));
                        if (v && Number(v) > 0) setSelected((prev) => new Set(prev).add(m.id));
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 py-2 text-sm">
            <span>
              Con cantidad: <strong>{seleccionados.length}</strong>
            </span>
            <span>
              Total: <strong className="font-mono">{totalUnidades}</strong> u.
            </span>
          </div>
        </div>
        <DialogFooter className="border-t border-border/70 px-5 py-3">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={saving || seleccionados.length === 0}
            onClick={async () => {
              if (saving) return;
              if (!seleccionados.length)
                return toast.error("Indicá cantidad en al menos un modelo");
              setSaving(true);
              const { data: pedido, error } = await api.from("toner_pedidos").insert({
                estado: "borrador",
                proveedor: proveedor.trim() || null,
                notas: notas.trim() || null,
                created_by: userId ?? null,
                created_by_nombre: userName ?? null,
              });
              if (error || !pedido) {
                setSaving(false);
                return toast.error(error?.message || "No se pudo crear");
              }
              const pedidoRow = pedido as Pedido;
              for (const { modelo, cantidad } of seleccionados) {
                const { error: itemErr } = await api.from("toner_pedido_items").insert({
                  pedido_id: pedidoRow.id,
                  modelo_id: modelo.id,
                  cantidad,
                  stock_al_pedir: modelo.stock,
                });
                if (itemErr) {
                  setSaving(false);
                  return toast.error(itemErr.message);
                }
              }
              setSaving(false);
              toast.success(`Pedido PED-${pedidoRow.numero} creado`);
              setOpen(false);
              onDone();
              try {
                abrirPdfPedido({
                  numero: pedidoRow.numero,
                  proveedor: proveedor.trim() || null,
                  notas: notas.trim() || null,
                  solicitante: userName ?? null,
                  lineas: seleccionados.map(({ modelo, cantidad }) => ({
                    nombre: modelo.nombre,
                    marca: modelo.marca,
                    stock: modelo.stock,
                    minimo: modelo.stock_minimo,
                    cantidad,
                  })),
                });
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Pedido creado; falló el PDF");
              }
            }}
          >
            <FileText className="size-4" />
            {saving ? "Creando…" : "Crear e imprimir PDF"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ModeloDialog({ modelo, onDone }: { modelo?: Modelo; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const isEditing = !!modelo;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {isEditing ? (
          <Button size="icon" variant="ghost" className="size-8" title="Editar">
            <Edit3 className="size-4" />
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus className="size-4" /> Nuevo modelo
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Editar modelo" : "Nuevo modelo"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving) return;
            const fd = new FormData(e.currentTarget);
            const nombre = String(fd.get("nombre") || "").trim();
            const marca = String(fd.get("marca") || "").trim();
            const prefijo = String(fd.get("prefijo") || "")
              .trim()
              .toLowerCase();
            const stockMinimo = Number(fd.get("stock_minimo") || 0);
            if (nombre.length < 2) return toast.error("Ingresá el modelo");
            if (!/^[a-z0-9_-]{2,16}$/.test(prefijo)) return toast.error("Prefijo inválido");
            if (!Number.isFinite(stockMinimo) || stockMinimo < 0)
              return toast.error("Mínimo inválido");
            setSaving(true);
            const payload = isEditing
              ? { nombre, marca, prefijo, stock_minimo: stockMinimo }
              : { nombre, marca, prefijo, stock: 0, stock_minimo: stockMinimo };
            const { error } = isEditing
              ? await api.from("toner_modelos").update(payload).eq("id", modelo.id)
              : await api.from("toner_modelos").insert(payload);
            setSaving(false);
            if (error) return toast.error(error.message);
            toast.success(isEditing ? "Actualizado" : "Creado");
            setOpen(false);
            onDone();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Modelo</Label>
              <Input name="nombre" required defaultValue={modelo?.nombre ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label>Marca</Label>
              <Input name="marca" defaultValue={modelo?.marca ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label>Prefijo</Label>
              <Input name="prefijo" required defaultValue={modelo?.prefijo ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label>Stock mínimo</Label>
              <Input
                type="number"
                name="stock_minimo"
                min={0}
                defaultValue={modelo?.stock_minimo ?? 2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              <Save className="size-4" /> {saving ? "…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EliminarModeloDialog({ modelo, onDone }: { modelo: Modelo; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        size="icon"
        variant="ghost"
        className="size-8 text-destructive"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="size-4" />
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar modelo</AlertDialogTitle>
          <AlertDialogDescription>Se eliminará "{modelo.nombre}".</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={async (ev) => {
              ev.preventDefault();
              setDeleting(true);
              const { error } = await api.from("toner_modelos").delete().eq("id", modelo.id);
              setDeleting(false);
              if (error) return toast.error(error.message);
              toast.success("Eliminado");
              setOpen(false);
              onDone();
            }}
          >
            {deleting ? "…" : "Eliminar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function GenerarCodigosDialog({
  open,
  setOpen,
  modelos,
  modeloSel,
  setModeloSel,
  generados,
  setGenerados,
  generar,
}: {
  open: boolean;
  setOpen: (o: boolean) => void;
  modelos: Modelo[];
  modeloSel: string;
  setModeloSel: (v: string) => void;
  generados: string[];
  setGenerados: (v: string[]) => void;
  generar: ReturnType<typeof useMutation<string[], Error, { modelo_id: string; cantidad: number }>>;
}) {
  const [cantidad, setCantidad] = useState(1);
  const [busca, setBusca] = useState("");
  const modeloSeleccionado = modelos.find((m) => m.id === modeloSel);
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setModeloSel("");
      setGenerados([]);
      setCantidad(1);
      setBusca("");
      generar.reset();
    }
  };
  const codigo = (m: Modelo, n: number) => `${m.prefijo} ${String(n).padStart(3, "0")}`;
  const visibles = modelos.filter((m) =>
    `${m.nombre} ${m.marca ?? ""} ${m.prefijo}`.toLowerCase().includes(busca.trim().toLowerCase()),
  );
  const cant = Math.min(Math.max(Math.round(cantidad) || 1, 1), 200);
  const etiquetas = generados.map((c) => ({ codigo: c, modelo: modeloSeleccionado?.nombre ?? "" }));

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        {generados.length > 0 ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {generados.length} código{generados.length === 1 ? "" : "s"} generado
                {generados.length === 1 ? "" : "s"}
              </DialogTitle>
              <DialogDescription>
                {modeloSeleccionado?.nombre} · imprimí las etiquetas y pegá una en cada tóner.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {generados.map((c) => (
                <span
                  key={c}
                  className="rounded-md border border-border/70 bg-muted/40 px-2 py-1.5 text-center font-mono text-sm"
                >
                  {c}
                </span>
              ))}
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(generados.join("\n"));
                  toast.success("Copiado");
                }}
              >
                <Copy className="size-4" /> Copiar
              </Button>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void imprimirEtiquetasToner(etiquetas, "rollo")}
                >
                  <Printer className="size-4" /> Rollo
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void imprimirEtiquetasToner(etiquetas, "a4")}
                >
                  <Printer className="size-4" /> Hoja A4
                </Button>
                <Button type="button" onClick={() => handleOpenChange(false)}>
                  Listo
                </Button>
              </div>
            </DialogFooter>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!modeloSeleccionado) return toast.error("Elegí el modelo");
              generar.mutate({ modelo_id: modeloSeleccionado.id, cantidad: cant });
            }}
          >
            <DialogHeader>
              <DialogTitle>Generar códigos de etiqueta</DialogTitle>
              <DialogDescription>
                Elegí el modelo y cuántas etiquetas necesitás. Cada código sigue la numeración del
                modelo.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Modelo</Label>
                {modelos.length > 8 && (
                  <Input
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar modelo…"
                    className="h-8 w-48 text-xs"
                  />
                )}
              </div>
              <div className="grid max-h-[min(28vh,320px)] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:max-h-[min(40vh,320px)] sm:grid-cols-3">
                {visibles.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModeloSel(m.id)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-left transition-colors",
                      m.id === modeloSel
                        ? "border-primary bg-primary/10 ring-1 ring-primary"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <p className="truncate text-sm font-medium">{m.nombre}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      sigue <span className="font-mono">{codigo(m, m.correlativo + 1)}</span> · hay{" "}
                      {m.stock}
                    </p>
                  </button>
                ))}
                {visibles.length === 0 && (
                  <p className="text-sm text-muted-foreground">No hay modelos con ese nombre.</p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="cant-codigos">Cantidad</Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    id="cant-codigos"
                    type="number"
                    min={1}
                    max={200}
                    value={cantidad}
                    onChange={(e) => setCantidad(Number(e.target.value))}
                    className="w-24"
                  />
                  {[1, 5, 10, 20].map((n) => (
                    <Button
                      key={n}
                      type="button"
                      size="sm"
                      variant={cant === n ? "secondary" : "outline"}
                      className="h-9 px-3"
                      onClick={() => setCantidad(n)}
                    >
                      {n}
                    </Button>
                  ))}
                </div>
              </div>
              <p className="rounded-lg bg-muted/40 px-3 py-2 text-sm text-muted-foreground sm:text-right">
                {modeloSeleccionado ? (
                  <>
                    Se generan{" "}
                    <span className="font-mono text-foreground">
                      {codigo(modeloSeleccionado, modeloSeleccionado.correlativo + 1)}
                    </span>
                    {cant > 1 && (
                      <>
                        {" "}
                        al{" "}
                        <span className="font-mono text-foreground">
                          {codigo(modeloSeleccionado, modeloSeleccionado.correlativo + cant)}
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  "Elegí un modelo para ver los códigos"
                )}
              </p>
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={generar.isPending || !modeloSeleccionado}>
                {generar.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Wand2 className="size-4" />
                )}
                Generar {cant} código{cant === 1 ? "" : "s"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function movimientoLabel(tipo: string) {
  const map: Record<string, string> = {
    ingreso: "Ingreso",
    cargar: "Ingreso",
    entrada: "Ingreso",
    uso: "Uso",
    consumo: "Uso",
    salida: "Uso",
    reposicion: "Reposición",
    ajuste: "Ajuste",
  };
  return map[tipo] || tipo;
}

function exportPedidoCsv(p: Pedido, items: PedidoItem[]) {
  exportCsv(
    "pedido-PED-" + p.numero + ".csv",
    ["Pedido", "Estado", "Proveedor", "Modelo", "Cantidad", "Stock al pedir"],
    items.map((i) => [
      "PED-" + p.numero,
      p.estado,
      p.proveedor ?? "",
      i.toner_modelos?.nombre ?? i.modelo_id,
      i.cantidad,
      i.stock_al_pedir ?? "",
    ]),
  );
  toast.success("CSV exportado");
}
function exportCsv(fileName: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (value: string | number) => {
    const text = String(value ?? "");
    return /[",\n;]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const csv = [headers, ...rows].map((row) => row.map(escape).join(";")).join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
