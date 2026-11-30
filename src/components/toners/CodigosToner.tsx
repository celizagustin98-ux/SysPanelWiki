import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Printer, Search, Tags } from "lucide-react";
import { StatTile } from "@/components/StatTile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { imprimirEtiquetasToner } from "@/lib/etiquetas-toner";
import { cn } from "@/lib/utils";

type UnidadMes = {
  id: string;
  codigo: string;
  estado: string;
  modelo_id: string;
  lote_generacion_id: string | null;
  generado_por_nombre: string | null;
  created_at: string;
  instalada_sector: string | null;
  instalada_at: string | null;
  retirada_at: string | null;
  toner_modelos: { nombre: string } | null;
};

const ESTADO: Record<string, { label: string; chip: string }> = {
  en_stock: { label: "En depósito", chip: "bg-ok/14 text-ok" },
  instalada: { label: "Instalado", chip: "bg-info/14 text-info" },
  retirada: { label: "Retirado", chip: "bg-muted text-muted-foreground line-through" },
  baja: { label: "Baja", chip: "bg-muted text-muted-foreground" },
};
const mesActual = () => new Date().toLocaleDateString("sv-SE").slice(0, 7);
const moverMes = (ym: string, n: number) => {
  const [a, m] = ym.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const nombreMes = (ym: string) => {
  const [a, m] = ym.split("-").map(Number);
  const t = new Date(a, m - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Códigos de etiqueta por mes: lotes generados, estado de cada código y reimpresión de etiquetas. */
export function CodigosToner({ acciones }: { acciones?: ReactNode }) {
  const [mes, setMes] = useState(mesActual);
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const { data: unidades = [], isLoading } = useQuery({
    queryKey: ["toner_unidades", "mes", mes],
    queryFn: async () => {
      const [a, m] = mes.split("-").map(Number);
      const desde = new Date(a, m - 1, 1).toISOString();
      const hasta = new Date(a, m, 1).toISOString();
      const { data, error } = await api
        .from("toner_unidades")
        .select("*")
        .gte("created_at", desde)
        .lte("created_at", hasta)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as UnidadMes[]).filter(
        (u) => new Date(u.created_at).getTime() < new Date(hasta).getTime(),
      );
    },
  });

  const lotes = useMemo(() => {
    const m = new Map<string, UnidadMes[]>();
    for (const u of unidades) {
      const k =
        u.lote_generacion_id ||
        `${u.modelo_id}|${new Date(u.created_at).toISOString().slice(0, 16)}`;
      m.set(k, [...(m.get(k) ?? []), u]);
    }
    return [...m.entries()]
      .map(([id, us]) => {
        const orden = [...us].sort((x, y) =>
          x.codigo.localeCompare(y.codigo, "es", { numeric: true }),
        );
        return {
          id,
          unidades: orden,
          modelo: orden[0].toner_modelos?.nombre ?? "—",
          rango:
            orden.length === 1
              ? orden[0].codigo
              : `${orden[0].codigo} al ${orden[orden.length - 1].codigo}`,
          por: orden[0].generado_por_nombre,
          fecha: orden[0].created_at,
          cuenta: (e: string) => orden.filter((u) => u.estado === e).length,
        };
      })
      .sort((x, y) => new Date(y.fecha).getTime() - new Date(x.fecha).getTime());
  }, [unidades]);

  const texto = q.trim().toLowerCase();
  const visibles = lotes.filter(
    (l) =>
      !texto ||
      l.modelo.toLowerCase().includes(texto) ||
      (l.por ?? "").toLowerCase().includes(texto) ||
      l.unidades.some((u) => u.codigo.toLowerCase().includes(texto)),
  );
  const total = (e: string) => unidades.filter((u) => u.estado === e).length;

  return (
    <Card className="panel">
      <CardHeader className="space-y-3 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Tags className="size-4 text-primary" /> Códigos de etiqueta
          </CardTitle>
          <div className="ml-auto flex items-center rounded-lg border border-border bg-card shadow-xs">
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label="Mes anterior"
              onClick={() => setMes((m) => moverMes(m, -1))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-[8.5rem] text-center text-[13px] font-semibold">
              {nombreMes(mes)}
            </span>
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label="Mes siguiente"
              onClick={() => setMes((m) => moverMes(m, 1))}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
          {acciones}
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <StatTile
            label="Generados"
            value={unidades.length}
            hint={`en ${nombreMes(mes).toLowerCase()}`}
          />
          <StatTile
            label="En depósito"
            value={total("en_stock")}
            hint="todavía sin usar"
            tone="ok"
          />
          <StatTile
            label="Instalados"
            value={total("instalada")}
            hint="puestos en una impresora"
            tone="info"
          />
          <StatTile
            label="Retirados / baja"
            value={total("retirada") + total("baja")}
            hint="descartados"
          />
        </div>
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar código, modelo o quién lo generó…"
            className="h-8 pl-8"
          />
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="skeleton m-4 h-24" />
        ) : visibles.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {lotes.length
              ? "Ningún lote coincide con la búsqueda."
              : "No se generaron códigos este mes."}
          </p>
        ) : (
          <ul className="stagger divide-y divide-border/60">
            {visibles.map((l) => {
              const usados = l.cuenta("instalada") + l.cuenta("retirada") + l.cuenta("baja");
              const expandido = abierto === l.id;
              return (
                <li key={l.id}>
                  <div
                    className="fila-clic flex flex-wrap items-center gap-3 px-4 py-3"
                    onClick={() => setAbierto(expandido ? null : l.id)}
                  >
                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform",
                        expandido && "rotate-180",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm font-semibold">{l.rango}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {l.modelo} · {new Date(l.fecha).toLocaleDateString("es-AR")}
                        {l.por ? ` · ${l.por}` : ""}
                      </p>
                    </div>
                    <div className="w-40 space-y-1">
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <span
                          className="crece-x block h-full rounded-full bg-primary"
                          style={{ width: `${(usados / l.unidades.length) * 100}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        <b className="num text-foreground">{usados}</b> de {l.unidades.length}{" "}
                        usados
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8"
                      onClick={(e) => {
                        e.stopPropagation();
                        void imprimirEtiquetasToner(
                          l.unidades
                            .filter((u) => u.estado === "en_stock")
                            .map((u) => ({ codigo: u.codigo, modelo: l.modelo })),
                          "a4",
                        );
                      }}
                      disabled={!l.cuenta("en_stock")}
                      title="Reimprimir las etiquetas de los que siguen en el depósito"
                    >
                      <Printer className="size-3.5" /> Etiquetas
                    </Button>
                  </div>
                  {expandido && (
                    <div className="flex flex-wrap gap-1.5 bg-muted/20 px-4 py-3 animate-in fade-in slide-in-from-top-1">
                      {l.unidades.map((u) => (
                        <span
                          key={u.id}
                          className={cn(
                            "rounded-md px-2 py-1 text-xs",
                            ESTADO[u.estado]?.chip ?? "bg-muted",
                          )}
                          title={
                            u.instalada_sector
                              ? `Instalado en ${u.instalada_sector}${u.instalada_at ? ` el ${new Date(u.instalada_at).toLocaleDateString("es-AR")}` : ""}`
                              : ESTADO[u.estado]?.label
                          }
                        >
                          <span className="font-mono font-semibold">{u.codigo}</span>
                          <span className="ml-1 opacity-80">
                            {u.estado === "instalada" && u.instalada_sector
                              ? `· ${u.instalada_sector}`
                              : `· ${ESTADO[u.estado]?.label ?? u.estado}`}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
