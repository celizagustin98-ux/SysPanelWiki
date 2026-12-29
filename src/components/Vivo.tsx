import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight, GripVertical } from "lucide-react";
import { quieto } from "@/lib/movimiento";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/*
 * Piezas con movimiento del sistema. Todas usan CSS y APIs del navegador (sin librerías) y
 * quedan quietas con "Sin animaciones" o con "reducir movimiento" del sistema operativo.
 */

const useEfectoInicial = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Interruptor sol/luna. Al tocarlo el tema nuevo se abre en círculo desde el botón. */
export function BotonTema({ className, oscuro, onCambiar }: { className?: string; oscuro?: boolean; onCambiar?: (boton: HTMLElement) => void }) {
  const { theme, toggle } = useTheme();
  const noche = oscuro ?? theme === "dark";
  const texto = noche ? "Pasar a modo claro" : "Pasar a modo oscuro";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={noche}
      aria-label="Modo oscuro"
      title={texto}
      onClick={(e) => (onCambiar ? onCambiar(e.currentTarget) : toggle(e.currentTarget))}
      className={cn("boton-tema", className)}
      data-noche={noche}
    >
      <span className="via" aria-hidden>
        <i className="estrella" />
        <i className="estrella" />
        <i className="estrella" />
        <i className="nube" />
        <i className="astro" />
      </span>
    </button>
  );
}

/** Número (u hora) que rueda dígito por dígito cuando cambia. */
export function Odometro({ valor, className }: { valor: number | string; className?: string }) {
  const texto = String(valor);
  // Arranca en cero y rueda hasta el valor apenas aparece.
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setListo(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const letras = [...texto];
  return (
    <span className={cn("odo", className)}>
      <span className="sr-only">{texto}</span>
      {letras.map((c, i) => {
        const pos = letras.length - i;
        if (!/\d/.test(c))
          return (
            <span key={`s${pos}`} aria-hidden>
              {c}
            </span>
          );
        return (
          <span key={pos} aria-hidden className="odo-d">
            <span className="invisible">0</span>
            <span className="odo-c" style={{ "--d": listo ? Number(c) : 0, "--p": pos } as CSSProperties}>
              {"0123456789".split("").map((n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

const SIGNOS = "ABCDEFGHKLMNPRSTUVXYZ0123456789#%&*+=?";

/** Texto que se descifra letra por letra al aparecer o cambiar. Al terminar queda como texto común. */
export function Descifrado({ texto, ms = 600, className }: { texto: string; ms?: number; className?: string }) {
  const [v, setV] = useState<string | null>(null);
  useEfectoInicial(() => {
    if (quieto() || !texto) return setV(null);
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      const p = Math.max(0, (t - t0) / ms);
      if (p >= 1) return setV(null);
      const n = Math.floor(p * texto.length);
      setV(texto.slice(0, n) + [...texto.slice(n)].map((c) => (/\s/.test(c) ? c : SIGNOS[Math.floor(Math.random() * SIGNOS.length)])).join(""));
      raf = requestAnimationFrame(paso);
    };
    paso(t0);
    return () => cancelAnimationFrame(raf);
  }, [texto, ms]);
  return (
    <span className={className} aria-label={v === null ? undefined : texto}>
      {v ?? texto}
    </span>
  );
}

/** Tilde que se dibuja sola. */
export function Tilde({ className, circulo }: { className?: string; circulo?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={circulo ? 2 : 3} strokeLinecap="round" strokeLinejoin="round" className={cn("tilde size-4", className)} aria-hidden>
      {circulo && <circle cx="12" cy="12" r="9.5" pathLength={1} />}
      <path d={circulo ? "M7.5 12.5l3 3 6-6.5" : "M5 12.5l4.5 4.5L19 7.5"} pathLength={1} />
    </svg>
  );
}

const iniciales = (n: string) =>
  n
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

export type PersonaAbanico = { id: string; nombre: string; n?: number; foto?: string | null; titulo?: string };

/** Personas en abanico: juntas ocupan poco lugar y se abren al pasar el mouse. Tocar una la elige. */
export function Abanico({ personas, activa, onElegir, etiqueta }: { personas: PersonaAbanico[]; activa?: string | null; onElegir: (id: string | null) => void; etiqueta: string }) {
  if (!personas.length) return null;
  return (
    <div role="group" aria-label={etiqueta} className="abanico" data-elegida={!!activa}>
      {personas.map((p, i) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={activa === p.id}
          title={p.titulo ?? p.nombre}
          aria-label={p.titulo ?? p.nombre}
          onClick={() => onElegir(activa === p.id ? null : p.id)}
          style={{ "--r": personas.length - 1 - i, "--c": i - (personas.length - 1) / 2, zIndex: personas.length - i } as CSSProperties}
        >
          {p.foto ? <img src={p.foto} alt="" /> : iniciales(p.nombre)}
          {p.n ? <b className="num">{p.n}</b> : null}
        </button>
      ))}
    </div>
  );
}

export type AccionDeslizar = { texto: string; icono: ReactNode; tono: "ok" | "warn" | "info"; accion: () => void };

/** Fila que se desliza con el dedo: a la derecha una acción, a la izquierda otra. Con mouse no hace nada. */
export function Deslizable({ derecha, izquierda, children }: { derecha?: AccionDeslizar | null; izquierda?: AccionDeslizar | null; children: ReactNode }) {
  const cuerpo = useRef<HTMLDivElement>(null);
  const g = useRef({ x: 0, y: 0, dx: 0, id: -1, activo: false });
  const recien = useRef(false);
  const [lado, setLado] = useState<0 | 1 | -1>(0);
  const [pasa, setPasa] = useState(false);
  if (!derecha && !izquierda) return <>{children}</>;

  const bajar = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    g.current = { x: e.clientX, y: e.clientY, dx: 0, id: e.pointerId, activo: false };
  };
  const mover = (e: PointerEvent) => {
    const s = g.current;
    const el = cuerpo.current;
    if (s.id !== e.pointerId || !el) return;
    let dx = e.clientX - s.x;
    if (!s.activo) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
      s.activo = true;
      el.setPointerCapture(e.pointerId);
      el.style.transition = "none";
    }
    if ((dx > 0 && !derecha) || (dx < 0 && !izquierda)) dx *= 0.15;
    s.dx = dx;
    el.style.transform = `translateX(${dx}px)`;
    setLado(dx > 0 && derecha ? 1 : dx < 0 && izquierda ? -1 : 0);
    setPasa(Math.abs(dx) > Math.min(120, el.offsetWidth * 0.3));
  };
  const soltar = (e: PointerEvent, cancelado = false) => {
    const s = g.current;
    const el = cuerpo.current;
    if (s.id !== e.pointerId || !el) return;
    s.id = -1;
    if (!s.activo) return;
    recien.current = true;
    window.setTimeout(() => (recien.current = false), 80);
    el.style.transition = "";
    el.style.transform = "";
    const a = s.dx > 0 ? derecha : izquierda;
    if (!cancelado && a && Math.abs(s.dx) > Math.min(120, el.offsetWidth * 0.3)) {
      navigator.vibrate?.(12);
      a.accion();
    }
    window.setTimeout(() => setLado(0), 260);
    setPasa(false);
  };
  const a = lado === 1 ? derecha : lado === -1 ? izquierda : null;
  return (
    <div className="desliza">
      {a && (
        <div className="desliza-fondo" data-lado={lado} data-tono={a.tono} data-pasa={pasa} aria-hidden>
          {a.icono}
          {a.texto}
        </div>
      )}
      <div
        ref={cuerpo}
        className={cn("desliza-cuerpo", lado !== 0 && "bg-card")}
        onPointerDown={bajar}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={(e) => soltar(e, true)}
        onClickCapture={(e) => {
          if (recien.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Lista que se ordena arrastrando desde la manija: la fila se levanta y las demás le hacen lugar. Con teclado: flechas. */
export function ListaArrastrable<T extends { id: string }>({
  items,
  puede,
  onOrden,
  className,
  children,
}: {
  items: T[];
  puede: boolean;
  onOrden: (nuevo: T[]) => void;
  className?: string;
  children: (item: T, manija: ReactNode) => ReactNode;
}) {
  const ul = useRef<HTMLUListElement>(null);

  const mandar = (de: number, a: number) => {
    const n = [...items];
    const [x] = n.splice(de, 1);
    n.splice(a, 0, x);
    onOrden(n);
  };

  const tomar = (e: PointerEvent<HTMLButtonElement>, de: number) => {
    if (e.button !== 0 || !ul.current) return;
    e.preventDefault();
    const asa = e.currentTarget;
    asa.setPointerCapture(e.pointerId);
    const filas = [...ul.current.children] as HTMLElement[];
    const el = filas[de];
    const cajas = filas.map((f) => ({ top: f.offsetTop, alto: f.offsetHeight }));
    const paso = filas.length > 1 ? cajas[de].alto + Math.max(0, (cajas[1]?.top ?? 0) - cajas[0].top - cajas[0].alto) : cajas[de].alto;
    const y0 = e.clientY;
    let a = de;
    el.dataset.levantada = "si";
    const mover = (ev: globalThis.PointerEvent) => {
      const dy = ev.clientY - y0;
      el.style.translate = `0 ${dy}px`;
      const centro = cajas[de].top + cajas[de].alto / 2 + dy;
      a = de;
      cajas.forEach((c, i) => {
        const medio = c.top + c.alto / 2;
        if (i > de && centro > medio) a = Math.max(a, i);
        if (i < de && centro < medio) a = Math.min(a, i);
      });
      filas.forEach((f, i) => {
        if (i === de) return;
        f.style.transition = "translate .22s cubic-bezier(.16,1,.3,1)";
        f.style.translate = i > de && i <= a ? `0 ${-paso}px` : i < de && i >= a ? `0 ${paso}px` : "";
      });
    };
    const fin = () => {
      asa.removeEventListener("pointermove", mover);
      asa.removeEventListener("pointerup", fin);
      asa.removeEventListener("pointercancel", fin);
      const destino = a > de ? cajas[a].top + cajas[a].alto - cajas[de].top - cajas[de].alto : cajas[a].top - cajas[de].top;
      el.style.transition = "translate .2s cubic-bezier(.16,1,.3,1)";
      el.style.translate = `0 ${destino}px`;
      window.setTimeout(
        () => {
          if (a !== de) flushSync(() => mandar(de, a));
          filas.forEach((f) => {
            f.style.transition = "none";
            f.style.translate = "";
          });
          delete el.dataset.levantada;
          requestAnimationFrame(() => filas.forEach((f) => (f.style.transition = "")));
        },
        quieto() ? 0 : 200,
      );
    };
    asa.addEventListener("pointermove", mover);
    asa.addEventListener("pointerup", fin);
    asa.addEventListener("pointercancel", fin);
  };

  const tecla = (e: KeyboardEvent, i: number) => {
    const a = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
    if (a < 0 || a >= items.length) return;
    e.preventDefault();
    mandar(i, a);
  };

  return (
    <ul ref={ul} className={cn("lista-arrastrable", className)}>
      {items.map((it, i) => (
        <li key={it.id} data-fila={it.id}>
          {children(
            it,
            puede && items.length > 1 ? (
              <button type="button" className="manija" aria-label="Mover: arrastrá, o usá las flechas arriba y abajo" title="Arrastrá para ordenar" onPointerDown={(e) => tomar(e, i)} onKeyDown={(e) => tecla(e, i)}>
                <GripVertical className="size-4" />
              </button>
            ) : null,
          )}
        </li>
      ))}
    </ul>
  );
}

/** Carrusel con profundidad: la tarjeta del medio queda al frente y las demás se alejan. */
export function Carrusel({ etiqueta, children }: { etiqueta: string; children: ReactNode[] }) {
  const pista = useRef<HTMLDivElement>(null);
  const mover = (n: number) => {
    const p = pista.current;
    const una = p?.firstElementChild as HTMLElement | null;
    if (p && una) p.scrollBy({ left: n * una.offsetWidth, behavior: quieto() ? "auto" : "smooth" });
  };
  // Arranca en el medio: ahí va lo más importante.
  useEfectoInicial(() => {
    const p = pista.current;
    if (p) p.scrollLeft = (p.scrollWidth - p.clientWidth) / 2;
  }, [children.length]);
  return (
    <section aria-label={etiqueta} className="relative">
      <div ref={pista} className="carrusel">
        {children.map((c, i) => (
          <div key={i} className="carrusel-item">
            {c}
          </div>
        ))}
      </div>
      {children.length > 2 && (
        <>
          <button type="button" onClick={() => mover(-1)} aria-label="Anterior" className="carrusel-flecha left-2">
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" onClick={() => mover(1)} aria-label="Siguiente" className="carrusel-flecha right-2">
            <ChevronRight className="size-4" />
          </button>
        </>
      )}
    </section>
  );
}
