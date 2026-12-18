import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Celda = {
  label: string;
  valor: ReactNode;
  detalle?: ReactNode;
  tono?: "ok" | "warn" | "crit" | "info" | "neutral";
  /** Si la celda filtra la lista: al tocarla se aplica (o se quita) el filtro. */
  onClick?: () => void;
  activo?: boolean;
};

/** Franja de números del módulo: una sola fila compacta, igual en todo el sistema (como «El área hoy» del inicio). */
export function FranjaNumeros({ celdas, className }: { celdas: Celda[]; className?: string }) {
  return (
    <section className={cn("panel overflow-hidden", className)}>
      <div
        className="grid divide-border/60 [&>*:not(:last-child)]:border-r [&>*]:border-border/60"
        style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${celdas.length > 4 ? 150 : 170}px, 1fr))` }}
      >
        {celdas.map((c) => {
          const contenido = (
            <>
              <p className="flex items-center gap-1.5 text-xs leading-snug text-muted-foreground">
                {c.tono && c.tono !== "neutral" && <span className="led" data-tone={c.tono} data-pulse={c.tono === "crit"} />}
                {c.label}
              </p>
              <p
                className={cn(
                  "num mt-0.5 text-2xl font-semibold tracking-tight",
                  c.tono === "crit" && "text-crit",
                  c.tono === "warn" && "text-[color-mix(in_oklab,var(--warn),var(--foreground)_20%)]",
                )}
              >
                {c.valor}
              </p>
              {c.detalle ? <p className="text-[11.5px] leading-snug text-muted-foreground">{c.detalle}</p> : null}
            </>
          );
          return c.onClick ? (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              aria-pressed={c.activo}
              className={cn("px-4 py-3 text-left transition-colors hover:bg-primary/5", c.activo && "bg-primary/8 shadow-[inset_0_-2px_0_var(--primary)]")}
            >
              {contenido}
            </button>
          ) : (
            <div key={c.label} className="px-4 py-3">
              {contenido}
            </div>
          );
        })}
      </div>
    </section>
  );
}
