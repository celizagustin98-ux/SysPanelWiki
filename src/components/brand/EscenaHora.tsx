import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { SalaServidores, type EstadoSala } from "@/components/brand/SalaServidores";
import { quieto } from "@/lib/movimiento";
import { cn } from "@/lib/utils";

/*
 * Escena del ingreso: el cielo cambia con la hora de forma continua y el sol o la luna van por su arco (se
 * pueden arrastrar para adelantar la hora). Delante, la red y la sala de servidores (SalaServidores).
 */

/** Colores del cielo (arriba, medio, abajo) en horas clave; entre una y otra se mezclan. */
const CIELOS: [number, [string, string, string]][] = [
  [0, ["#070b1a", "#0e1631", "#1c2750"]],
  [5, ["#0a1024", "#1a2146", "#3a3566"]],
  [6.6, ["#2b3166", "#7d4f7b", "#e0986a"]],
  [8.5, ["#8fbdec", "#c4ddf5", "#f1f6fc"]],
  [16.8, ["#86b7ea", "#bfdaf4", "#f0f5fb"]],
  [19, ["#262250", "#713a6c", "#d97f58"]],
  [20.6, ["#0c1230", "#1b2450", "#3b3a72"]],
  [24, ["#070b1a", "#0e1631", "#1c2750"]],
];

const ESCENAS: Record<string, number> = { madrugada: 3, amanecer: 6.6, dia: 12, atardecer: 19, noche: 22 };

/** Con `?escena=noche` se puede ver cada momento sin esperar la hora. */
export function escenaForzada(): number | null {
  if (typeof window === "undefined") return null;
  return ESCENAS[new URLSearchParams(window.location.search).get("escena") ?? ""] ?? null;
}

/** Con cielo oscuro el ingreso se ve en tema oscuro para que todo se lea. */
export const cieloOscuro = (h: number) => h < 7.4 || h >= 17.9;

const mezclar = (a: string, b: string, t: number) => {
  const c = (x: string, i: number) => parseInt(x.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(c(a, i) + (c(b, i) - c(a, i)) * t)).join(" ")})`;
};

function colores(h: number) {
  const i = Math.max(1, CIELOS.findIndex(([x]) => x >= h));
  const [h0, a] = CIELOS[i - 1];
  const [h1, b] = CIELOS[i];
  const t = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)));
  return a.map((x, k) => mezclar(x, b[k], t));
}

/** Lugar en el cielo (en %) según cuánto recorrió de su arco (0 sale, 1 se pone). */
const arco = (t: number) => ({ left: `${4 + 92 * t}%`, top: `${80 - 70 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.42)}%` });

/** Cuánto hay de noche: 0 de día, 1 con la noche cerrada; en el amanecer y el atardecer pasa de a poco. */
const sombraDe = (h: number) => Math.min(1, Math.max(0, h < 12 ? (8.4 - h) / 2 : (h - 17) / 2));

export function EscenaHora({ hora: h, pulso, estado, onArrastrar, onSoltar }: { hora: number; pulso: number; estado: EstadoSala; onArrastrar: (h: number) => void; onSoltar: () => void }) {
  const raiz = useRef<HTMLDivElement>(null);
  const [onda, setOnda] = useState<{ x: number; y: number; id: number } | null>(null);
  const noche = h < 6.2 || h >= 19.2;
  const oscuro = cieloOscuro(h);
  const [a, b, c] = useMemo(() => colores(h), [h]);
  const sol = (h - 5.6) / (20 - 5.6);
  const luna = ((h - 18.6 + 24) % 24) / 12.2;

  // Las capas se corren apenas según dónde está el mouse (más las de adelante): da profundidad.
  useEffect(() => {
    if (quieto() || !window.matchMedia("(hover: hover)").matches) return;
    let raf = 0;
    const f = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raiz.current?.style.setProperty("--mx", String((e.clientX / window.innerWidth) * 2 - 1));
        raiz.current?.style.setProperty("--my", String((e.clientY / window.innerHeight) * 2 - 1));
      });
    };
    window.addEventListener("pointermove", f, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", f);
    };
  }, []);

  const tomar = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const mover = (ev: PointerEvent) => onArrastrar((((h + ((ev.clientX - x0) / window.innerWidth) * 16) % 24) + 24) % 24);
    const fin = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", fin);
      window.removeEventListener("pointercancel", fin);
      onSoltar();
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", fin);
    window.addEventListener("pointercancel", fin);
  };

  const tocar = (e: React.PointerEvent) => {
    if (!quieto()) setOnda({ x: e.clientX, y: e.clientY, id: Date.now() });
  };

  return (
    <div ref={raiz} aria-hidden className="escena absolute inset-0 select-none overflow-hidden" onPointerDown={tocar} style={{ background: `linear-gradient(180deg, ${a} 0%, ${b} 58%, ${c} 100%)` }}>
      {luna > 0 && luna < 1 && (
        <div className="escena-capa absolute inset-0" style={{ "--f": 5, opacity: Math.min(1, luna * 9, (1 - luna) * 9) } as CSSProperties}>
          <div className="escena-astro absolute size-16 -translate-x-1/2 -translate-y-1/2 opacity-50 sm:size-24 lg:opacity-100" style={arco(luna)} onPointerDown={tomar} title="Arrastrame">
            <div className="escena-halo absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(255,250,220,0.26),transparent_65%)]" />
            <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_35%_35%,#fffbe8,#e9e2c3_60%,#cfc6a0)] shadow-[0_0_40px_rgba(255,248,214,0.35)]" />
            <div className="absolute left-[22%] top-[30%] size-[18%] rounded-full bg-black/10" />
            <div className="absolute left-[55%] top-[55%] size-[12%] rounded-full bg-black/10" />
            <div className="absolute left-[48%] top-[22%] size-[9%] rounded-full bg-black/10" />
          </div>
        </div>
      )}

      {sol > 0 && sol < 1 && (
        <div className="escena-capa absolute inset-0" style={{ "--f": 5 } as CSSProperties}>
          <div className="escena-astro absolute size-20 -translate-x-1/2 -translate-y-1/2 sm:size-28" style={arco(sol)} onPointerDown={tomar} title="Arrastrame">
            <div className="escena-rayos pointer-events-none absolute -inset-12 rounded-full bg-[repeating-conic-gradient(rgba(255,240,170,0.4)_0deg_8deg,transparent_8deg_24deg)] [mask-image:radial-gradient(circle,black_30%,transparent_70%)]" />
            <div className={cn("escena-halo absolute inset-0 rounded-full", oscuro ? "bg-[radial-gradient(circle_at_50%_40%,#ffe9b8,#ffae66_55%,#ee7352)] shadow-[0_0_110px_rgba(255,150,90,0.75)]" : "bg-[radial-gradient(circle_at_40%_40%,#fffbe0,#ffd65a_55%,#ffbf3d)] shadow-[0_0_80px_rgba(255,215,110,0.8)]")} />
          </div>
        </div>
      )}

      {!noche && (
        <div className="escena-capa pointer-events-none absolute inset-0" style={{ "--f": 22 } as CSSProperties}>
          <Nube className="top-[16%] w-60 opacity-85" s={80} d={-20} oscuro={oscuro} />
          <Nube className="top-[36%] w-40 opacity-60" s={105} d={-60} oscuro={oscuro} />
          <Nube className="top-[9%] w-32 opacity-50" s={130} d={-95} oscuro={oscuro} />
        </div>
      )}

      <SalaServidores sombra={sombraDe(h)} estado={estado} pulso={pulso} onda={onda} />
    </div>
  );
}

function Nube({ className, s, d, oscuro }: { className?: string; s: number; d: number; oscuro: boolean }) {
  return (
    <svg className={cn("escena-nube absolute -left-72", className)} style={{ animationDuration: `${s}s`, animationDelay: `${d}s` }} viewBox="0 0 200 70" fill={oscuro ? "#f3c1b4" : "white"}>
      <ellipse cx="60" cy="45" rx="45" ry="22" />
      <ellipse cx="100" cy="32" rx="38" ry="28" />
      <ellipse cx="140" cy="46" rx="42" ry="20" />
    </svg>
  );
}
