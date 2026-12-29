import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Download,
  GitBranch,
  Hand,
  Repeat,
  ShoppingCart,
  Ticket,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { InvitarPush } from "@/components/AvisosDispositivo";
import { describirGuardia } from "@/lib/guardia-proxima";
import { useInstalarApp } from "@/lib/pwa";
import { cn } from "@/lib/utils";
import { Tilde } from "@/components/Vivo";

export type MiDiaData = {
  tickets?: { abiertos: number; vencen_hoy: number; vencidos: number; urgentes: number; sin_tomar?: number } | null;
  guardia_hoy?: string | null;
  mis_guardias?: { id: string; desde: string; hasta: string; operador_nombre: string }[];
  pedidos?: number;
  versiones_pendientes?: number;
  mis_versiones?: number;
  intercambios?: number;
};

/** Resumen personal (tickets, guardias, pendientes). Lo comparten el inicio y los números del menú. */
export function useMiDia() {
  return useQuery({
    queryKey: ["mi_dia"],
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => ((await api.rpc("mi_dia")).data ?? {}) as MiDiaData,
  });
}

type Pendiente = { to: string; search?: Record<string, string>; icon: LucideIcon; texto: string; tono?: "crit" | "warn" | "ok" };

const s = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

function pendientes(data: MiDiaData): Pendiente[] {
  const items: Pendiente[] = [];
  const t = data.tickets;
  if (t) {
    if (!t.abiertos) items.push({ to: "/tareas", icon: Ticket, texto: "No tenés tickets asignados", tono: "ok" });
    else {
      items.push({
        to: "/tareas",
        icon: Ticket,
        texto: `${t.abiertos} ${s(t.abiertos, "ticket asignado", "tickets asignados")} a vos`,
        tono: t.vencidos ? "crit" : t.urgentes || t.vencen_hoy ? "warn" : undefined,
      });
      if (t.vencidos) items.push({ to: "/tareas", icon: AlertTriangle, texto: `${t.vencidos} ${s(t.vencidos, "vencido", "vencidos")}: pasaron su fecha`, tono: "crit" });
      if (t.vencen_hoy) items.push({ to: "/tareas", icon: Timer, texto: `${t.vencen_hoy} ${s(t.vencen_hoy, "vence", "vencen")} hoy`, tono: "warn" });
      if (t.sin_tomar) items.push({ to: "/tareas", icon: Hand, texto: `${t.sin_tomar} sin empezar: tomalos`, tono: "warn" });
    }
  }
  if (data.mis_versiones)
    items.push({ to: "/oficina", search: { tab: "actualizaciones" }, icon: GitBranch, texto: `${data.mis_versiones} ${s(data.mis_versiones, "actualización a tu cargo", "actualizaciones a tu cargo")}`, tono: "warn" });
  else if (data.versiones_pendientes)
    items.push({ to: "/oficina", search: { tab: "actualizaciones" }, icon: GitBranch, texto: `${data.versiones_pendientes} ${s(data.versiones_pendientes, "versión para subir", "versiones para subir")}` });
  if (data.intercambios) items.push({ to: "/guardias", icon: Repeat, texto: `${data.intercambios} ${s(data.intercambios, "intercambio de guardia", "intercambios de guardia")} para aprobar`, tono: "warn" });
  if (data.pedidos) items.push({ to: "/oficina", search: { tab: "insumos" }, icon: ShoppingCart, texto: `${data.pedidos} ${s(data.pedidos, "pedido tuyo", "pedidos tuyos")} en curso` });
  return items;
}

const TONO_FILA: Record<NonNullable<Pendiente["tono"]>, string> = {
  crit: "text-crit",
  warn: "text-[color-mix(in_oklab,var(--warn),var(--foreground)_25%)]",
  ok: "text-ok",
};

/** "Tu día" en el inicio: lo que tenés pendiente y cuándo te toca la guardia. */
export function MiDia() {
  const { profile } = useAuth();
  const { puede, instalar } = useInstalarApp();
  const { data } = useMiDia();
  if (!data) return null;
  const items = pendientes(data);
  const guardias = data.mis_guardias ?? [];
  const proxima = guardias[0] ? describirGuardia(guardias[0].desde, guardias[0].hasta) : null;
  const siguientes = guardias.slice(1, 4);
  const nombre = (profile?.full_name ?? "").split(" ")[0];
  const hoy = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  const destacada = proxima && proxima.dias <= 1;

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-2.5">
        <p className="eyebrow">Tu día</p>
        <span className="text-xs text-muted-foreground first-letter:uppercase">
          {nombre ? `${nombre} · ` : ""}
          {hoy}
        </span>
        {puede && (
          <Button size="sm" variant="outline" className="ml-auto h-7 rounded-full text-xs" onClick={() => void instalar()}>
            <Download className="size-3.5" /> Instalar app
          </Button>
        )}
      </div>
      <div className="grid md:grid-cols-[1fr_minmax(260px,340px)]">
        {items.length === 1 && items[0].tono === "ok" ? (
          <Link to="/tareas" className="group flex items-center gap-4 px-5 py-5 transition-colors hover:bg-primary/5">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-ok/12 text-ok">
              <Tilde circulo className="size-7" />
            </span>
            <span className="min-w-0">
              <span className="block text-lg font-semibold leading-tight tracking-tight">Día despejado</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">No tenés tickets asignados ni nada pendiente.</span>
            </span>
          </Link>
        ) : (
        <ul className="flex flex-col justify-center divide-y divide-border/60">
          {items.map((it) => (
            <li key={it.texto}>
              <Link
                to={it.to}
                search={it.search as never}
                className="fila-clic group flex items-center gap-3 px-4 py-2.5 text-2sm transition-colors hover:bg-primary/5"
              >
                <it.icon className={cn("size-4 shrink-0", it.tono ? TONO_FILA[it.tono] : "text-primary")} />
                <span className={cn("min-w-0 flex-1", it.tono === "crit" && "font-semibold text-crit")}>{it.texto}</span>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </Link>
            </li>
          ))}
        </ul>
        )}

        <Link
          to="/guardias"
          className={cn(
            "flex flex-col gap-2 border-t border-border/70 px-4 py-3 transition-colors hover:bg-primary/5 md:border-l md:border-t-0",
            destacada && "bg-warn/8",
          )}
        >
          <p className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            <CalendarClock className="size-3.5" /> Tus guardias
          </p>
          {proxima ? (
            <>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className={cn("text-lg font-semibold leading-tight", destacada && "text-[color-mix(in_oklab,var(--warn),var(--foreground)_30%)]")}>
                    {proxima.enCurso ? "Estás de guardia" : proxima.dia}
                  </p>
                  <p className="num text-sm text-muted-foreground">{proxima.enCurso ? `hasta las ${proxima.horario.split(" a ")[1]}` : proxima.horario}</p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
                    destacada ? "bg-warn/20 text-[color-mix(in_oklab,var(--warn),var(--foreground)_30%)]" : "bg-primary/12 text-primary",
                  )}
                >
                  {proxima.dias === 1 && !proxima.enCurso ? proxima.fecha : proxima.falta}
                </span>
              </div>
              {siguientes.length > 0 && (
                <ul className="space-y-0.5 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                  {siguientes.map((g) => {
                    const d = describirGuardia(g.desde, g.hasta);
                    return (
                      <li key={g.id} className="flex justify-between gap-2">
                        <span>{d.dia}</span>
                        <span className="num">{d.horario}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            <p className="text-2sm text-muted-foreground">No tenés guardias cargadas en los próximos 60 días.</p>
          )}
        </Link>
      </div>
      <InvitarPush />
    </section>
  );
}
