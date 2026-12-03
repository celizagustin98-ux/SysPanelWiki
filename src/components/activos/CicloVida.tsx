import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Archive, Loader2, TrendingDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type ItemCiclo = {
  id: string;
  estado?: string | null;
  fecha_compra?: string | Date | null;
  costo?: number | string | null;
  vida_util_meses?: number | null;
  fecha_baja?: string | Date | null;
  motivo_baja?: string | null;
};

const moneda = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const aFecha = (v?: string | Date | null) => {
  if (!v) return null;
  if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  return new Date(`${String(v).slice(0, 10)}T00:00:00`);
};
const VIDAS = [24, 36, 48, 60, 84, 120];

/**
 * Ciclo de vida del equipo: valor actual (amortización lineal según su vida útil), lo gastado en
 * reparaciones, el costo total y la baja (con fecha y motivo).
 */
export function CicloVida({
  item,
  canEdit,
  onChanged,
}: {
  item: ItemCiclo;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const [bajaAbierta, setBajaAbierta] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [fechaBaja, setFechaBaja] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [guardando, setGuardando] = useState(false);
  const { data: reparaciones = 0 } = useQuery({
    queryKey: ["inventario_reparaciones", "costo", item.id],
    queryFn: async () => {
      const { data } = await api
        .from("inventario_reparaciones")
        .select("costo")
        .eq("inventario_id", item.id);
      return ((data ?? []) as { costo: number | string | null }[]).reduce(
        (s, r) => s + (Number(r.costo) || 0),
        0,
      );
    },
  });

  const costo = Number(item.costo) || 0;
  const compra = aFecha(item.fecha_compra);
  const vida = item.vida_util_meses ?? null;
  const meses = compra ? Math.max(0, (Date.now() - compra.getTime()) / (30.44 * 86_400_000)) : null;
  const usado = vida && meses != null ? Math.min(1, meses / vida) : null;
  const valorActual = usado != null && costo ? costo * (1 - usado) : null;
  const finVida =
    compra && vida
      ? new Date(compra.getFullYear(), compra.getMonth() + vida, compra.getDate())
      : null;
  const quedan = finVida
    ? Math.round((finVida.getTime() - Date.now()) / (30.44 * 86_400_000))
    : null;
  const dadoDeBaja = item.estado === "baja";

  const guardarVida = async (v: string) => {
    const { error } = await api
      .from("inventario")
      .update({ vida_util_meses: v ? Number(v) : null })
      .eq("id", item.id);
    if (error) return toast.error(error.message);
    onChanged();
  };
  const darDeBaja = async () => {
    if (motivo.trim().length < 3) return toast.error("Escribí el motivo de la baja");
    setGuardando(true);
    const { error } = await api
      .from("inventario")
      .update({
        estado: "baja",
        fecha_baja: fechaBaja,
        motivo_baja: motivo.trim(),
        mant_cada_meses: null,
        mant_proximo: null,
      })
      .eq("id", item.id);
    setGuardando(false);
    if (error) return toast.error(error.message);
    toast.success("Equipo dado de baja");
    setBajaAbierta(false);
    onChanged();
  };

  return (
    <section className="rounded-xl border border-border p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="eyebrow flex items-center gap-1.5">
          <TrendingDown className="size-3.5" /> Ciclo de vida y costos
        </p>
        {canEdit && !dadoDeBaja && (
          <button
            type="button"
            className="flex items-center gap-1 text-xs text-destructive hover:underline"
            onClick={() => setBajaAbierta(true)}
          >
            <Archive className="size-3.5" /> Dar de baja
          </button>
        )}
      </div>
      {dadoDeBaja && (
        <p className="mb-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[13px]">
          Dado de baja
          {item.fecha_baja ? ` el ${aFecha(item.fecha_baja)?.toLocaleDateString("es-AR")}` : ""}
          {item.motivo_baja ? `: ${item.motivo_baja}` : ""}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div>
          <dt className="text-[11px] text-muted-foreground">Vida útil</dt>
          <dd>
            {canEdit ? (
              <select
                value={vida ?? ""}
                onChange={(e) => void guardarVida(e.target.value)}
                className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                aria-label="Vida útil"
              >
                <option value="">Sin definir</option>
                {VIDAS.map((v) => (
                  <option key={v} value={v}>
                    {v / 12} años
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-medium">{vida ? `${vida / 12} años` : "—"}</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Fin de vida útil</dt>
          <dd
            className={cn(
              "font-medium",
              quedan != null && quedan <= 6 && "text-warn",
              quedan != null && quedan < 0 && "text-crit",
            )}
          >
            {finVida
              ? `${finVida.toLocaleDateString("es-AR", { month: "short", year: "numeric" })} · ${quedan! < 0 ? `cumplida hace ${-quedan!} meses` : `quedan ${quedan} meses`}`
              : compra
                ? "Definí la vida útil"
                : "Falta la fecha de compra"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Valor actual (estimado)</dt>
          <dd className="font-medium">{valorActual != null ? moneda(valorActual) : "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Gastado en reparaciones</dt>
          <dd className="font-medium">{reparaciones ? moneda(reparaciones) : "—"}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] text-muted-foreground">Costo total (compra + reparaciones)</dt>
          <dd className="font-semibold">
            {costo || reparaciones ? moneda(costo + reparaciones) : "—"}
            {costo > 0 && reparaciones > costo * 0.5 && (
              <span className="ml-2 text-xs font-medium text-warn">
                Las reparaciones superan la mitad de lo que costó: evaluá reemplazarlo.
              </span>
            )}
          </dd>
        </div>
        {usado != null && (
          <div className="col-span-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className={cn(
                  "block h-full rounded-full",
                  usado >= 1 ? "bg-crit" : usado > 0.8 ? "bg-warn" : "bg-primary",
                )}
                style={{ width: `${usado * 100}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {Math.round(usado * 100)}% de su vida útil (amortización lineal).
            </p>
          </div>
        )}
      </dl>

      <Dialog open={bajaAbierta} onOpenChange={(v) => !guardando && setBajaAbierta(v)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dar de baja el equipo</DialogTitle>
            <DialogDescription>
              Sale del inventario activo pero conserva todo su historial. Se quita su plan de
              mantenimiento.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Fecha de baja</Label>
              <Input
                type="date"
                value={fechaBaja}
                onChange={(e) => setFechaBaja(e.target.value)}
                className="[color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Motivo</Label>
              <Textarea
                rows={3}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ej.: placa madre quemada, no conviene repararlo"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBajaAbierta(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={() => void darDeBaja()} disabled={guardando}>
              {guardando ? <Loader2 className="animate-spin" /> : <Archive />} Dar de baja
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
