import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  CalendarClock,
  Gauge,
  MapPin,
  Printer,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { StatTile } from "@/components/StatTile";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type Stats = {
  kpis: {
    cambios: number;
    cambios_antes: number;
    duracion: number | null;
    sectores: number;
    impresoras: number;
  } | null;
  por_mes: { mes: string; cambios: number; duracion: number | null }[];
  sectores: {
    sector: string;
    cambios: number;
    duracion: number | null;
    ultimo: string;
    modelo: string;
    modelos: string;
    impresoras: number;
    ult30: number;
  }[];
  lista_sectores?: string[];
  impresoras: {
    id: string;
    codigo: string;
    nombre: string;
    sector: string;
    cambios: number;
    duracion: number | null;
    ultimo: string;
  }[];
  modelos: {
    id: string;
    nombre: string;
    stock: number;
    stock_minimo: number;
    cambios: number;
    duracion: number | null;
  }[];
  tecnicos: { nombre: string; cambios: number }[];
  semana: { dia: number; cambios: number }[];
  proximos: {
    sector: string;
    ultimo: string;
    cambios: number;
    duracion: number;
    modelo: string;
    stock: number;
    activo_codigo: string | null;
    activo_nombre: string | null;
    proximo: string;
  }[];
};

const RANGOS = [
  [30, "30 días"],
  [90, "90 días"],
  [180, "6 meses"],
  [365, "12 meses"],
] as const;
const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
/** El servidor puede mandar la fecha como texto o como Date; se toma el día local. */
const aDia = (f: string | Date) => {
  if (typeof f === "string" && f.length === 10) return new Date(`${f}T00:00:00`);
  const d = new Date(f);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const fecha = (f: string | Date) =>
  aDia(f).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
  });
const diasHasta = (f: string | Date) =>
  Math.round((aDia(f).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
const mesCorto = (ym: string) => {
  const [a, m] = ym.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("es-AR", { month: "short" }).replace(".", "");
};

/** Barras verticales de una sola serie, con tooltip al pasar el mouse (o tocar). */
function Barras({
  datos,
  alto = 150,
}: {
  datos: { etiqueta: string; valor: number; detalle: string }[];
  alto?: number;
}) {
  const [activo, setActivo] = useState<number | null>(null);
  const max = Math.max(1, ...datos.map((d) => d.valor));
  return (
    <div className="relative" onMouseLeave={() => setActivo(null)}>
      <div className="flex items-end gap-1.5" style={{ height: alto }}>
        {datos.map((d, i) => (
          <button
            key={d.etiqueta + i}
            type="button"
            className="group relative flex h-full flex-1 flex-col justify-end"
            onMouseEnter={() => setActivo(i)}
            onFocus={() => setActivo(i)}
            onClick={() => setActivo(i)}
            aria-label={`${d.etiqueta}: ${d.detalle}`}
          >
            <span
              style={{
                height: `${Math.max(d.valor ? 4 : 0, (d.valor / max) * 100)}%`,
                ["--i" as string]: i,
              }}
              className={cn(
                "crece-y block w-full rounded-t-[4px] bg-primary transition-opacity",
                activo != null && activo !== i && "opacity-40",
              )}
            />
            {activo === i && (
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-[11px] shadow-md">
                <b>{d.etiqueta}</b> · {d.detalle}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5 border-t border-border/70 pt-1">
        {datos.map((d, i) => (
          <span
            key={d.etiqueta + i}
            className={cn(
              "flex-1 text-center text-[10px] text-muted-foreground",
              activo === i && "font-semibold text-foreground",
            )}
          >
            {d.etiqueta}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Fila de ranking con barra horizontal proporcional. */
function FilaRanking({
  titulo,
  sub,
  valor,
  max,
  extra,
  onClick,
  activo,
}: {
  titulo: string;
  sub?: string;
  valor: number;
  max: number;
  extra?: string;
  onClick?: () => void;
  activo?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "w-full rounded-lg px-2 py-1.5 text-left transition-colors",
        onClick && "fila-clic",
        activo && "bg-primary/10",
      )}
    >
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 truncate">
          <span className="font-medium">{titulo}</span>
          {sub && <span className="ml-1.5 text-xs text-muted-foreground">{sub}</span>}
        </span>
        <span className="num shrink-0 text-xs text-muted-foreground">
          <b className="text-foreground">{valor}</b> cambios{extra ? ` · ${extra}` : ""}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <span
          className="crece-x block h-full rounded-full bg-primary"
          style={{ width: `${(valor / Math.max(1, max)) * 100}%` }}
        />
      </div>
    </button>
  );
}

/**
 * Estadísticas de consumo a partir de los cambios de tóner reales: cuántos días dura cada tóner en cada lugar,
 * qué sector e impresora consumen más, cuándo toca el próximo cambio y si alcanza el stock.
 */
export function EstadisticasToner() {
  const [dias, setDias] = useState<number>(90);
  const [sector, setSector] = useState<string | null>(null);
  const [modelo, setModelo] = useState<string>("todos");
  const { data, isLoading } = useQuery({
    queryKey: ["toner_estadisticas", dias, sector, modelo],
    placeholderData: (previo) => previo,
    queryFn: async () => {
      const { data, error } = await api.rpc("estadisticas_toner", {
        _dias: dias,
        _sector: sector,
        _modelo_id: modelo === "todos" ? null : modelo,
      });
      if (error) throw error;
      return data as Stats;
    },
  });
  const k = data?.kpis;
  const delta = k ? k.cambios - k.cambios_antes : 0;
  const top = data?.sectores[0];
  const maxSector = Math.max(1, ...(data?.sectores ?? []).map((s) => s.cambios));
  const maxImp = Math.max(1, ...(data?.impresoras ?? []).map((s) => s.cambios));
  const maxTec = Math.max(1, ...(data?.tecnicos ?? []).map((s) => s.cambios));
  // Los 12 meses completos (los que no tuvieron cambios en 0) para que el gráfico no salte.
  const meses = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 11 + i);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const f = data?.por_mes.find((x) => x.mes === ym);
    return {
      etiqueta: mesCorto(ym),
      valor: f?.cambios ?? 0,
      detalle: `${f?.cambios ?? 0} cambios${f?.duracion ? ` · duraban ${f.duracion} d` : ""}`,
    };
  });
  const semana = DIAS.map((d, i) => {
    const v = data?.semana.find((x) => x.dia === i + 1)?.cambios ?? 0;
    return { etiqueta: d, valor: v, detalle: `${v} cambios` };
  });
  const porDia = k && dias ? k.cambios / dias : 0;

  if (isLoading && !data) return <div className="skeleton h-72" />;
  const sinDatos = !data || (!k?.cambios && !data.proximos.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border bg-card p-1 shadow-xs">
          {RANGOS.map(([d, l]) => (
            <button
              key={d}
              type="button"
              onClick={() => setDias(d)}
              className={cn(
                "rounded-md px-3 py-1.5 text-[13px] font-medium transition",
                dias === d
                  ? "bg-primary/12 text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {l}
            </button>
          ))}
        </div>
        <Select value={modelo} onValueChange={setModelo}>
          <SelectTrigger className="h-9 w-52 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los modelos</SelectItem>
            {(data?.modelos ?? []).map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.nombre}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={sector ?? "todos"}
          onValueChange={(v) => setSector(v === "todos" ? null : v)}
        >
          <SelectTrigger
            className={cn("h-9 w-52 text-xs", sector && "border-primary/50 text-primary")}
          >
            <MapPin className="size-3.5" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los sectores</SelectItem>
            {(data?.lista_sectores ?? []).map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {sector && (
          <button
            type="button"
            onClick={() => setSector(null)}
            className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-medium text-primary"
          >
            Quitar filtro <X className="size-3" />
          </button>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          Sale de los cambios de tóner registrados · tocá un sector para ver solo ese lugar
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatTile
          label="Cambios"
          value={k?.cambios ?? 0}
          hint={
            delta === 0
              ? "igual que el período anterior"
              : `${delta > 0 ? "▲" : "▼"} ${Math.abs(delta)} vs. período anterior`
          }
          icon={delta > 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
        />
        <StatTile
          label="Duración promedio"
          value={k?.duracion != null ? `${k.duracion} días` : "—"}
          hint="lo que dura un tóner instalado"
          icon={<Gauge className="size-4" />}
        />
        <StatTile
          label="Sector que más consume"
          value={top?.sector ?? "—"}
          hint={
            top
              ? `${top.cambios} cambios${top.duracion ? ` · cada ${top.duracion} d` : ""}`
              : "sin datos"
          }
          icon={<MapPin className="size-4" />}
        />
        <StatTile
          label="Ritmo"
          value={
            porDia
              ? `${(porDia * 30).toLocaleString("es-AR", { maximumFractionDigits: 1 })} / mes`
              : "—"
          }
          hint={`${k?.sectores ?? 0} sectores · ${k?.impresoras ?? 0} impresoras`}
          icon={<CalendarClock className="size-4" />}
        />
      </div>

      {sinDatos ? (
        <div className="empty-state panel bg-grid">
          <p className="text-sm font-semibold">Todavía no hay cambios de tóner registrados</p>
          <p className="mt-1 max-w-md text-[13px] text-muted-foreground">
            A medida que se carguen en «Cambios de tóner», acá vas a ver cuánto dura cada tóner en
            cada lugar, quién consume más y cuándo toca el próximo cambio.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
            <Card className="panel">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Cambios por mes · últimos 12 meses</CardTitle>
              </CardHeader>
              <CardContent>
                <Barras datos={meses} />
              </CardContent>
            </Card>
            <Card className="panel">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <CalendarClock className="size-4 text-primary" /> Próximos cambios estimados
                </CardTitle>
              </CardHeader>
              <CardContent className="max-h-[260px] space-y-1 overflow-y-auto">
                {data!.proximos.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Hacen falta al menos dos cambios en un mismo lugar para estimar el próximo.
                  </p>
                )}
                {data!.proximos.map((p, i) => {
                  const d = diasHasta(p.proximo);
                  return (
                    <div
                      key={i}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {p.sector}
                          {p.activo_codigo && (
                            <span className="ml-1 text-xs font-normal text-muted-foreground">
                              · {p.activo_codigo}
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {p.modelo} · dura ~{p.duracion} d · último {fecha(p.ultimo)}
                          {p.stock < 1 && (
                            <span className="font-semibold text-crit"> · sin stock</span>
                          )}
                        </p>
                      </div>
                      <Badge
                        variant={d < 0 ? "crit" : d <= 7 ? "warn" : "outline"}
                        className="num shrink-0"
                      >
                        {d < 0 ? `Vencido hace ${-d} d` : d === 0 ? "Hoy" : `En ${d} d`}
                      </Badge>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          <Card className="panel">
            <CardHeader className="flex-row items-center justify-between gap-2 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <MapPin className="size-4 text-primary" /> Estadísticas por sector
              </CardTitle>
              <span className="text-xs text-muted-foreground">
                {data!.sectores.length} sectores · últimos {dias} días
              </span>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[760px] text-sm [&_td]:whitespace-nowrap">
                <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left">Sector</th>
                    <th className="px-3 py-2 text-left">Cambios</th>
                    <th className="px-3 py-2 text-right">Últ. 30 días</th>
                    <th className="px-3 py-2 text-right">Cada cuánto</th>
                    <th className="px-3 py-2 text-right">Dura un tóner</th>
                    <th className="px-3 py-2 text-right">Impresoras</th>
                    <th className="px-3 py-2 text-right">Último cambio</th>
                    <th className="px-4 py-2 text-right">Próximo estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.sectores.map((s) => {
                    const pct = k?.cambios ? Math.round((s.cambios / k.cambios) * 100) : 0;
                    const prox = data!.proximos
                      .filter((p) => p.sector.toLowerCase() === s.sector.toLowerCase())
                      .map((p) => diasHasta(p.proximo))
                      .sort((a, b) => a - b)[0];
                    return (
                      <tr
                        key={s.sector}
                        onClick={() => setSector(sector === s.sector ? null : s.sector)}
                        className={cn(
                          "fila-clic cursor-pointer border-t border-border/50",
                          sector === s.sector && "bg-primary/10",
                        )}
                      >
                        <td className="px-4 py-2">
                          <p className="font-medium">{s.sector}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{s.modelos}</p>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="num w-6 text-right font-semibold">{s.cambios}</span>
                            <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                              <span
                                className="crece-x block h-full rounded-full bg-primary"
                                style={{ width: `${(s.cambios / maxSector) * 100}%` }}
                              />
                            </span>
                            <span className="num text-[11px] text-muted-foreground">{pct}%</span>
                          </div>
                        </td>
                        <td className="num px-3 py-2 text-right">{s.ult30}</td>
                        <td className="num px-3 py-2 text-right text-muted-foreground">
                          {s.cambios > 1 ? `cada ~${Math.round(dias / s.cambios)} d` : "—"}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {s.duracion ? `${s.duracion} días` : "—"}
                        </td>
                        <td className="num px-3 py-2 text-right text-muted-foreground">
                          {s.impresoras || "—"}
                        </td>
                        <td className="num px-3 py-2 text-right text-muted-foreground">
                          {fecha(s.ultimo)}
                        </td>
                        <td className="px-4 py-2 text-right">
                          {prox == null ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : (
                            <Badge
                              variant={prox < 0 ? "crit" : prox <= 7 ? "warn" : "secondary"}
                              className="num"
                            >
                              {prox < 0
                                ? `Vencido hace ${-prox} d`
                                : prox === 0
                                  ? "Hoy"
                                  : `En ${prox} d`}
                            </Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {data!.sectores.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-6 text-center text-sm text-muted-foreground"
                      >
                        Sin cambios en el período.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p className="border-t border-border/50 px-4 py-2 text-[11px] text-muted-foreground">
                «Dura un tóner»: promedio entre que se pone y se retira. «Próximo estimado»: último
                cambio + duración promedio de ese lugar.
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="panel">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Printer className="size-4 text-primary" /> Impresoras que más consumen
                </CardTitle>
              </CardHeader>
              <CardContent className="max-h-[340px] space-y-0.5 overflow-y-auto">
                {data!.impresoras.map((s) => (
                  <FilaRanking
                    key={s.id}
                    titulo={s.nombre}
                    sub={`${s.codigo} · ${s.sector}`}
                    valor={s.cambios}
                    max={maxImp}
                    extra={s.duracion ? `dura ${s.duracion} d` : undefined}
                  />
                ))}
                {data!.impresoras.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Elegí la impresora al registrar los cambios para ver este ranking.
                  </p>
                )}
              </CardContent>
            </Card>
            <Card className="panel">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Users className="size-4 text-primary" /> Quién hace los cambios
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-0.5">
                {data!.tecnicos.map((t) => (
                  <FilaRanking key={t.nombre} titulo={t.nombre} valor={t.cambios} max={maxTec} />
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="panel lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">
                  Por modelo: duración y cuánto alcanza el stock
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left">Modelo</th>
                      <th className="px-3 py-2 text-right">Cambios</th>
                      <th className="px-3 py-2 text-right">Dura</th>
                      <th className="px-3 py-2 text-right">Stock</th>
                      <th className="px-4 py-2 text-right">Alcanza</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data!.modelos.map((m) => {
                      const ritmo = m.cambios / dias;
                      const alcanza = ritmo > 0 ? Math.floor(m.stock / ritmo) : null;
                      return (
                        <tr key={m.id} className="border-t border-border/50">
                          <td className="px-4 py-2 font-medium">{m.nombre}</td>
                          <td className="num px-3 py-2 text-right">{m.cambios}</td>
                          <td className="num px-3 py-2 text-right text-muted-foreground">
                            {m.duracion ? `${m.duracion} d` : "—"}
                          </td>
                          <td
                            className={cn(
                              "num px-3 py-2 text-right",
                              m.stock <= m.stock_minimo && "font-semibold text-crit",
                            )}
                          >
                            {m.stock}
                          </td>
                          <td className="px-4 py-2 text-right">
                            {alcanza == null ? (
                              "—"
                            ) : (
                              <Badge
                                variant={alcanza <= 15 ? "crit" : alcanza <= 30 ? "warn" : "ok"}
                                className="num"
                              >
                                {alcanza === 0 ? "sin stock" : `~${alcanza} días`}
                              </Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="border-t border-border/50 px-4 py-2 text-[11px] text-muted-foreground">
                  «Alcanza»: días que dura el stock al ritmo de cambios del período elegido.
                </p>
              </CardContent>
            </Card>
            <div className="space-y-4">
              <Card className="panel">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Cambios por día de la semana</CardTitle>
                </CardHeader>
                <CardContent>
                  <Barras datos={semana} alto={90} />
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
