import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Boxes,
  BriefcaseBusiness,
  CalendarClock,
  LayoutDashboard,
  LogOut,
  UserRound,
  ChevronLeft,
  Printer,
  ScanLine,
  Settings2,
  ShieldCheck,
  Ticket,
  CircleHelp,
} from "lucide-react";
import { MenuCuenta } from "@/components/MenuCuenta";
import { temaDeRuta } from "@/lib/guia";
import { BrandLockup, BrandMark } from "@/components/brand/BrandMark";
import { Button } from "@/components/ui/button";
import { Notificaciones } from "@/components/Notificaciones";
import { useMiDia } from "@/components/dashboard/MiDia";
import { describirGuardia } from "@/lib/guardia-proxima";
import { Bienvenida } from "@/components/Bienvenida";
import { EscanerQR } from "@/components/activos/EscanerQR";
import { useRoles } from "@/lib/roles";
import { leerQr, marcarQrDesbloqueado } from "@/lib/qr";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api/client";
import { getMarca } from "@/lib/brand";
import { useAuth, type Modulo } from "@/lib/auth";
import { BotonTema, Odometro } from "@/components/Vivo";
import { cn } from "@/lib/utils";

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  modulo: Modulo | null;
  adminOnly: boolean;
  group: "principal" | "operacion" | "admin" | "cuenta";
  hint: string;
};

export const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, modulo: null, adminOnly: false, group: "principal", hint: "Resumen operativo" },
  { to: "/oficina", label: "Oficina", icon: BriefcaseBusiness, modulo: "oficina", adminOnly: false, group: "principal", hint: "Internos y teléfonos" },
  { to: "/tareas", label: "Tickets", icon: Ticket, modulo: "tareas", adminOnly: false, group: "operacion", hint: "Mesa de ayuda" },
  { to: "/inventario", label: "Activos IT", icon: Boxes, modulo: "inventario", adminOnly: false, group: "operacion", hint: "Equipos, QR y reparaciones" },
  { to: "/toners", label: "Tóners", icon: Printer, modulo: "toners", adminOnly: false, group: "operacion", hint: "Stock y pedidos" },
  { to: "/guardias", label: "Guardias / Horarios", icon: CalendarClock, modulo: "guardias", adminOnly: false, group: "operacion", hint: "Turnos, horarios y horas extras" },
  { to: "/instructivos", label: "Instructivos", icon: BookOpen, modulo: "instructivos", adminOnly: false, group: "operacion", hint: "Procedimientos" },
  { to: "/credenciales", label: "Credenciales", icon: ShieldCheck, modulo: "credenciales", adminOnly: false, group: "operacion", hint: "Accesos cifrados" },
  { to: "/configuracion", label: "Configuración", icon: Settings2, modulo: null, adminOnly: true, group: "admin", hint: "Usuarios, roles, auditoría y sistema" },
  { to: "/perfil", label: "Mi perfil", icon: UserRound, modulo: null, adminOnly: false, group: "cuenta", hint: "Tus datos, foto, contraseña y avisos" },
  { to: "/ayuda", label: "Centro de ayuda", icon: CircleHelp, modulo: null, adminOnly: false, group: "cuenta", hint: "Cómo se usa cada módulo" },
];

const GROUP_LABEL: Record<NavItem["group"], string> = {
  principal: "General",
  operacion: "Operación",
  admin: "Administración",
  cuenta: "Cuenta",
};

const ROLE_LABEL: Record<string, string> = {
  administrador: "Administrador",
  tecnico: "Técnico",
  consulta: "Consulta",
};

// "1" = menú contraído: solo íconos.
const COLLAPSE_KEY = "syswiki.sidebar.collapsed";

function useVisibleNav() {
  const { isAdmin, can } = useAuth();
  return NAV.filter(
    (item) =>
      (!item.adminOnly || isAdmin || (item.to === "/configuracion" && can("auditoria", "view"))) &&
      (!item.modulo || can(item.modulo, "view")),
  );
}

function initialsOf(text: string) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Tablet (o ventana angosta): el menú expandido se superpone al contenido en lugar de empujarlo. */
function useMenuSuperpuesto() {
  const consulta = "(max-width: 1279px)";
  const [si, setSi] = useState(() => typeof window !== "undefined" && window.matchMedia(consulta).matches);
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const cambio = () => setSi(mq.matches);
    cambio();
    mq.addEventListener("change", cambio);
    return () => mq.removeEventListener("change", cambio);
  }, []);
  return si;
}

function useServerStatus() {
  return useQuery({
    queryKey: ["system-health"],
    queryFn: () => api.system.health(),
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
}

type MarcaMenu = { texto: string; tono: "crit" | "warn" | "info"; titulo: string };

/** Números del menú: tickets asignados (rojo si hay vencidos) y punto en Guardias si te toca hoy o mañana. */
function useMarcasMenu(): Record<string, MarcaMenu | undefined> {
  const { data } = useMiDia();
  const marcas: Record<string, MarcaMenu | undefined> = {};
  const t = data?.tickets;
  if (t?.abiertos)
    marcas["/tareas"] = {
      texto: t.abiertos > 99 ? "99+" : String(t.abiertos),
      tono: t.vencidos ? "crit" : t.sin_tomar || t.vencen_hoy ? "warn" : "info",
      titulo: `${t.abiertos} asignados a vos${t.vencidos ? ` · ${t.vencidos} vencidos` : ""}${t.sin_tomar ? ` · ${t.sin_tomar} sin empezar` : ""}`,
    };
  const g = data?.mis_guardias?.[0];
  if (g) {
    const d = describirGuardia(g.desde, g.hasta);
    if (d.enCurso || d.dias <= 1) marcas["/guardias"] = { texto: "", tono: "warn", titulo: d.enCurso ? "Estás de guardia" : `Guardia: ${d.falta.toLowerCase()}` };
  }
  return marcas;
}

const TONO_MARCA = { crit: "bg-crit text-background", warn: "bg-warn text-background", info: "bg-primary text-primary-foreground" } as const;

function MarcaNav({ marca, mini }: { marca?: MarcaMenu; mini?: boolean }) {
  if (!marca) return null;
  if (!marca.texto || mini)
    return (
      <span
        title={marca.titulo}
        className={cn("size-2 shrink-0 rounded-full", TONO_MARCA[marca.tono].split(" ")[0], mini ? "absolute right-1.5 top-1.5 ring-2 ring-sidebar" : "ml-auto")}
      />
    );
  return (
    <span title={marca.titulo} className={cn("num ml-auto grid min-w-[20px] place-items-center rounded-full px-1.5 text-2xs font-bold leading-[18px]", TONO_MARCA[marca.tono])}>
      {marca.texto}
    </span>
  );
}

export function AppShell() {
  const { profile, role, signOut, user } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const nav = useVisibleNav();
  const marcas = useMarcasMenu();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const superpuesto = useMenuSuperpuesto();
  // En tablet arranca contraído siempre: abierto taparía el contenido.
  const [abiertoTablet, setAbiertoTablet] = useState(false);
  const [escaner, setEscaner] = useState(false);
  const contenidoRef = useRef<HTMLDivElement>(null);
  const { data: roles = [] } = useRoles();
  const alEscanear = (texto: string) => {
    setEscaner(false);
    const leido = leerQr(texto);
    if (!leido) return toast.error(`Ese QR no es una etiqueta de ${getMarca().nombre}`);
    // Escaneado desde adentro del sistema: la sesión ya está verificada.
    marcarQrDesbloqueado();
    if (leido.codigo) void navigate({ to: "/q/$codigo", params: { codigo: leido.codigo } });
    else void navigate({ to: "/inventario", search: { item: leido.id } });
  };
  const status = useServerStatus();

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* almacenamiento no disponible */
    }
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        alternarMenu.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const groups = (["principal", "operacion", "admin", "cuenta"] as const)
    .map((group) => ({ group, items: nav.filter((item) => item.group === group) }))
    .filter((entry) => entry.items.length > 0);

  const current = NAV.find((item) => pathname.startsWith(item.to));
  const displayName = profile?.full_name || user?.email || "";
  const initials = initialsOf(displayName) || "?";

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/auth", replace: true });
  };

  const online = status.data?.ok && status.data.database !== false;

  const mini = superpuesto ? !abiertoTablet : collapsed;
  const alternarMenu = useRef(() => {});
  alternarMenu.current = () => (superpuesto ? setAbiertoTablet((v) => !v) : setCollapsed((v) => !v));

  // En tablet el menú se cierra solo al elegir un módulo.
  useEffect(() => {
    setAbiertoTablet(false);
  }, [pathname, superpuesto]);

  // Al cambiar de módulo el contenido vuelve arriba (el menú queda fijo).
  useEffect(() => {
    contenidoRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // La barra de arriba muestra el nombre del módulo recién cuando el título ya no se ve (no se repite).
  const [bajado, setBajado] = useState(false);

  // En el celular la fila de módulos se corre hasta dejar a la vista el actual.
  const navMovil = useRef<HTMLElement>(null);
  useEffect(() => {
    const fila = navMovil.current;
    const el = fila?.querySelector<HTMLElement>('[data-active="true"]');
    if (fila && el) fila.scrollTo({ left: el.offsetLeft - (fila.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [pathname]);

  // Fondo del ítem activo: se mide y se desliza de un módulo al otro.
  const navRef = useRef<HTMLElement>(null);
  const [pildora, setPildora] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const medir = () => {
      const el = nav.querySelector<HTMLElement>('[data-active="true"]');
      setPildora(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [pathname, mini, nav.length]);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-[var(--av)] w-full max-w-[100vw] overflow-hidden bg-background md:bg-sidebar">
        {/* El botón redondo del borde contrae o expande el menú (Ctrl B). */}
        {superpuesto && !mini && (
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setAbiertoTablet(false)}
            className="fixed inset-0 z-40 hidden bg-black/30 backdrop-blur-[1px] animate-in fade-in md:block"
          />
        )}
        {/* En tablet el lugar que ocupa el menú es siempre el angosto: abierto se superpone y el contenido no se reacomoda. */}
        <div className={cn("group/menu relative hidden h-[var(--av)] shrink-0 md:block", superpuesto && "z-50 w-[68px]")}>
          <aside
            className={cn(
              "menu-lateral flex h-[var(--av)] flex-col overflow-hidden whitespace-nowrap bg-sidebar text-sidebar-foreground transition-[width,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
              mini ? "w-[68px]" : "w-[248px]",
              superpuesto && "absolute inset-y-0 left-0",
              superpuesto && !mini && "shadow-2xl",
            )}
          >
            <div className={cn("flex h-14 shrink-0 items-center gap-2 px-4", mini && "justify-center px-0")}>
              {mini ? <BrandMark /> : <div className="aparece-tarde min-w-0"><BrandLockup /></div>}
            </div>

            <nav
              ref={navRef}
              className={cn(
                "relative mt-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                mini && "px-2.5",
              )}
            >
              {pildora && <span aria-hidden className="nav-pildora" style={{ transform: `translate(${pildora.x}px, ${pildora.y}px)`, width: pildora.w, height: pildora.h }} />}
              {groups.map(({ group, items }) => (
                <div key={group} className="flex flex-col gap-0.5">
                  <p
                    className={cn(
                      "mb-1 truncate px-2.5 text-2xs font-medium text-sidebar-mute",
                      mini ? "sr-only" : "aparece-tarde",
                    )}
                  >
                    {GROUP_LABEL[group]}
                  </p>
                  {items.map((item) => {
                    const active = pathname.startsWith(item.to);
                    return (
                      <SidebarTooltip key={item.to} label={item.label} enabled={mini}>
                        <Link
                          to={item.to}
                          data-active={active}
                          className={cn(
                            "ops-nav-item",
                            active
                              ? "font-semibold text-sidebar-accent-foreground"
                              : "text-sidebar-mute hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground",
                            mini && "relative justify-center px-0",
                          )}
                        >
                          <item.icon
                            className={cn("size-[17px] shrink-0", "text-current")}
                          />
                          <span className={cn("min-w-0 truncate", mini ? "sr-only" : "aparece-tarde")}>{item.label}</span>
                          <MarcaNav marca={marcas[item.to]} mini={mini} />
                        </Link>
                      </SidebarTooltip>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className={cn("shrink-0 p-2.5", mini && "px-2")}>
              <div
                className={cn("flex items-center gap-2.5 rounded-xl bg-sidebar-foreground/10 p-2 ring-1 ring-sidebar-foreground/10", mini && "flex-col bg-transparent p-0 ring-0")}
                title={online ? `En línea${status.data?.version ? ` · ${status.data.version}` : ""}` : "Sin conexión con el servidor"}
              >
                <MenuCuenta lado={mini ? "right" : "top"} alinear="start">
                  <button
                    type="button"
                    aria-label="Mi cuenta: perfil, configuración, ayuda y salir"
                    className={cn("group flex min-w-0 items-center gap-2.5 rounded-md text-left", !mini && "flex-1")}
                  >
                    <span className="relative grid size-8 shrink-0 place-items-center rounded-md bg-gradient-to-br from-sidebar-primary/35 to-sidebar-primary/10 font-mono text-2xs font-semibold text-sidebar-primary ring-1 ring-sidebar-primary/25 transition group-hover:ring-sidebar-primary/60">
                      {profile?.avatar_url ? (
                        <img src={profile.avatar_url} alt="" className="size-full rounded-md object-cover" />
                      ) : (
                        initials
                      )}
                      <span
                        className="led absolute -bottom-0.5 -right-0.5 ring-2 ring-sidebar"
                        data-tone={status.isLoading ? undefined : online ? "ok" : "crit"}
                        data-pulse={!!online}
                      />
                    </span>
                    {!mini && (
                      <span className="aparece-tarde min-w-0 flex-1">
                        <span className="block truncate text-2sm font-medium text-sidebar-foreground group-hover:text-sidebar-primary">{displayName}</span>
                        <span className="block text-2xs leading-snug text-sidebar-mute">
                          {roles.find((r) => r.clave === role)?.nombre ?? ROLE_LABEL[role ?? ""] ?? "—"} · {status.isLoading ? "verificando…" : online ? "en línea" : "sin conexión"}
                        </span>
                      </span>
                    )}
                  </button>
                </MenuCuenta>
                <div className={cn("flex shrink-0 gap-0.5", mini && "flex-col items-center")}>
                  <SidebarIconButton label="Cerrar sesión" onClick={handleSignOut} icon={<LogOut />} className="hover:bg-crit/10 hover:text-crit" />
                </div>
              </div>
            </div>
          </aside>
          <button
            type="button"
            onClick={() => alternarMenu.current()}
            aria-label={mini ? "Expandir menú" : "Contraer menú"}
            title={mini ? "Expandir menú (Ctrl B)" : "Contraer menú (Ctrl B)"}
            className={cn(
              "absolute top-[17px] z-50 grid size-6 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-[left,color,border-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-primary/50 hover:text-primary",
              mini ? "left-[56px]" : "left-[236px]",
            )}
          >
            <ChevronLeft className={cn("size-3.5 transition-transform duration-300", mini && "rotate-180")} />
          </button>
        </div>

        {/* La "hoja": el contenido apoyado sobre el color del menú. */}
        <div
          ref={contenidoRef}
          id="contenido"
          onScroll={(e) => setBajado(e.currentTarget.scrollTop > 72)}
          className="flex h-[var(--av)] min-w-0 max-w-full flex-1 flex-col overflow-y-auto overflow-x-clip bg-background md:rounded-l-[1.375rem] md:shadow-[var(--shadow-hoja)]"
        >
          {/* Para teclado y lectores de pantalla: saltea el menú y va directo al contenido. */}
          <a
            href="#contenido-principal"
            className="sr-only rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100]"
          >
            Saltar al contenido
          </a>
          {/* Barra superior escritorio */}
          <header className={cn("sticky top-0 z-30 hidden h-14 shrink-0 items-center gap-4 border-b px-6 transition-colors duration-200 md:flex lg:px-7", bajado ? "border-border bg-background/90 backdrop-blur-md" : "border-transparent bg-background")}>
            <button
              type="button"
              tabIndex={bajado ? 0 : -1}
              aria-hidden={!bajado}
              onClick={() => contenidoRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
              title="Volver arriba"
              className={cn("min-w-0 truncate text-sm font-semibold tracking-tight transition-[opacity,transform] duration-300", bajado ? "opacity-100" : "pointer-events-none translate-y-2 opacity-0")}
            >
              {current?.label}
            </button>
            <div className="ml-auto flex items-center gap-2">
              <LiveClock />
              <BotonTema />
              <button
                type="button"
                onClick={() => setEscaner(true)}
                title="Escanear QR de un equipo"
                aria-label="Escanear QR de un equipo"
                className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ScanLine className="size-[18px]" />
              </button>
              <Notificaciones />
            </div>
          </header>

          {/* Encabezado móvil */}
          <header className="sticky top-0 z-30 menu-lateral bg-sidebar text-sidebar-foreground shadow-md md:hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2.5">
              <BrandLockup subtitle={current?.label} />
              <div className="flex shrink-0 items-center gap-0.5">
                <BotonTema />
                <Button size="icon" variant="ghost" className="size-9" onClick={() => setEscaner(true)} aria-label="Escanear QR">
                  <ScanLine className="size-4" />
                </Button>
                <Notificaciones />
                <MenuCuenta>
                  <button
                    type="button"
                    aria-label="Mi cuenta: perfil, configuración, ayuda y salir"
                    className="grid size-9 place-items-center rounded-md hover:bg-muted"
                  >
                    {profile?.avatar_url ? (
                      <img src={profile.avatar_url} alt="" className="size-7 rounded-full object-cover" />
                    ) : (
                      <span className="grid size-7 place-items-center rounded-full bg-primary/12 font-mono text-2xs font-semibold text-primary">
                        {initials}
                      </span>
                    )}
                  </button>
                </MenuCuenta>
              </div>
            </div>
            <nav ref={navMovil} className="flex gap-1 overflow-x-auto overscroll-x-contain px-3 pb-2.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {nav.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  data-active={pathname.startsWith(item.to)}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                    pathname.startsWith(item.to)
                      ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                      : "text-sidebar-mute hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground",
                  )}
                >
                  <item.icon className="size-3.5" />
                  {item.label}
                  <MarcaNav marca={marcas[item.to]} />
                </Link>
              ))}
            </nav>
          </header>

          <main id="contenido-principal" tabIndex={-1} className="page-content min-w-0 flex-1 overflow-x-clip px-3 py-3.5 outline-none sm:px-4 md:px-6 md:pb-8 md:pt-1 lg:px-7">
            {/* El cambio de pantalla lo anima el navegador (View Transitions); sin soporte, cambia directo. */}
            <div key={pathname} className="pantalla">
              <Outlet />
            </div>
          </main>
        </div>

        <Bienvenida />
        <EscanerQR open={escaner} onOpenChange={setEscaner} onResult={alEscanear} />

      </div>
    </TooltipProvider>
  );
}

function SidebarTooltip({ label, enabled, children }: { label: string; enabled: boolean; children: ReactNode }) {
  if (!enabled) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function SidebarIconButton({
  label,
  icon,
  onClick,
  className,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          className={cn(
            "grid size-8 place-items-center rounded-md text-sidebar-mute transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground [&_svg]:size-4",
            className,
          )}
        >
          {icon}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000 * 15);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="mr-1 hidden items-baseline gap-2 lg:flex">
      <Odometro className="num text-sm font-semibold" valor={now.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} />
      <span className="text-xs text-muted-foreground first-letter:uppercase">
        {now.toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" })}
      </span>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
  children,
  eyebrow,
}: {
  title: ReactNode;
  description?: string;
  action?: ReactNode;
  children?: ReactNode;
  eyebrow?: string;
}) {
  const right = action ?? children;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // En el propio Centro de ayuda no hace falta el botón.
  const tema = pathname.startsWith("/ayuda") ? null : temaDeRuta(pathname);
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3.5 sm:flex-[1_1_20rem]">
        <div className="min-w-0 space-y-0.5">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="flex items-center gap-1.5 text-2xl font-bold tracking-[-0.03em] sm:text-[1.75rem]">
            {title}
            {tema && (
              <Link
                to="/ayuda"
                search={{ tema }}
                aria-label="Ayuda de esta pantalla"
                title="Ayuda de esta pantalla"
                className="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
              >
                <CircleHelp className="size-4" />
              </Link>
            )}
          </h1>
          {description ? (
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
        </div>
      </div>
      {right ? <div className="responsive-actions w-full min-w-0 sm:w-auto sm:max-w-full">{right}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="empty-state panel bg-grid">
      {icon ? (
        <div className="mb-3 grid size-11 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-xs">
          {icon}
        </div>
      ) : null}
      <p className="text-sm font-semibold tracking-tight">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-2sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
