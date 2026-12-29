import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { BrandLockup } from "@/components/brand/BrandMark";
import { marcarBienvenida } from "@/components/Bienvenida";
import { marcarQrDesbloqueado, olvidarQrDesbloqueo } from "@/lib/qr";
import { Button } from "@/components/ui/button";
import { InputClave } from "@/components/InputClave";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { EscenaHora, cieloOscuro, escenaForzada } from "@/components/brand/EscenaHora";
import type { EstadoSala } from "@/components/brand/SalaServidores";
import { Descifrado, Odometro, Tilde } from "@/components/Vivo";
import { quieto } from "@/lib/movimiento";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string; vista?: string } => ({
    ...(typeof s.redirect === "string" ? { redirect: s.redirect } : {}),
    // ?vista=1 muestra el ingreso aunque haya sesión (para revisar la pantalla sin cerrarla).
    ...(s.vista ? { vista: String(s.vista) } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Acceso · Nodara" },
      { name: "description", content: "Acceso al centro de operaciones del Área de Sistemas." },
    ],
  }),
  component: AuthPage,
});

const horaDe = (d: Date) => d.getHours() + d.getMinutes() / 60;

/**
 * Hora que muestra la escena. Va con el reloj, salvo que se arrastre el sol o la luna (al soltar vuelve
 * suave a la hora real).
 */
function useHoraEscena() {
  const [now, setNow] = useState<Date | null>(null);
  const [fija, setFija] = useState<number | null>(null);
  const [mirando, setMirando] = useState<number | null>(null);
  const raf = useRef(0);
  const actual = useRef<number | null>(null);
  useEffect(() => {
    setNow(new Date());
    setFija(escenaForzada());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => {
      window.clearInterval(id);
      cancelAnimationFrame(raf.current);
    };
  }, []);
  const base = fija ?? (now ? horaDe(now) : null);
  const ver = (h: number | null) => {
    actual.current = h;
    setMirando(h);
  };
  const soltar = () => {
    const desde = actual.current;
    if (desde === null || base === null || quieto()) return ver(null);
    // Vuelve por el camino más corto del día.
    const dif = ((base - desde + 36) % 24) - 12;
    const t0 = performance.now();
    const paso = (t: number) => {
      const p = Math.min(1, (t - t0) / 1100);
      if (p >= 1) return ver(null);
      ver((desde + dif * (1 - Math.pow(1 - p, 4)) + 24) % 24);
      raf.current = requestAnimationFrame(paso);
    };
    raf.current = requestAnimationFrame(paso);
  };
  const arrastrar = (h: number) => {
    cancelAnimationFrame(raf.current);
    ver(h);
  };
  return { now, hora: mirando ?? base, mirando, arrastrar, soltar };
}

function AuthPage() {
  const { session, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const { redirect, vista } = Route.useSearch();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const escena = useHoraEscena();
  const [pulso, setPulso] = useState(0);
  // Mientras se ve la salida (tilde y círculo de color) todavía no se cambia de pantalla.
  const [saliendo, setSaliendo] = useState<{ x: number; y: number } | null>(null);
  const [retenido, setRetenido] = useState(false);

  const [intento, setIntento] = useState<EstadoSala>("normal");
  const aviso = useRef(0);
  useEffect(() => () => window.clearTimeout(aviso.current), []);

  const ingresar = async (usuario: string, clave: string) => {
    window.clearTimeout(aviso.current);
    setIntento("verificando");
    if (!quieto()) setRetenido(true);
    const r = await signIn(usuario, clave);
    setIntento(r.error ? "error" : "listo");
    if (r.error) aviso.current = window.setTimeout(() => setIntento("normal"), 1600);
    if (quieto()) return r;
    if (r.error) {
      setRetenido(false);
      return r;
    }
    const b = document.getElementById("boton-ingresar")?.getBoundingClientRect();
    setSaliendo(b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    window.setTimeout(() => setRetenido(false), 850);
    return r;
  };

  const medido = useRef(false);
  const health = useQuery({
    queryKey: ["system-health"],
    queryFn: async () => {
      // La primera consulta compite con la carga de la página: no sirve para medir la respuesta.
      if (!medido.current) await api.system.health();
      medido.current = true;
      const t0 = performance.now();
      const r = await api.system.health();
      return { ...r, demora: Math.round(performance.now() - t0) };
    },
    refetchInterval: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (!session || vista || retenido) return;
    // Solo rutas internas: evita redirecciones a otros sitios.
    const destino = redirect && redirect.startsWith("/") && !redirect.startsWith("//") && !redirect.startsWith("/auth") ? redirect : "/dashboard";
    navigate({ href: destino, replace: true });
  }, [session, navigate, redirect, vista, retenido]);

  const setupRequired = !!health.data?.setupRequired;
  const signupEnabled = !!health.data?.signupEnabled;

  useEffect(() => {
    if (setupRequired) setMode("signup");
  }, [setupRequired]);

  const online = !!health.data?.ok && !health.isError;
  const caido = health.isError || (!!health.data && !online);
  // Hasta saber la hora de la computadora se muestra el cielo de noche (igual en el servidor y en el navegador).
  const hora = escena.hora ?? 22;
  const oscuro = cieloOscuro(hora);

  return (
    <div className={cn("relative flex min-h-[var(--av)] flex-col overflow-hidden bg-background text-foreground", oscuro ? "dark" : "claro")}>
      <EscenaHora hora={hora} pulso={pulso} estado={intento === "normal" && caido ? "caido" : intento} onArrastrar={escena.arrastrar} onSoltar={escena.soltar} />

      <header className="pointer-events-none relative flex [&>*]:pointer-events-auto items-center justify-between gap-3 px-5 py-3 sm:px-8 sm:py-4">
        <div id="marca-ingreso" className="[--muted-foreground:var(--foreground)]">
          <BrandLockup tone="default" />
        </div>
        <span
          className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-card/95 px-3 text-xs text-foreground"
          title={health.data?.version ?? undefined}
        >
          <span className="led" data-tone={health.data ? (online ? "ok" : "crit") : health.isError ? "crit" : undefined} data-pulse={online} />
          {health.data ? (online ? (health.data.maintenance ? "En mantenimiento" : "En línea") : "Sin respuesta") : health.isError ? "Sin respuesta" : "Conectando…"}
          {online && health.data && (
            <span className="num text-muted-foreground" title="Lo que tarda en responder el servidor">
              {health.data.demora} ms
            </span>
          )}
        </span>
      </header>

      <main className="pointer-events-none relative mx-auto grid w-full max-w-[92rem] flex-1 content-center items-center gap-4 px-5 pb-[calc(max(5.25rem,16vh)+0.75rem)] sm:gap-6 sm:px-8 sm:pb-[calc(clamp(6.5rem,20vh,16rem)+2rem)] lg:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-12 xl:px-14">
        <Reloj now={escena.now} mirando={escena.mirando} />

        <div
          id="tarjeta-ingreso"
          className="tarjeta-luz entra pointer-events-auto mx-auto w-full max-w-md rounded-3xl border border-border bg-card/96 p-5 shadow-[0_30px_80px_-30px_rgb(5_10_30/60%)] sm:p-7 lg:justify-self-end lg:[@media(max-height:760px)]:-mb-24"
          style={{ "--i": 3 } as CSSProperties}
          onPointerMove={seguirLuz}
          onKeyDown={(e) => e.key.length === 1 && setPulso((p) => p + 1)}
        >
          {mode === "login" ? <LoginForm onSubmit={ingresar} listo={!!saliendo} /> : <SignupForm setupRequired={setupRequired} onSubmit={signUp} />}

          {!setupRequired && signupEnabled && (
            <p className="mt-6 text-center text-xs text-muted-foreground">
              {mode === "login" ? "¿No tenés cuenta? " : "¿Ya tenés cuenta? "}
              <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
                {mode === "login" ? "Crear cuenta" : "Ingresar"}
              </button>
            </p>
          )}

          <p className="mt-4 flex items-center gap-2 border-t border-border pt-3.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0" /> Uso interno · cada ingreso queda registrado
          </p>
        </div>
      </main>

      {saliendo && <div className="ingreso-sale" style={{ "--bx": `${saliendo.x}px`, "--by": `${saliendo.y}px` } as CSSProperties} />}
    </div>
  );
}

/** El brillo del borde de la tarjeta sigue al mouse. */
function seguirLuz(e: PointerEvent<HTMLDivElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--cx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--cy", `${e.clientY - r.top}px`);
}

/** Reloj gigante: los números ruedan, y la línea de abajo se llena con los segundos. */
function Reloj({ now, mirando }: { now: Date | null; mirando: number | null }) {
  const h = mirando !== null ? Math.floor(mirando) : (now?.getHours() ?? 12);
  const m = mirando !== null ? Math.floor((mirando % 1) * 60) : (now?.getMinutes() ?? 0);
  const s = now?.getSeconds() ?? 0;
  const saludo = h < 6 ? "Buenas noches" : h < 13 ? "Buen día" : h < 20 ? "Buenas tardes" : "Buenas noches";
  const dos = (n: number) => String(n).padStart(2, "0");
  return (
    <section className="mx-auto w-fit text-center lg:mx-0 lg:text-left" suppressHydrationWarning>
      <p className="entra text-xl font-semibold tracking-tight sm:text-2xl">
        <span id="saludo-ingreso">{now ? <Descifrado texto={saludo} /> : "\u00a0"}</span>
      </p>
      <div id="reloj-ingreso">
      <p
        className={cn("entra my-1 flex justify-center text-[clamp(5.25rem,25vw,9rem)] font-bold leading-[1.06] tracking-[-0.055em] transition-opacity duration-500 lg:justify-start lg:text-[clamp(8rem,min(18.5vw,36vh),19rem)]", !now && "opacity-0")}
        style={{ "--i": 1 } as CSSProperties}
      >
        {now && (
          <>
            <Odometro valor={dos(h)} />
            <span aria-hidden className="reloj-dos-puntos mx-[0.02em] -mt-[0.07em] text-primary">
              :
            </span>
            <Odometro valor={dos(m)} />
          </>
        )}
      </p>
      <div className="entra" style={{ "--i": 2 } as CSSProperties}>
        <div className="h-1 overflow-hidden rounded-full bg-foreground/15" aria-hidden>
          <div className="h-full origin-left rounded-full bg-primary transition-transform duration-1000 ease-linear" style={{ transform: `scaleX(${s / 59})`, transitionDuration: s === 0 ? "300ms" : undefined }} />
        </div>
        <p className="mt-3 flex items-baseline justify-between gap-4 text-base font-medium sm:text-lg">
          <span className="first-letter:uppercase">
            {mirando !== null ? "Soltá para volver a la hora de ahora" : (now?.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) ?? "\u00a0")}
          </span>
          {now && mirando === null && <Odometro className="num" valor={dos(s)} />}
        </p>
      </div>
      </div>
    </section>
  );
}

function LoginForm({
  onSubmit,
  listo,
}: {
  listo: boolean;
  onSubmit: (username: string, password: string) => Promise<{ error: string | null }>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [forgot, setForgot] = useState(false);

  const handle = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    // Se marca antes de ingresar: la app se monta apenas hay sesión y la animación lee la marca al montarse.
    marcarBienvenida();
    // Recién ingresó con su contraseña: no se le vuelve a pedir al escanear un QR.
    marcarQrDesbloqueado();
    const { error: err } = await onSubmit(String(fd.get("username")), String(fd.get("password")));
    setBusy(false);
    if (err) {
      marcarBienvenida(false);
      olvidarQrDesbloqueo();
      setError(err);
      setShaking(true);
    }
  };

  return (
    <div>
      <h2 className="text-2xl font-bold tracking-[-0.03em]">Ingresá</h2>
      <p className="mt-1 text-sm text-muted-foreground">Con tu usuario o correo del área.</p>

      <form
        className={cn("mt-5 space-y-4", shaking && "shake")}
        onAnimationEnd={(e) => e.target === e.currentTarget && setShaking(false)}
        onSubmit={handle}
        noValidate
      >
        <div className="space-y-1.5">
          <Label htmlFor="username">Usuario</Label>
          <div className="campo-vivo relative">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="username"
              name="username"
              required
              autoFocus
              autoComplete="username"
              placeholder="usuario o correo"
              aria-invalid={!!error}
              className="h-12 rounded-xl pl-9"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Contraseña</Label>
          <div className="campo-vivo relative">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              name="password"
              type={showPass ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="••••••••"
              aria-invalid={!!error}
              className="h-12 rounded-xl pl-9 pr-10"
              onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPass((v) => !v)}
              className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={showPass ? "Ocultar contraseña" : "Mostrar contraseña"}
            >
              {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {capsLock && (
            <p className="flex items-center gap-1.5 text-xs text-[color-mix(in_oklab,var(--warn),var(--foreground)_25%)]">
              <AlertTriangle className="size-3.5" /> Bloq Mayús está activado
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-2.5 text-2sm text-destructive rise-in"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        )}

        <Button id="boton-ingresar" type="submit" className={cn("group h-12 w-full rounded-xl text-sm font-semibold", listo && "bg-ok text-background opacity-100! hover:bg-ok")} disabled={busy || listo}>
          {listo ? (
            <>
              <Tilde circulo className="size-5!" /> Listo
            </>
          ) : busy ? (
            <>
              <Loader2 className="animate-spin" /> Verificando…
            </>
          ) : (
            <>
              Ingresar
              <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
            </>
          )}
        </Button>
      </form>

      <div className="mt-4">
        <button
          type="button"
          className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          onClick={() => setForgot((v) => !v)}
        >
          ¿Olvidaste tu contraseña?
        </button>
        {forgot && (
          <p className="mt-2 rounded-lg bg-muted px-3 py-2.5 text-xs leading-relaxed text-muted-foreground rise-in">
            Pedile a un administrador del área que la restablezca desde{" "}
            <span className="font-medium text-foreground">Configuración → Usuarios</span>. Por seguridad, al
            cambiarla se cierran tus otras sesiones.
          </p>
        )}
      </div>
    </div>
  );
}

function SignupForm({
  setupRequired,
  onSubmit,
}: {
  setupRequired: boolean;
  onSubmit: (fullName: string, username: string, email: string, password: string) => Promise<{ error: string | null }>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    marcarBienvenida();
    const { error: err } = await onSubmit(
      String(fd.get("full_name")),
      String(fd.get("username")),
      String(fd.get("email")),
      String(fd.get("password")),
    );
    setBusy(false);
    if (err) {
      marcarBienvenida(false);
      setError(err);
    }
  };

  return (
    <div>
      <p className="eyebrow text-primary">{setupRequired ? "Primera instalación" : "Nueva cuenta"}</p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight">
        {setupRequired ? "Creá la cuenta de administrador" : "Crear cuenta"}
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {setupRequired
          ? "Todavía no hay usuarios. Esta cuenta tendrá control total del sistema."
          : "Vas a entrar con rol de consulta hasta que un administrador te asigne otro."}
      </p>
      <form className="mt-8 space-y-3.5" onSubmit={handle}>
        <div className="space-y-1.5">
          <Label htmlFor="full_name">Nombre y apellido</Label>
          <Input id="full_name" name="full_name" required autoComplete="name" className="h-10" />
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="username2">Usuario</Label>
            <Input
              id="username2"
              name="username"
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9._\-]{3,32}"
              autoComplete="username"
              className="h-10 font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password2">Contraseña</Label>
            <InputClave
              id="password2"
              name="password"
              minLength={10}
              required
              autoComplete="new-password"
              className="h-10"
            />
            <p className="text-2xs text-muted-foreground">10 o más caracteres, con letras y números.</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email2">Correo</Label>
          <Input id="email2" name="email" type="email" required autoComplete="email" className="h-10" />
        </div>
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-2.5 text-2sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        )}
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {setupRequired ? "Crear administrador" : "Crear cuenta"}
        </Button>
      </form>
    </div>
  );
}
