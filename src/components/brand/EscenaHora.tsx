import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { quieto } from "@/lib/movimiento";
import { cn } from "@/lib/utils";

/*
 * Escena del ingreso: el cielo cambia con la hora de forma continua y el sol o la luna van por su arco.
 * Se puede jugar con ella: el sol y la luna se arrastran para adelantar la hora, las estrellas cerca del
 * mouse se conectan como una red, tocar el cielo suelta una estrella fugaz (o pájaros) y al escribir se
 * prenden ventanas en los edificios.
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

// Serie pseudoaleatoria fija: la misma ciudad y las mismas estrellas en cada visita.
function serie(semilla: number) {
  let s = semilla;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

type Edificio = { x: number; w: number; h: number; antena: boolean };
function ciudad(semilla: number, minimo: number, maximo: number) {
  const r = serie(semilla);
  const e: Edificio[] = [];
  for (let x = -20; x < 1620; ) {
    const w = 46 + Math.floor(r() * 5) * 14;
    e.push({ x, w, h: minimo + r() * (maximo - minimo), antena: r() > 0.78 });
    x += w + (r() > 0.7 ? 10 : 2);
  }
  return e;
}
const FONDO = ciudad(11, 70, 150);
const FRENTE = ciudad(5, 34, 104);
const VENTANAS = (() => {
  const r = serie(3);
  return FRENTE.flatMap((e) => {
    const v: { x: number; y: number; prendida: boolean }[] = [];
    for (let x = e.x + 8; x < e.x + e.w - 9; x += 14) for (let y = 200 - e.h + 10; y < 186; y += 15) v.push({ x, y, prendida: r() > 0.72 });
    return v;
  });
})();

/** Estrellas en un canvas: titilan y las que están cerca del mouse se unen como nodos de una red. */
const Estrellas = memo(function Estrellas({ visible }: { visible: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g || !visible) return;
    const r = serie(7);
    const puntos = Array.from({ length: 110 }, () => ({ x: r(), y: r() * 0.74, t: 0.5 + r() * 1.3, f: r() * 6.3, v: 0.6 + r() * 1.4 }));
    const mouse = { x: -999, y: -999 };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const medir = () => {
      c.width = c.clientWidth * dpr;
      c.height = c.clientHeight * dpr;
    };
    const seguir = (e: PointerEvent) => {
      const b = c.getBoundingClientRect();
      mouse.x = e.clientX - b.left;
      mouse.y = e.clientY - b.top;
    };
    const calma = quieto();
    let raf = 0;
    const dibujar = (ms: number) => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const cerca: { x: number; y: number; d: number }[] = [];
      for (const p of puntos) {
        const x = p.x * w;
        const y = p.y * h;
        const d = Math.hypot(x - mouse.x, y - mouse.y);
        const luz = Math.max(0, 1 - d / 190);
        if (luz > 0) cerca.push({ x, y, d });
        g.globalAlpha = Math.min(1, 0.45 + 0.4 * Math.sin((ms / 1000) * p.v + p.f) + luz);
        g.fillStyle = luz > 0 ? "#cfe0ff" : "#fff";
        g.beginPath();
        g.arc(x, y, p.t + luz * 1.4, 0, 6.3);
        g.fill();
      }
      g.strokeStyle = "#a9c6ff";
      g.lineWidth = 1;
      for (let i = 0; i < cerca.length; i++) {
        const a = cerca[i];
        g.globalAlpha = 0.5 * (1 - a.d / 190);
        g.beginPath();
        g.moveTo(mouse.x, mouse.y);
        g.lineTo(a.x, a.y);
        g.stroke();
        for (let k = i + 1; k < cerca.length; k++) {
          const b = cerca[k];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > 130) continue;
          g.globalAlpha = 0.35 * (1 - d / 130);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.stroke();
        }
      }
      if (!calma) raf = requestAnimationFrame(dibujar);
    };
    medir();
    raf = requestAnimationFrame(dibujar);
    window.addEventListener("resize", medir);
    if (!calma) window.addEventListener("pointermove", seguir, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", medir);
      window.removeEventListener("pointermove", seguir);
    };
  }, [visible]);
  return <canvas ref={ref} className={cn("absolute inset-0 size-full transition-opacity duration-700", visible ? "opacity-100" : "opacity-0")} />;
});

/** Edificios en el horizonte. De noche hay ventanas prendidas que cambian solas; `pulso` prende o apaga algunas. */
const Ciudad = memo(function Ciudad({ noche, pulso }: { noche: boolean; pulso: number }) {
  const [luces, setLuces] = useState(() => VENTANAS.map((v) => v.prendida));
  const cambiar = (n: number, prender?: boolean) =>
    setLuces((l) => {
      const s = [...l];
      for (let i = 0; i < n; i++) {
        const k = Math.floor(Math.random() * s.length);
        s[k] = prender ?? !s[k];
      }
      return s;
    });
  useEffect(() => {
    if (quieto()) return;
    const id = window.setInterval(() => cambiar(2), 1600);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (pulso) cambiar(7, true);
  }, [pulso]);
  return (
    <svg className="absolute inset-x-0 bottom-0 h-40 w-full sm:h-52" viewBox="0 0 1600 200" preserveAspectRatio="xMidYMax slice">
      <g className="escena-capa" style={{ "--f": 8, fill: noche ? "#141c3a" : "#a9c6e8" } as CSSProperties}>
        {FONDO.map((e) => (
          <rect key={e.x} x={e.x} y={200 - e.h} width={e.w} height={e.h + 20} />
        ))}
      </g>
      <g className="escena-capa" style={{ "--f": 16 } as CSSProperties}>
        <g style={{ fill: noche ? "#0a1022" : "#7fa5d3" }}>
          {FRENTE.map((e) => (
            <g key={e.x}>
              <rect x={e.x} y={200 - e.h} width={e.w} height={e.h + 20} />
              {e.antena && <rect x={e.x + e.w / 2 - 1} y={200 - e.h - 24} width={2} height={24} />}
              {e.antena && <circle className="escena-baliza" cx={e.x + e.w / 2} cy={200 - e.h - 25} r={2.6} fill={noche ? "#ff8a83" : "#b8222a"} />}
            </g>
          ))}
        </g>
        {VENTANAS.map((v, i) => (
          <rect key={i} className="escena-ventana" x={v.x} y={v.y} width={6} height={7} rx={1} fill={noche ? "#ffd58a" : "#ffffff"} fillOpacity={luces[i] ? (noche ? 0.9 : 0.75) : noche ? 0.07 : 0.2} />
        ))}
      </g>
    </svg>
  );
});

type Chispa = { id: number; x: number; y: number; noche: boolean };

export function EscenaHora({ hora: h, pulso, onArrastrar, onSoltar }: { hora: number; pulso: number; onArrastrar: (h: number) => void; onSoltar: () => void }) {
  const raiz = useRef<HTMLDivElement>(null);
  const [chispas, setChispas] = useState<Chispa[]>([]);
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

  const tocarCielo = (e: React.PointerEvent) => {
    if (quieto()) return;
    const nueva = { id: Date.now(), x: e.clientX, y: e.clientY, noche: oscuro };
    setChispas((l) => [...l.slice(-5), nueva]);
    window.setTimeout(() => setChispas((l) => l.filter((x) => x.id !== nueva.id)), 2700);
  };

  return (
    <div ref={raiz} aria-hidden className="escena absolute inset-0 select-none overflow-hidden" onPointerDown={tocarCielo} style={{ background: `linear-gradient(180deg, ${a} 0%, ${b} 58%, ${c} 100%)` }}>
      <Estrellas visible={noche} />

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
          <Nube className="top-[58%] w-72 opacity-45" s={95} d={-5} oscuro={oscuro} />
        </div>
      )}

      <Ciudad noche={oscuro} pulso={pulso} />

      {chispas.map((x) =>
        x.noche ? (
          <span key={x.id} className="escena-fugaz" style={{ left: x.x, top: x.y }} />
        ) : (
          [0, 1, 2, 3, 4].map((i) => (
            <svg key={`${x.id}-${i}`} viewBox="0 0 22 12" fill="none" stroke="#24406e" strokeWidth="2" strokeLinecap="round" className="escena-ave" style={{ left: x.x, top: x.y, animationDelay: `${i * 70}ms`, "--vx": `${(i - 2) * 90 + 60}px`, "--vy": `${-170 - (i % 3) * 60}px` } as CSSProperties}>
              <path d="M2 9q4.5-7 9 0 4.5-7 9 0" />
            </svg>
          ))
        ),
      )}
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
