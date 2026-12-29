import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FileText, ShoppingCart, TrendingDown } from "lucide-react";
import { StatTile } from "@/components/StatTile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { ESTILO_DOC, encabezadoDoc, escHtml, imprimirHtml, pieDoc } from "@/lib/imprimir";
import { EstadisticasToner } from "./EstadisticasToner";
import { pronosticar } from "./pronostico";

type FilaModelo = {
  id: string;
  nombre: string;
  marca: string | null;
  stock: number;
  stock_minimo: number;
  usados: number;
  en_camino: number;
};
type FilaSector = { sector: string; usados: number; modelo_top: string | null };
type FilaImpresora = {
  id: string;
  codigo: string;
  nombre: string;
  sector: string | null;
  usados: number;
};

const RANGOS = [
  [30, "30 días"],
  [90, "90 días"],
  [180, "6 meses"],
  [365, "12 meses"],
] as const;

/** Propuesta para el formulario de pedido: cantidad sugerida por modelo y una nota. */
export type PresetPedido = { cantidades: Record<string, number>; notas: string };

/** Consumo del período, pronóstico por modelo y el pedido sugerido (se revisa en el formulario antes de crearlo). */
export function usePedidoSugerido(dias: number, onSugerido?: (preset: PresetPedido) => void) {
  const { data, isLoading } = useQuery({
    queryKey: ["toner_consumo", dias],
    queryFn: async () => {
      const { data, error } = await api.rpc("consumo_toners", { _dias: dias });
      if (error) throw error;
      return data as {
        modelos: FilaModelo[];
        sectores: FilaSector[];
        impresoras?: FilaImpresora[];
      };
    },
  });

  const filas = useMemo(
    () =>
      (data?.modelos ?? [])
        .map((m) => ({
          ...m,
          ...pronosticar({
            stock: m.stock,
            minimo: m.stock_minimo,
            usados: m.usados,
            dias,
            enCamino: m.en_camino,
          }),
        }))
        .sort(
          (a, b) =>
            (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999) || b.sugerido - a.sugerido,
        ),
    [data, dias],
  );
  const aPedir = filas.filter((f) => f.sugerido > 0);

  /** Abre el formulario de pedido con lo sugerido: ahí se agregan, sacan o cambian modelos. */
  const armarPedido = () => {
    if (!aPedir.length) return;
    onSugerido?.({
      cantidades: Object.fromEntries(aPedir.map((f) => [f.id, f.sugerido])),
      notas: `Pedido sugerido según el consumo de los últimos ${dias} días (cubre 30 días y deja el mínimo).`,
    });
  };
  return { data, isLoading, filas, aPedir, armarPedido };
}

/** Aviso en el depósito: modelos que se acaban y el pedido sugerido a un clic. */
/** Un solo aviso para el depósito: los modelos en stock crítico y el pedido sugerido para reponerlos. */
export function AvisoPedidoSugerido({
  canWrite,
  onSugerido,
  criticos = [],
  onIrAPedidos,
}: {
  canWrite: boolean;
  onSugerido: (preset: PresetPedido) => void;
  criticos?: { id: string; nombre: string; stock: number; stock_minimo: number }[];
  onIrAPedidos?: () => void;
}) {
  const { aPedir, armarPedido } = usePedidoSugerido(90, onSugerido);
  if (!aPedir.length && !criticos.length) return null;
  const unidades = aPedir.reduce((s, f) => s + f.sugerido, 0);
  return (
    <div className={cn("panel flex flex-wrap items-start gap-3 px-4 py-3", criticos.length ? "border-crit/40 bg-[color-mix(in_oklab,var(--crit)_8%,var(--card))]" : "border-warn/40 bg-[color-mix(in_oklab,var(--warn)_8%,var(--card))]")}>
      <ShoppingCart className={cn("mt-0.5 size-5 shrink-0", criticos.length ? "text-crit" : "text-warn")} />
      <div className="min-w-0 flex-1 space-y-1.5 text-sm">
        <p className="font-semibold">
          {criticos.length > 0 && `${criticos.length} ${criticos.length === 1 ? "modelo" : "modelos"} en stock crítico`}
          {criticos.length > 0 && aPedir.length > 0 && " · "}
          {aPedir.length > 0 && `pedido sugerido: ${unidades} u.`}
        </p>
        {criticos.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {criticos.map((m) => (
              <span key={m.id} className="rounded-md bg-crit/12 px-2 py-0.5 text-xs font-medium text-crit">
                {m.nombre} · {m.stock}/{m.stock_minimo}
              </span>
            ))}
          </div>
        )}
        {aPedir.length > 0 && (
          <p className="text-xs text-muted-foreground">Sugerido para 90 días: {aPedir.map((f) => `${f.nombre} ×${f.sugerido}`).join(" · ")}</p>
        )}
      </div>
      {canWrite && (aPedir.length > 0 ? (
        <Button size="sm" onClick={armarPedido}>
          <ShoppingCart /> Generar pedido
        </Button>
      ) : onIrAPedidos ? (
        <Button size="sm" variant="secondary" onClick={onIrAPedidos}>
          <ShoppingCart /> Ir a Pedidos
        </Button>
      ) : null)}
    </div>
  );
}

/** Consumo de tóners: pronóstico de cuándo se acaba cada modelo, pedido sugerido y consumo por sector. */
export function ConsumoToners({
  canWrite,
  onSugerido,
}: {
  canWrite: boolean;
  onSugerido: (preset: PresetPedido) => void;
}) {
  const [dias, setDias] = useState<number>(90);
  const { data, isLoading, filas, aPedir, armarPedido } = usePedidoSugerido(dias, onSugerido);
  const sectores = data?.sectores ?? [];
  const impresoras = data?.impresoras ?? [];

  const totalUsados = filas.reduce((s, f) => s + f.usados, 0);
  const seAcabanEnMes = filas.filter(
    (f) => f.diasRestantes != null && f.diasRestantes <= 30,
  ).length;

  return (
    <div className="space-y-8">
      <EstadisticasToner />

      <section className="space-y-4 border-t border-border/70 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="eyebrow">Stock y pedido sugerido</p>
            <p className="text-xs text-muted-foreground">
              Cuánto dura el stock de cada modelo y qué conviene pedir.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-border bg-card p-1 shadow-xs">
            {RANGOS.map(([d, label]) => (
              <button
                key={d}
                type="button"
                onClick={() => setDias(d)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-2sm font-medium transition",
                  dias === d
                    ? "bg-primary/12 text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={isLoading || !filas.length}
              onClick={() => imprimirInformeConsumo(dias, filas, sectores, impresoras)}
            >
              <FileText /> Informe para Dirección
            </Button>
            {canWrite && (
              <Button onClick={armarPedido} disabled={!aPedir.length}>
                <ShoppingCart />
                {aPedir.length
                  ? `Armar pedido sugerido (${aPedir.reduce((s, f) => s + f.sugerido, 0)} u.)`
                  : "Nada para pedir"}
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <StatTile
            label="Usados en el período"
            value={isLoading ? "—" : totalUsados}
            hint={`últimos ${dias} días`}
          />
          <StatTile
            label="Se acaban en 30 días"
            value={isLoading ? "—" : seAcabanEnMes}
            tone={seAcabanEnMes ? "warn" : "ok"}
            hint="al ritmo actual"
          />
          <StatTile
            label="Modelos para pedir"
            value={isLoading ? "—" : aPedir.length}
            tone={aPedir.length ? "warn" : "ok"}
            hint="para cubrir el próximo mes"
          />
        </div>

        <div className="grid gap-4">
          <Card className="panel overflow-hidden">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <TrendingDown className="size-4 text-primary" /> Pronóstico por modelo
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="bg-muted/40 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left">Modelo</th>
                      <th className="px-3 py-2 text-right">Stock</th>
                      <th className="px-3 py-2 text-right">Usados</th>
                      <th className="px-3 py-2 text-right">Por mes</th>
                      <th className="px-3 py-2 text-right">Alcanza</th>
                      <th className="px-3 py-2 text-right">Pedido</th>
                      <th className="px-4 py-2 text-right">Sugerido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading && (
                      <tr>
                        <td colSpan={7} className="p-4">
                          <div className="skeleton h-10" />
                        </td>
                      </tr>
                    )}
                    {filas.map((f) => (
                      <tr key={f.id} className="border-t border-border/50">
                        <td className="px-4 py-2.5">
                          <p className="font-medium">{f.nombre}</p>
                          {f.marca && <p className="text-xs text-muted-foreground">{f.marca}</p>}
                        </td>
                        <td
                          className={cn(
                            "num px-3 py-2.5 text-right",
                            f.stock <= f.stock_minimo && "font-semibold text-crit",
                          )}
                        >
                          {f.stock}
                          <span className="text-muted-foreground">/{f.stock_minimo}</span>
                        </td>
                        <td className="num px-3 py-2.5 text-right">{f.usados}</td>
                        <td className="num px-3 py-2.5 text-right text-muted-foreground">
                          {(f.porDia * 30).toLocaleString("es-AR", { maximumFractionDigits: 1 })}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {f.diasRestantes == null ? (
                            <span className="text-xs text-muted-foreground">sin uso</span>
                          ) : (
                            <Badge
                              variant={
                                f.diasRestantes <= 15
                                  ? "crit"
                                  : f.diasRestantes <= 30
                                    ? "warn"
                                    : "ok"
                              }
                              className="num"
                            >
                              {f.diasRestantes === 0 ? "sin stock" : `${f.diasRestantes} días`}
                            </Badge>
                          )}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-muted-foreground">
                          {f.en_camino || "—"}
                        </td>
                        <td
                          className={cn(
                            "num px-4 py-2.5 text-right font-semibold",
                            f.sugerido ? "text-primary" : "text-muted-foreground",
                          )}
                        >
                          {f.sugerido || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-border/50 px-4 py-2 text-2xs text-muted-foreground">
                "Alcanza" es cuántos días dura el stock al ritmo del período elegido. "Sugerido"
                cubre los próximos 30 días y deja el mínimo, descontando lo que ya está pedido.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}

/** Informe de consumo (modelos, sectores e impresoras) para presentar a Dirección. */
function imprimirInformeConsumo(
  dias: number,
  filas: (FilaModelo & { porDia: number; diasRestantes: number | null; sugerido: number })[],
  sectores: FilaSector[],
  impresoras: FilaImpresora[],
) {
  const total = filas.reduce((s, f) => s + f.usados, 0);
  const tabla = (cab: string[], filasHtml: string) =>
    `<table><thead><tr>${cab.map((c, i) => `<th${i ? ' class="r"' : ""}>${c}</th>`).join("")}</tr></thead><tbody>${filasHtml}</tbody></table>`;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Consumo de tóners</title><style>${ESTILO_DOC}</style></head><body>
    ${encabezadoDoc("Informe de consumo de tóners", `Últimos ${dias} días`)}
    <div class="grid">
      <div class="box"><label>Tóners usados</label><div>${total}</div></div>
      <div class="box"><label>Por mes (promedio)</label><div>${Math.round((total / dias) * 30)}</div></div>
      <div class="box"><label>Modelos para reponer</label><div>${filas.filter((f) => f.sugerido > 0).length}</div></div>
    </div>
    <h2>Impresoras que más consumen</h2>
    ${impresoras.length ? tabla(["Impresora", "Sector", "Tóners"], impresoras.map((i) => `<tr><td>${escHtml(i.nombre)} (${escHtml(i.codigo)})</td><td class="r">${escHtml(i.sector ?? "—")}</td><td class="r">${i.usados}</td></tr>`).join("")) : "<p class='small'>Sin cambios registrados por impresora en el período.</p>"}
    <h2>Consumo por sector</h2>
    ${tabla(["Sector", "Modelo más usado", "Tóners"], sectores.map((s) => `<tr><td>${escHtml(s.sector)}</td><td class="r">${escHtml(s.modelo_top ?? "—")}</td><td class="r">${s.usados}</td></tr>`).join(""))}
    <h2>Por modelo</h2>
    ${tabla(["Modelo", "Usados", "Por mes", "Stock", "Alcanza"], filas.map((f) => `<tr><td>${escHtml(f.nombre)}</td><td class="r">${f.usados}</td><td class="r">${(f.porDia * 30).toLocaleString("es-AR", { maximumFractionDigits: 1 })}</td><td class="r">${f.stock}</td><td class="r">${f.diasRestantes == null ? "—" : `${f.diasRestantes} días`}</td></tr>`).join(""))}
    <div class="pie">${pieDoc(`Consumo de tóners · últimos ${dias} días`)}</div>
  </body></html>`;
  imprimirHtml(html, "Consumo de tóners");
}
