import { useMemo } from "react";
import { eachDayOfInterval } from "date-fns";
import { Clock3, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { exportarCsv } from "@/components/tabla/Tabla";
import { useHorarios, useHorasExtras } from "./Horarios";
import {
  formatHoras,
  horasDelDia,
  isFeriado,
  isVacacion,
  parseLocal,
  ymd,
  type Guardia,
  type Operario,
} from "./domain";

type Fila = {
  op: Operario;
  diasHorario: number;
  horario: number;
  guardias: number;
  horasGuardia: number;
  extras: number;
  vacaciones: number;
  total: number;
};

/**
 * Horas trabajadas del período (21 → 20) por empleado: su horario semanal en los días hábiles
 * (sin feriados ni vacaciones), las horas de guardia y las horas extras. Se exporta a Excel.
 */
export function HorasPeriodo({
  operarios,
  guardias,
  desde,
  hasta,
  periodo,
}: {
  operarios: Operario[];
  guardias: Guardia[];
  desde: Date;
  hasta: Date;
  periodo: string;
}) {
  const { data: horarios = [] } = useHorarios();
  const { data: extras = [] } = useHorasExtras(desde, hasta);

  const filas = useMemo<Fila[]>(() => {
    const dias = eachDayOfInterval({ start: desde, end: hasta });
    const inicio = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate()).getTime();
    const fin = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate() + 1).getTime();
    return operarios.map((op) => {
      const propias = guardias.filter((g) => g.operador_nombre === op.nombre);
      const vacas = propias.filter(isVacacion);
      const enVacaciones = (d: Date) => {
        const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const b = a + 86_400_000;
        return vacas.some((v) => {
          const s = parseLocal(v.desde)?.getTime() ?? 0;
          const e = parseLocal(v.hasta)?.getTime() ?? 0;
          return s < b && e > a;
        });
      };
      let horario = 0;
      let diasHorario = 0;
      let vacaciones = 0;
      for (const d of dias) {
        const h = horarios.find((x) => x.operario_id === op.id && x.dia === (d.getDay() + 6) % 7);
        if (!h || isFeriado(d)) continue;
        if (enVacaciones(d)) {
          vacaciones++;
          continue;
        }
        horario += horasDelDia(h);
        diasHorario++;
      }
      // Horas de guardia dentro del período (cada guardia recortada a las fechas del período).
      let horasGuardia = 0;
      let cantGuardias = 0;
      for (const g of propias) {
        if (isVacacion(g)) continue;
        const s = Math.max(parseLocal(g.desde)?.getTime() ?? 0, inicio);
        const e = Math.min(parseLocal(g.hasta)?.getTime() ?? 0, fin);
        if (e > s) {
          horasGuardia += (e - s) / 3_600_000;
          cantGuardias++;
        }
      }
      const ex = extras
        .filter(
          (x) => x.operario_id === op.id || (!x.operario_id && x.operador_nombre === op.nombre),
        )
        .reduce((s, x) => s + x.horas, 0);
      return {
        op,
        diasHorario,
        horario,
        guardias: cantGuardias,
        horasGuardia,
        extras: ex,
        vacaciones,
        total: horario + horasGuardia + ex,
      };
    });
  }, [operarios, guardias, horarios, extras, desde, hasta]);

  const exportar = () =>
    exportarCsv(
      `horas-${ymd(desde)}-${ymd(hasta)}`,
      [
        { titulo: "Empleado", valor: (f: Fila) => f.op.nombre },
        { titulo: "Días de horario", valor: (f: Fila) => f.diasHorario },
        { titulo: "Horas de horario", valor: (f: Fila) => f.horario.toFixed(2).replace(".", ",") },
        { titulo: "Guardias", valor: (f: Fila) => f.guardias },
        {
          titulo: "Horas de guardia",
          valor: (f: Fila) => f.horasGuardia.toFixed(2).replace(".", ","),
        },
        { titulo: "Horas extras", valor: (f: Fila) => f.extras.toFixed(2).replace(".", ",") },
        { titulo: "Días de vacaciones", valor: (f: Fila) => f.vacaciones },
        { titulo: "Total horas", valor: (f: Fila) => f.total.toFixed(2).replace(".", ",") },
      ],
      filas,
    );

  const max = Math.max(1, ...filas.map((f) => f.total));
  return (
    <Card className="panel">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Clock3 className="size-4 text-primary" /> Horas trabajadas · {periodo}
        </CardTitle>
        <Button
          size="sm"
          variant="outline"
          className="h-8"
          onClick={exportar}
          disabled={!filas.length}
        >
          <Download className="size-3.5" /> Excel
        </Button>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm [&_td]:whitespace-nowrap">
          <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-2 text-left">Empleado</th>
              <th className="px-3 py-2 text-right">Horario</th>
              <th className="px-3 py-2 text-right">Guardias</th>
              <th className="px-3 py-2 text-right">Extras</th>
              <th className="px-3 py-2 text-right">Vacaciones</th>
              <th className="px-4 py-2 text-left">Total</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.op.nombre} className="border-t border-border/50">
                <td className="px-4 py-2 font-medium">{f.op.nombre}</td>
                <td className="num px-3 py-2 text-right">
                  {formatHoras(f.horario)}{" "}
                  <span className="text-[11px] text-muted-foreground">({f.diasHorario} d)</span>
                </td>
                <td className="num px-3 py-2 text-right">
                  {formatHoras(f.horasGuardia)}{" "}
                  <span className="text-[11px] text-muted-foreground">({f.guardias})</span>
                </td>
                <td className="num px-3 py-2 text-right">{formatHoras(f.extras)}</td>
                <td className="num px-3 py-2 text-right text-muted-foreground">
                  {f.vacaciones ? `${f.vacaciones} d` : "—"}
                </td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="num w-20 font-semibold">{formatHoras(f.total)}</span>
                    <span className="h-1.5 w-28 overflow-hidden rounded-full bg-muted">
                      <span
                        className="crece-x block h-full rounded-full bg-primary"
                        style={{ width: `${(f.total / max) * 100}%` }}
                      />
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-border/50 px-4 py-2 text-[11px] text-muted-foreground">
          Horario: el horario semanal de cada uno en los días del período, sin feriados ni días de
          vacaciones. Guardias: horas de cada guardia dentro del período. Extras: las cargadas en el
          período.
        </p>
      </CardContent>
    </Card>
  );
}
