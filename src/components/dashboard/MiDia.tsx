import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Boxes,
  CalendarClock,
  ClipboardPlus,
  Download,
  GitBranch,
  Hand,
  KeyRound,
  Moon,
  Phone,
  Printer,
  Repeat,
  ScanLine,
  Settings2,
  ShoppingCart,
  Ticket,
  Timer,
  TrendingDown,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";
import { useAuth, type Modulo } from "@/lib/auth";
import { usePreferencias } from "@/lib/preferencias";
import { InvitarPush } from "@/components/AvisosDispositivo";
import { describirGuardia } from "@/lib/guardia-proxima";
import { useInstalarApp } from "@/lib/pwa";
import { cn } from "@/lib/utils";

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
        <ul className="divide-y divide-border/60">
          {items.map((it) => (
            <li key={it.texto}>
              <Link
                to={it.to}
                search={it.search as never}
                className="fila-clic group flex items-center gap-3 px-4 py-2.5 text-[13.5px] transition-colors hover:bg-primary/5"
              >
                <it.icon className={cn("size-4 shrink-0", it.tono ? TONO_FILA[it.tono] : "text-primary")} />
                <span className={cn("min-w-0 flex-1", it.tono === "crit" && "font-semibold text-crit")}>{it.texto}</span>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </Link>
            </li>
          ))}
          {data.guardia_hoy && !proxima?.enCurso && !(proxima && proxima.dias === 0) && (
            <li className="flex items-center gap-3 px-4 py-2.5 text-[13px] text-muted-foreground">
              <Moon className="size-4 shrink-0" /> Guardia de hoy: <span className="font-medium text-foreground">{data.guardia_hoy}</span>
            </li>
          )}
        </ul>

        <Link
          to="/guardias"
          className={cn(
            "flex flex-col gap-2 border-t border-border/70 px-4 py-3 transition-colors hover:bg-primary/5 md:border-l md:border-t-0",
            destacada && "bg-warn/8",
          )}
        >
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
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
            <p className="text-[13px] text-muted-foreground">No tenés guardias cargadas en los próximos 60 días.</p>
          )}
        </Link>
      </div>
      <InvitarPush />
    </section>
  );
}

type Acceso = { id: string; label: string; to: string; search?: Record<string, string>; icon: LucideIcon; modulo: Modulo | null; admin?: boolean };

/** Todo lo que se puede poner como acceso rápido: módulos y acciones directas. */
export const ACCESOS: Acceso[] = [
  { id: "nuevo-ticket", label: "Nuevo ticket", to: "/tareas", search: { nuevo: "1" }, icon: ClipboardPlus, modulo: "tareas" },
  { id: "tickets", label: "Bandeja de tickets", to: "/tareas", icon: Ticket, modulo: "tareas" },
  { id: "rafaga", label: "Escaneo en ráfaga", to: "/inventario", search: { rafaga: "1" }, icon: ScanLine, modulo: "inventario" },
  { id: "activos", label: "Activos IT", to: "/inventario", icon: Boxes, modulo: "inventario" },
  { id: "toners", label: "Tóners", to: "/toners", icon: Printer, modulo: "toners" },
  { id: "consumo", label: "Consumo de tóners", to: "/toners", search: { tab: "consumo" }, icon: TrendingDown, modulo: "toners" },
  { id: "pedido", label: "Pedido de compra", to: "/oficina", search: { tab: "insumos" }, icon: ShoppingCart, modulo: "oficina" },
  { id: "version", label: "Registrar versión", to: "/oficina", search: { tab: "actualizaciones", nueva: "1" }, icon: GitBranch, modulo: "oficina" },
  { id: "telefonos", label: "Teléfonos internos", to: "/oficina", icon: Phone, modulo: "oficina" },
  { id: "guardias", label: "Guardias", to: "/guardias", icon: CalendarClock, modulo: "guardias" },
  { id: "extras", label: "Horas extras", to: "/guardias", search: { tab: "horarios" }, icon: Timer, modulo: "guardias" },
  { id: "instructivos", label: "Instructivos", to: "/instructivos", icon: BookOpen, modulo: "instructivos" },
  { id: "credenciales", label: "Credenciales", to: "/credenciales", icon: KeyRound, modulo: "credenciales" },
  { id: "configuracion", label: "Configuración", to: "/configuracion", icon: Settings2, modulo: null, admin: true },
];
const POR_DEFECTO = ["nuevo-ticket", "tickets", "pedido", "toners", "instructivos", "activos"];

/** Accesos rápidos del inicio, elegidos por cada usuario. */
export function AccesosRapidos() {
  const { can, isAdmin } = useAuth();
  const { prefs, guardar, isLoading } = usePreferencias();
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState<string[]>([]);
  const disponibles = ACCESOS.filter((a) => (a.admin ? isAdmin : !a.modulo || can(a.modulo, "view")));
  const elegidos = (prefs.accesos ?? POR_DEFECTO).map((id) => disponibles.find((a) => a.id === id)).filter((a): a is Acceso => !!a);
  if (isLoading) return null;

  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between">
        <p className="eyebrow">Accesos rápidos</p>
        <button
          type="button"
          className="text-xs text-primary hover:underline"
          onClick={() => {
            setBorrador(elegidos.map((a) => a.id));
            setEditando(true);
          }}
        >
          Personalizar
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {elegidos.map((a) => (
          <Link key={a.id} to={a.to} search={a.search as never} className="panel panel-hover group flex items-center gap-2.5 px-3 py-2.5 text-[13px] font-medium">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-primary transition-transform group-hover:scale-110">
              <a.icon className="size-3.5" />
            </span>
            <span className="min-w-0 truncate">{a.label}</span>
          </Link>
        ))}
      </div>
      <Dialog open={editando} onOpenChange={setEditando}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tus accesos rápidos</DialogTitle>
            <DialogDescription>Elegí hasta 12. Aparecen en el orden en que los marcás.</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-1 sm:grid-cols-2">
            {disponibles.map((a) => {
              const pos = borrador.indexOf(a.id);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setBorrador((b) => (pos >= 0 ? b.filter((x) => x !== a.id) : b.length >= 12 ? b : [...b, a.id]))}
                    className={cn("fila-clic flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[13px]", pos >= 0 ? "border-primary/50 bg-primary/8" : "border-border")}
                  >
                    <a.icon className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate">{a.label}</span>
                    {pos >= 0 && <span className="num grid size-5 place-items-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{pos + 1}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBorrador(POR_DEFECTO)}>
              Restablecer
            </Button>
            <Button
              onClick={async () => {
                const { error } = await guardar({ accesos: borrador });
                if (error) return toast.error(error.message);
                toast.success("Accesos guardados");
                setEditando(false);
              }}
            >
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
