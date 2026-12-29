import type { CSSProperties, ReactNode } from "react";
import { Odometro } from "@/components/Vivo";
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
      {/* Las líneas son el fondo que se ve entre celdas: siempre cierran, aunque cambie la cantidad por fila. */}
      <div
        className="grid grid-cols-2 gap-px bg-border [&>*:last-child:nth-child(odd)]:col-span-2 md:grid-cols-[repeat(var(--n),minmax(0,1fr))] md:[&>*:last-child:nth-child(odd)]:col-span-1"
        style={{ "--n": celdas.length } as CSSProperties}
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
                  "mt-0.5 text-[1.75rem] font-bold leading-tight tracking-[-0.04em]",
                  c.tono === "crit" && "text-crit",
                  c.tono === "warn" && "text-[color-mix(in_oklab,var(--warn),var(--foreground)_20%)]",
                )}
              >
                {typeof c.valor === "number" || (typeof c.valor === "string" && /^[\d.,/%\s]+$/.test(c.valor)) ? <Odometro valor={c.valor} /> : c.valor}
              </p>
              {c.detalle ? <p className="text-xs leading-snug text-muted-foreground">{c.detalle}</p> : null}
            </>
          );
          return c.onClick ? (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              aria-pressed={c.activo}
              className={cn("bg-card px-4 py-3.5 text-left transition-colors hover:bg-accent", c.activo && "bg-accent shadow-[inset_0_-2px_0_var(--primary)]")}
            >
              {contenido}
            </button>
          ) : (
            <div key={c.label} className="bg-card px-4 py-3.5">
              {contenido}
            </div>
          );
        })}
      </div>
    </section>
  );
}
