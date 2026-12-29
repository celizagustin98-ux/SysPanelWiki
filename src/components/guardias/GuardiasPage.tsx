import { useQuery, useQueryClient, queryOptions } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  addDays,
  eachDayOfInterval,
  format,
  parseISO,
  startOfDay,
} from "date-fns";
import { es } from "date-fns/locale";
import {
  AlertTriangle,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  FileDown,
  Lock,
  LockOpen,
  Palmtree,
  Timer,
  UserRound,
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api/client";
import { abrirPdfLiquidacion } from "@/lib/guardia-liquidacion-pdf";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { CopiarPlanilla, IntercambiosPendientes, PedirIntercambio } from "./Agilidad";
import {
  type Guardia,
  type Operario,
  type OperarioRow,
  SEED_OPERARIOS,
  colorForIndex,
  coversNight,
  formatHoras,
  getPeriodContaining,
  hhmm,
  isFeriado,
  isVacacion,
  nightEndIso,
  nightStartIso,
  normalizeName,
  parseLocal,
  periodLabel,
  removeNightFromGuardia,
  resumirExtras,
  shiftPeriod,
  weekdayLetter,
  ymd,
} from "@/components/guardias/domain";
import { OperariosDialog } from "@/components/guardias/dialogs";
import { HorarioSemanal, HorasExtras, useHorasExtras } from "@/components/guardias/Horarios";
import { HorasPeriodo } from "@/components/guardias/HorasPeriodo";
import { useFeriados } from "@/lib/feriados";

function asText(v: unknown, fallback = "") {
  if (v == null) return fallback;
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString();
  if (typeof v === "object" && v && "toISOString" in v && typeof (v as any).toISOString === "function") {
    try {
      return (v as any).toISOString();
    } catch {
      /* fallthrough */
    }
  }
  return fallback;
}

/** Guardias cargadas (la usa también la precarga del menú). */
export const consultaGuardias = queryOptions({
  queryKey: ["guardias"],
  queryFn: async () => {
    const { data, error } = await api.from("guardias").select("*").order("desde");
    if (error) throw error;
    return ((data ?? []) as any[]).map((g) => ({
      ...g,
      operador_nombre: asText(g.operador_nombre),
      desde: asText(g.desde),
      hasta: asText(g.hasta),
      notas: g.notas == null ? null : asText(g.notas),
    })) as Guardia[];
  },
});

export function GuardiasPage() {
  const { puedeEscribir, isAdmin } = useAuth();
  const puedeEditarModulo = puedeEscribir("guardias");
  const qc = useQueryClient();
  const [period, setPeriod] = useState(() => getPeriodContaining(new Date()));
  const { data: feriadosDb } = useFeriados();
  const [cellDialog, setCellDialog] = useState<null | { op: Operario; day: Date }>(null);
  const [pdfOpen, setPdfOpen] = useState(false);
  // Pestaña inicial desde la URL (?tab=horarios), por ejemplo desde los accesos rápidos.
  const [tab, setTab] = useState<"planilla" | "horarios" | "liquidacion">(() => {
    const t = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab");
    return t === "horarios" || t === "liquidacion" ? t : "planilla";
  });
  const [pdfTitulo, setPdfTitulo] = useState("Liquidación de guardias y horas extras");
  const [busy, setBusy] = useState(false);

  const { data: cerrados = [] } = useQuery({
    queryKey: ["guardia_periodos_cerrados"],
    queryFn: async () => {
      const { data } = await api.rpc("periodos_guardias_cerrados");
      return (data ?? []) as { desde: string; hasta: string; cerrado_por_nombre: string | null; cerrado_at: string }[];
    },
  });
  const cierre = cerrados.find((c) => c.desde === ymd(period.desde)) ?? null;
  const canWrite = puedeEditarModulo && !cierre;
  const [confirmarCierre, setConfirmarCierre] = useState<null | "cerrar" | "reabrir">(null);

  const days = useMemo(
    () => eachDayOfInterval({ start: period.desde, end: period.hasta }),
    [period.desde, period.hasta],
  );

  const { data: operarioRows = [], isLoading: loadingOps } = useQuery({
    queryKey: ["guardia_operarios"],
    queryFn: async () => {
      const { data, error } = await api
        .from("guardia_operarios")
        .select("id, nombre, code, activo, orden, user_id")
        .order("orden");
      if (error) {
        return SEED_OPERARIOS.map((s, i) => ({
          id: `seed-${i}`,
          nombre: s.nombre,
          code: s.code,
          activo: true,
          orden: s.orden,
        })) as OperarioRow[];
      }
      let rows = ((data ?? []) as any[]).map((r, i) => ({
        id: asText(r.id, `tmp-${i}`),
        nombre: asText(r.nombre).trim(),
        code: asText(r.code, "?").trim() || "?",
        activo: r.activo !== false,
        orden: Number(r.orden) || 0,
        user_id: r.user_id ?? null,
      })) as OperarioRow[];
      if (rows.length === 0) {
        await api.from("guardia_operarios").insert(
          SEED_OPERARIOS.map((s) => ({
            nombre: s.nombre,
            code: s.code,
            activo: true,
            orden: s.orden,
          })),
        );
        const again = await api
          .from("guardia_operarios")
          .select("id, nombre, code, activo, orden, user_id")
          .order("orden");
        rows = ((again.data ?? []) as any[]).map((r, i) => ({
          id: asText(r.id, `tmp-${i}`),
          nombre: asText(r.nombre).trim(),
          code: asText(r.code, "?").trim() || "?",
          activo: r.activo !== false,
          orden: Number(r.orden) || 0,
        user_id: r.user_id ?? null,
        })) as OperarioRow[];
      }
      return rows.filter((r) => r.nombre);
    },
  });

  const operarios: Operario[] = useMemo(() => {
    return operarioRows
      .filter((r) => r.activo)
      .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre))
      .map((r, i) => ({
        id: r.id,
        nombre: asText(r.nombre),
        code: asText(r.code, "?"),
        color: colorForIndex(i),
      }));
  }, [operarioRows]);

  const { data: guardias = [], isLoading } = useQuery({ ...consultaGuardias });

  const periodGuardias = useMemo(() => {
    const a = startOfDay(period.desde).getTime();
    const b = addDays(startOfDay(period.hasta), 1).getTime();
    return guardias.filter((g) => {
      const s = parseLocal(g.desde)?.getTime() ?? new Date(g.desde).getTime();
      const e = parseLocal(g.hasta)?.getTime() ?? new Date(g.hasta).getTime();
      if (Number.isNaN(s) || Number.isNaN(e)) return false;
      return s < b && e > a;
    });
  }, [guardias, period.desde, period.hasta]);

  const assignmentByDay = useMemo(() => {
    const map = new Map<string, Guardia>();
    for (const day of days) {
      const hit = periodGuardias.find((g) => coversNight(g, day) && !isVacacion(g));
      if (hit) map.set(ymd(day), hit);
    }
    return map;
  }, [days, periodGuardias]);

  const vacacionesByDayName = useMemo(() => {
    const set = new Set<string>();
    for (const day of days) {
      for (const g of periodGuardias) {
        if (isVacacion(g) && coversNight(g, day)) {
          set.add(`${normalizeName(g.operador_nombre)}|${ymd(day)}`);
        }
      }
    }
    return set;
  }, [days, periodGuardias]);

  const now = new Date();
  const actual = periodGuardias.find((g) => {
    const s = parseLocal(g.desde) ?? new Date(g.desde);
    const e = parseLocal(g.hasta) ?? new Date(g.hasta);
    return s <= now && e >= now && !isVacacion(g);
  });
  // Fuera del turno (por ejemplo de día) se muestra quién entra después, en lugar de alarmar con «Sin cobertura».
  const proxima = actual
    ? undefined
    : periodGuardias
        .filter((g) => !isVacacion(g) && (parseLocal(g.desde) ?? new Date(g.desde)) > now)
        .sort((a, b) => (parseLocal(a.desde) ?? new Date(a.desde)).getTime() - (parseLocal(b.desde) ?? new Date(b.desde)).getTime())[0];
  const cuandoEmpieza = (desde: string) => {
    const d = parseLocal(desde) ?? parseISO(desde);
    const hoy = format(now, "yyyy-MM-dd") === format(d, "yyyy-MM-dd");
    const manana = format(new Date(now.getTime() + 86_400_000), "yyyy-MM-dd") === format(d, "yyyy-MM-dd");
    return `entra ${hoy ? "hoy" : manana ? "mañana" : format(d, "EEE dd/MM", { locale: es })} a las ${format(d, "HH:mm")}`;
  };

  const huecos = useMemo(
    () => days.filter((d) => !assignmentByDay.has(ymd(d))),
    [days, assignmentByDay],
  );

  const liquidacion = useMemo(() => {
    return operarios.map((op) => {
      let normales = 0;
      let feriados = 0;
      for (const day of days) {
        const g = assignmentByDay.get(ymd(day));
        if (!g) continue;
        if (normalizeName(g.operador_nombre) !== normalizeName(op.nombre)) continue;
        if (isFeriado(day)) feriados += 1;
        else normales += 1;
      }
      return { ...op, normales, feriados, total: normales + feriados };
    });
  }, [days, assignmentByDay, operarios, feriadosDb]);

  const { data: extras = [] } = useHorasExtras(period.desde, period.hasta);
  const resumenExtras = useMemo(() => resumirExtras(extras, operarios), [extras, operarios]);
  const totExtras = resumenExtras.reduce((s, r) => ({ horas: s.horas + r.total, cargas: s.cargas + r.cantidad }), { horas: 0, cargas: 0 });

  const vacacionesResumen = useMemo(() => {
    return operarios
      .map((op) => {
        const diasVac = days.filter((d) =>
          vacacionesByDayName.has(`${normalizeName(op.nombre)}|${ymd(d)}`),
        );
        if (diasVac.length === 0) return null;
        const labels = diasVac.map((d) => format(d, "dd/MM"));
        return {
          ...op,
          cantidad: diasVac.length,
          dias: labels,
          desde: diasVac[0],
          hasta: diasVac[diasVac.length - 1],
        };
      })
      .filter(Boolean) as Array<
      Operario & { cantidad: number; dias: string[]; desde: Date; hasta: Date }
    >;
  }, [operarios, days, vacacionesByDayName]);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["guardias"] });
    await qc.refetchQueries({ queryKey: ["guardias"] });
  };
  const refreshOps = async () => {
    await qc.invalidateQueries({ queryKey: ["guardia_operarios"] });
    await qc.refetchQueries({ queryKey: ["guardia_operarios"] });
  };

  function cellFor(
    op: Operario,
    day: Date,
  ): { kind: "empty" | "code" | "F" | "V"; label: string } {
    const key = `${normalizeName(op.nombre)}|${ymd(day)}`;
    if (vacacionesByDayName.has(key)) return { kind: "V", label: "V" };
    const g = assignmentByDay.get(ymd(day));
    if (!g) return { kind: "empty", label: "" };
    if (normalizeName(g.operador_nombre) !== normalizeName(op.nombre)) {
      return { kind: "empty", label: "" };
    }
    if (isFeriado(day)) return { kind: "F", label: "F" };
    return { kind: "code", label: op.code };
  }

  async function assignCell(op: Operario, day: Date, mode: "guardia" | "vacacion" | "quitar") {
    setBusy(true);
    try {
      const existing = assignmentByDay.get(ymd(day));
      const vacKey = `${normalizeName(op.nombre)}|${ymd(day)}`;
      const hasVac = vacacionesByDayName.has(vacKey);

      if (hasVac) {
        const vacG = periodGuardias.find(
          (g) =>
            isVacacion(g) &&
            coversNight(g, day) &&
            normalizeName(g.operador_nombre) === normalizeName(op.nombre),
        );
        if (vacG) await removeNightFromGuardia(vacG, day);
      }

      if (mode === "quitar") {
        if (existing && normalizeName(existing.operador_nombre) === normalizeName(op.nombre)) {
          await removeNightFromGuardia(existing, day);
        }
        toast.success("Celda liberada");
        await refresh();
        setCellDialog(null);
        return;
      }

      if (existing && normalizeName(existing.operador_nombre) !== normalizeName(op.nombre)) {
        await removeNightFromGuardia(existing, day);
      } else if (
        existing &&
        normalizeName(existing.operador_nombre) === normalizeName(op.nombre) &&
        mode === "guardia"
      ) {
        toast.message("Ya estaba asignado");
        setCellDialog(null);
        return;
      }

      const payload = {
        operador_nombre: op.nombre,
        desde: nightStartIso(day),
        hasta: nightEndIso(day),
        notas: mode === "vacacion" ? "vacaciones" : "Guardia 1 noche",
      };
      const { error } = await api.from("guardias").insert(payload);
      if (error) throw new Error(error.message);
      toast.success(mode === "vacacion" ? "Vacaciones cargadas" : "Guardia asignada");
      await refresh();
      setCellDialog(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setBusy(false);
    }
  }

  async function cambiarCierre(accion: "cerrar" | "reabrir") {
    setBusy(true);
    try {
      const { error } =
        accion === "cerrar"
          ? await api.rpc("cerrar_periodo_guardias", {
              _desde: ymd(period.desde),
              _hasta: ymd(period.hasta),
              _resumen: {
                guardias: liquidacion.map((r) => ({ code: r.code, nombre: r.nombre, normales: r.normales, feriados: r.feriados, total: r.total })),
                horas_extras: resumenExtras.filter((r) => r.total > 0).map((r) => ({ nombre: r.operario.nombre, cargas: r.cantidad, horas: r.total })),
              },
            })
          : await api.rpc("reabrir_periodo_guardias", { _desde: ymd(period.desde) });
      if (error) throw error;
      toast.success(accion === "cerrar" ? "Período cerrado" : "Período reabierto");
      await qc.invalidateQueries({ queryKey: ["guardia_periodos_cerrados"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar");
    } finally {
      setBusy(false);
      setConfirmarCierre(null);
    }
  }

  function exportPdf() {
    abrirPdfLiquidacion({
      periodoLabel: periodLabel(period.desde, period.hasta),
      desde: format(period.desde, "dd/MM/yyyy"),
      hasta: format(period.hasta, "dd/MM/yyyy"),
      titulo: pdfTitulo,
      cierre: cierre
        ? `Período cerrado el ${new Date(cierre.cerrado_at).toLocaleDateString("es-AR")}${cierre.cerrado_por_nombre ? ` por ${cierre.cerrado_por_nombre}` : ""}`
        : undefined,
      filas: liquidacion.map((r) => ({
        code: r.code,
        nombre: r.nombre,
        normales: r.normales,
        feriados: r.feriados,
        total: r.total,
      })),
      extras: {
        filas: resumenExtras
          .filter((r) => r.total > 0)
          .map((r) => ({ code: r.operario.code, nombre: r.operario.nombre, cantidad: r.cantidad, total: r.total })),
        detalle: extras.map((e) => ({
          fecha: e.fecha.split("-").reverse().join("/"),
          nombre: e.operador_nombre,
          horario: `${hhmm(e.desde)} – ${hhmm(e.hasta)}`,
          horas: e.horas,
          motivo: e.motivo ?? "",
        })),
      },
    });
    setPdfOpen(false);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Guardias / Horarios"
        description="Guardias nocturnas, horarios, horas extras y liquidación (21→20)."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => setPeriod((p) => shiftPeriod(p, -1))}
              aria-label="Período anterior"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <div className="min-w-[10rem] text-center">
              <p className="text-sm font-semibold">{periodLabel(period.desde, period.hasta)}</p>
              <p className="text-2xs text-muted-foreground">
                {format(period.desde, "dd/MM")} → {format(period.hasta, "dd/MM/yyyy")}
              </p>
            </div>
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => setPeriod((p) => shiftPeriod(p, 1))}
              aria-label="Período siguiente"
            >
              <ChevronRight className="size-4" />
            </Button>
            <OperariosDialog rows={operarioRows} onDone={refreshOps} />
          </div>
        }
      />

      <div className="flex w-fit flex-wrap gap-1 rounded-xl border border-border bg-card p-1 shadow-xs">
        {(
          [
            ["planilla", "Planilla de guardias", CalendarRange],
            ["horarios", "Horarios y horas extras", Clock],
            ["liquidacion", "Liquidación", ClipboardList],
          ] as const
        ).map(([k, label, Icono]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={cn(
              "inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-2sm font-medium transition-colors",
              tab === k ? "bg-primary/12 text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icono className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {cierre && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-ok/35 bg-ok/8 px-3 py-2 text-sm">
          <Lock className="size-4 text-ok" />
          <span>
            <strong>Período cerrado.</strong> Las guardias y horas extras de {periodLabel(period.desde, period.hasta)} quedan como se liquidaron.
            {isAdmin ? " Para corregir algo, reabrilo desde Liquidación." : " Para corregir algo, pedile a un administrador que lo reabra."}
          </span>
        </div>
      )}

      {tab === "horarios" && (
        <div className="space-y-4">
          <HorarioSemanal operarios={operarios} canWrite={puedeEditarModulo} />
          <HorasExtras operarios={operarios} desde={period.desde} hasta={period.hasta} periodo={periodLabel(period.desde, period.hasta)} canWrite={canWrite} />
          <HorasPeriodo operarios={operarios} guardias={periodGuardias} desde={period.desde} hasta={period.hasta} periodo={periodLabel(period.desde, period.hasta)} />
        </div>
      )}

      {tab === "planilla" && (
      <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 stagger">
        <div className="kpi-cell">
          <p className="kpi-label flex items-center gap-2">
            <span className="led" data-tone={actual ? "ok" : proxima ? "info" : "crit"} data-pulse={!!actual || !proxima} />
            {actual ? "De guardia ahora" : proxima ? "Próxima guardia" : "De guardia ahora"}
          </p>
          <p className="mt-2 text-lg font-semibold leading-snug tracking-tight">{actual?.operador_nombre ?? proxima?.operador_nombre ?? "Sin cobertura cargada"}</p>
          <p className="num mt-0.5 text-xs text-muted-foreground">
            {actual
              ? `hasta ${format(parseLocal(actual.hasta) ?? parseISO(actual.hasta), "EEE dd/MM HH:mm", { locale: es })}`
              : proxima
                ? cuandoEmpieza(proxima.desde)
                : "No hay turnos próximos en la planilla"}
          </p>
        </div>
        <div className="kpi-cell">
          <p className="kpi-label flex items-center gap-2">
            <span className="led" data-tone={huecos.length ? "warn" : "ok"} />
            Cobertura del período
          </p>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="num text-lg font-semibold">
              {days.length - huecos.length}/{days.length}
            </span>
            <span className="text-xs text-muted-foreground">
              {huecos.length === 0 ? "días cubiertos · completa" : `${huecos.length} día${huecos.length === 1 ? "" : "s"} sin asignar`}
            </span>
          </p>
          <div className="meter mt-2" style={{ ["--meter" as string]: huecos.length ? "var(--warn)" : "var(--ok)" }}>
            <span style={{ width: `${days.length ? ((days.length - huecos.length) / days.length) * 100 : 0}%` }} />
          </div>
        </div>
        <Card className="panel sm:col-span-2 xl:col-span-1">
          <CardContent className="flex flex-wrap items-center gap-2 p-4">
            <span className="eyebrow w-full">Referencia</span>
            {operarios.map((o) => (
              <span
                key={o.code + o.nombre}
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-semibold",
                  o.color,
                )}
              >
                {o.code}{" "}
                <span className="font-normal opacity-90">
                  {asText(o.nombre).split(" ").pop()}
                </span>
              </span>
            ))}
            <span className="inline-flex items-center rounded border border-crit/40 bg-crit px-1.5 py-0.5 text-xs font-semibold text-background">
              F Feriado
            </span>
            <span className="inline-flex items-center rounded border border-ok/40 bg-ok px-1.5 py-0.5 text-xs font-semibold text-background">
              V Vacaciones
            </span>
          </CardContent>
        </Card>
      </div>

      <IntercambiosPendientes operarios={operarios} onAplicar={(op, dia) => assignCell(op, dia, "guardia")} />

      <Card className="panel overflow-hidden">
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
            <CalendarRange className="size-4 text-primary" />
            Planilla {periodLabel(period.desde, period.hasta)}
            {canWrite && (
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                · clic en celda para asignar o quitar
              </span>
            )}
            {canWrite && huecos.length > 0 && (
              <span className="ml-auto">
                <CopiarPlanilla dias={days} guardias={guardias} onDone={refresh} />
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-muted/40">
                  <th className="sticky left-0 z-10 border-b border-r border-border bg-muted px-3 py-2 text-left text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    Operario
                  </th>
                  {days.map((d) => {
                    const fer = isFeriado(d);
                    const finde = d.getDay() === 0 || d.getDay() === 6;
                    const hoy = ymd(d) === ymd(new Date());
                    return (
                      <th
                        key={ymd(d)}
                        className={cn(
                          "min-w-[2.4rem] border-b border-border px-0.5 py-1.5 text-center font-medium",
                          d.getDay() === 1 && "border-l-2 border-l-border",
                          finde && "bg-muted/70",
                          fer && "bg-crit/12 text-crit",
                          hoy && "bg-primary text-primary-foreground",
                        )}
                        title={`${format(d, "EEEE dd/MM", { locale: es })}${fer ? " · feriado" : ""}${finde ? " · fin de semana" : ""}`}
                      >
                        <div className={cn("text-2xs", hoy ? "text-primary-foreground/80" : "text-muted-foreground")}>
                          {hoy ? "HOY" : weekdayLetter(d)}
                        </div>
                        <div className="num">{format(d, "d/M")}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {operarios.length === 0 && !loadingOps && (
                  <tr>
                    <td
                      colSpan={days.length + 1}
                      className="border border-border p-4 text-muted-foreground"
                    >
                      No hay empleados. Usá Cargar Empleado para el plantel.
                    </td>
                  </tr>
                )}
                {operarios.map((op) => (
                  <tr key={op.id ?? op.nombre} className="group/row">
                    <td className="sticky left-0 z-10 whitespace-nowrap border-b border-r border-border bg-card px-3 py-1.5 font-medium group-hover/row:bg-accent">
                      <span className="flex items-center gap-2">
                        <span className={cn("grid size-6 place-items-center rounded-md border text-2xs font-bold", op.color)}>{op.code}</span>
                        {op.nombre}
                      </span>
                    </td>
                    {days.map((d) => {
                      const cell = cellFor(op, d);
                      return (
                        <td
                          key={ymd(d)}
                          className={cn(
                            "group/cell border-b border-border/70 p-0.5 text-center transition-colors group-hover/row:bg-accent/30",
                            d.getDay() === 1 && "border-l-2 border-l-border",
                            (d.getDay() === 0 || d.getDay() === 6) && "bg-muted/40",
                            isFeriado(d) && "bg-crit/7",
                            ymd(d) === ymd(new Date()) && "bg-primary/10",
                            canWrite && "cursor-pointer hover:!bg-accent",
                          )}
                          title={`${op.nombre} · ${format(d, "EEEE d/M", { locale: es })}`}
                          onClick={() => {
                            if (!canWrite) return;
                            setCellDialog({ op, day: d });
                          }}
                        >
                          {cell.kind === "empty" && canWrite && (
                            <span className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground/0 transition-colors group-hover/cell:text-muted-foreground">
                              +
                            </span>
                          )}
                          {cell.kind !== "empty" && (
                            <span
                              className={cn(
                                "inline-flex size-7 min-w-7 items-center justify-center rounded-md border text-xs font-extrabold shadow-sm transition-transform group-hover/cell:scale-110",
                                cell.kind === "code" && op.color,
                                cell.kind === "F" && "border-crit/35 bg-crit text-background",
                                cell.kind === "V" && "border-ok/35 bg-ok text-background",
                              )}
                            >
                              {cell.label}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {operarios.length > 0 && (
                  <tr>
                    <td className="sticky left-0 z-10 border-r border-border bg-muted px-3 py-1.5 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Cobertura
                    </td>
                    {days.map((d) => {
                      const cubierto = assignmentByDay.has(ymd(d));
                      return (
                        <td
                          key={ymd(d)}
                          className={cn("bg-muted/50 py-1.5 text-center", d.getDay() === 1 && "border-l-2 border-l-border")}
                          title={cubierto ? "Cubierto" : "Sin asignar"}
                        >
                          {cubierto ? (
                            <span className="text-2xs font-bold text-ok">✓</span>
                          ) : (
                            <span className="inline-grid size-4 place-items-center rounded-full bg-crit text-2xs font-bold text-background">!</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {isLoading && <div className="skeleton m-4 h-24" />}
        </CardContent>
      </Card>

        <Card className="panel">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Palmtree className="size-4 text-ok" />
              Vacaciones del período
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {vacacionesResumen.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nadie tiene vacaciones cargadas en este período.
              </p>
            )}
            {vacacionesResumen.map((v) => (
              <div
                key={v.code + v.nombre}
                className="flex items-start gap-3 rounded-lg border border-ok/30 bg-ok/9 px-3 py-2.5 text-sm"
              >
                <span
                  className={cn(
                    "mt-0.5 inline-flex size-7 items-center justify-center rounded-md border text-xs font-extrabold",
                    v.color,
                  )}
                >
                  {v.code}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{v.nombre}</p>
                    <Badge variant="secondary" className="tabular-nums">
                      {v.cantidad} día{v.cantidad === 1 ? "" : "s"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-2xs text-muted-foreground">
                    {format(v.desde, "dd/MM")} → {format(v.hasta, "dd/MM")}
                    {v.dias.length <= 8
                      ? ` · ${v.dias.join(", ")}`
                      : ` · ${v.dias.slice(0, 6).join(", ")}…`}
                  </p>
                </div>
                <span className="inline-flex items-center rounded border border-ok/35 bg-ok px-1.5 py-0.5 text-2xs font-bold text-background">
                  V
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </>
      )}

      {tab === "liquidacion" && (
      <div className="space-y-3">
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="text-sm font-semibold">Liquidación {periodLabel(period.desde, period.hasta)}</p>
          <p className="text-xs text-muted-foreground">
            {format(period.desde, "dd/MM/yyyy")} → {format(period.hasta, "dd/MM/yyyy")} · guardias y horas extras en un solo documento
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cierre ? (
            <>
              <Badge variant="ok" className="gap-1">
                <Lock className="size-3" /> Cerrado el {new Date(cierre.cerrado_at).toLocaleDateString("es-AR")}
                {cierre.cerrado_por_nombre ? ` por ${cierre.cerrado_por_nombre}` : ""}
              </Badge>
              {isAdmin && (
                <Button type="button" variant="outline" onClick={() => setConfirmarCierre("reabrir")} disabled={busy}>
                  <LockOpen className="size-4" /> Reabrir
                </Button>
              )}
            </>
          ) : (
            puedeEditarModulo && (
              <Button type="button" variant="outline" onClick={() => setConfirmarCierre("cerrar")} disabled={busy}>
                <Lock className="size-4" /> Cerrar período
              </Button>
            )
          )}
          <Button type="button" onClick={() => setPdfOpen(true)}>
            <FileDown className="size-4" /> Exportar PDF
          </Button>
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <Card className="panel">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ClipboardList className="size-4 text-primary" />
              Guardias del período
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Operario</TableHead>
                  <TableHead className="text-right">Normales</TableHead>
                  <TableHead className="text-right">Feriados</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {liquidacion.map((row) => (
                  <TableRow key={row.code + row.nombre}>
                    <TableCell>
                      <span
                        className={cn(
                          "mr-2 inline-flex h-5 min-w-5 items-center justify-center whitespace-nowrap rounded border px-0.5 text-2xs font-bold",
                          row.color,
                        )}
                      >
                        {row.code}
                      </span>
                      {row.nombre}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">{row.normales}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium text-crit ">
                      {row.feriados}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {row.total}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="panel">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Timer className="size-4 text-primary" />
              Horas extras del período
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empleado</TableHead>
                  <TableHead className="text-right">Cargas</TableHead>
                  <TableHead className="text-right">Total horas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resumenExtras.map((r) => (
                  <TableRow key={r.operario.code + r.operario.nombre}>
                    <TableCell>
                      <span className={cn("mr-2 inline-flex h-5 min-w-5 items-center justify-center whitespace-nowrap rounded border px-0.5 text-2xs font-bold", r.operario.color || "border-border bg-muted")}>
                        {r.operario.code}
                      </span>
                      {r.operario.nombre}
                    </TableCell>
                    <TableCell className="num text-right text-muted-foreground">{r.cantidad}</TableCell>
                    <TableCell className="num text-right font-medium">{formatHoras(r.total)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/40 font-semibold">
                  <TableCell>Totales</TableCell>
                  <TableCell className="num text-right">{totExtras.cargas}</TableCell>
                  <TableCell className="num text-right">{formatHoras(totExtras.horas)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <Button type="button" variant="link" size="sm" className="mt-1 h-auto px-0 text-xs" onClick={() => setTab("horarios")}>
              Cargar o revisar el detalle en Horarios y horas extras →
            </Button>
          </CardContent>
        </Card>
      </div>
      </div>
      )}

      <AlertDialog open={!!confirmarCierre} onOpenChange={(o) => !o && setConfirmarCierre(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmarCierre === "reabrir" ? "Reabrir el período" : "Cerrar el período"} {periodLabel(period.desde, period.hasta)}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmarCierre === "reabrir"
                ? "Se van a poder volver a cargar, editar y borrar guardias y horas extras de este período. La reapertura queda registrada en Auditoría."
                : `Después de cerrarlo nadie va a poder cambiar las guardias ni las horas extras del ${format(period.desde, "dd/MM")} al ${format(period.hasta, "dd/MM/yyyy")}. Solo un administrador lo puede reabrir.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void cambiarCierre(confirmarCierre!)}>
              {confirmarCierre === "reabrir" ? "Reabrir" : "Cerrar período"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={pdfOpen} onOpenChange={setPdfOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Exportar liquidación PDF</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label>Título del documento</Label>
              <Input value={pdfTitulo} onChange={(e) => setPdfTitulo(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPdfOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={exportPdf}>
              <FileDown className="size-4" /> Generar PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cellDialog} onOpenChange={(o) => !o && setCellDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cargar guardia</DialogTitle>
          </DialogHeader>
          {cellDialog && (() => {
            const actualCelda = cellFor(cellDialog.op, cellDialog.day);
            const fer = isFeriado(cellDialog.day);
            const finde = cellDialog.day.getDay() === 0 || cellDialog.day.getDay() === 6;
            return (
              <div className="space-y-4">
                <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
                  <span className={cn("grid size-10 place-items-center rounded-lg border text-sm font-bold", cellDialog.op.color)}>
                    {cellDialog.op.code}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{cellDialog.op.nombre}</p>
                    <p className="text-xs text-muted-foreground first-letter:uppercase">
                      {format(cellDialog.day, "EEEE d 'de' MMMM", { locale: es })} · 20:00 → 08:00
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {fer && <Badge variant="crit">Feriado</Badge>}
                    {finde && <Badge variant="info">Fin de semana</Badge>}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Estado actual:{" "}
                  <strong className="text-foreground">
                    {actualCelda.kind === "empty" ? "sin asignar" : actualCelda.kind === "V" ? "vacaciones" : `guardia (${actualCelda.label})`}
                  </strong>
                </p>
                <div className="grid gap-2">
                  <OpcionCelda
                    disabled={busy}
                    onClick={() => void assignCell(cellDialog.op, cellDialog.day, "guardia")}
                    icon={<CalendarRange className="size-4" />}
                    titulo={`Asignar guardia${fer ? " (se liquida como feriado)" : ""}`}
                    detalle={`${cellDialog.op.nombre} queda de guardia esa noche.`}
                    tono="primary"
                  />
                  <OpcionCelda
                    disabled={busy}
                    onClick={() => void assignCell(cellDialog.op, cellDialog.day, "vacacion")}
                    icon={<UserRound className="size-4" />}
                    titulo="Marcar vacaciones"
                    detalle="No cuenta como guardia ni en la liquidación."
                    tono="ok"
                  />
                  <OpcionCelda
                    disabled={busy || actualCelda.kind === "empty"}
                    onClick={() => void assignCell(cellDialog.op, cellDialog.day, "quitar")}
                    icon={<AlertTriangle className="size-4" />}
                    titulo="Quitar de esta celda"
                    detalle="La noche queda sin asignar."
                    tono="crit"
                  />
                </div>
                {actualCelda.kind === "code" && (
                  <PedirIntercambio de={cellDialog.op.nombre} dia={cellDialog.day} operarios={operarios} onListo={() => setCellDialog(null)} />
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function OpcionCelda({
  icon,
  titulo,
  detalle,
  tono,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  titulo: string;
  detalle: string;
  tono: "primary" | "ok" | "crit";
  disabled?: boolean;
  onClick: () => void;
}) {
  const color = { primary: "bg-primary/12 text-primary", ok: "bg-ok/12 text-ok", crit: "bg-crit/12 text-crit" }[tono];
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl border border-border p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 disabled:pointer-events-none disabled:opacity-45"
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", color)}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{titulo}</span>
        <span className="block text-xs text-muted-foreground">{detalle}</span>
      </span>
    </button>
  );
}
