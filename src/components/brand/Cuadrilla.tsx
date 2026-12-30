import { memo, useEffect, useRef, type ReactNode } from "react";
import type { EstadoSala } from "@/components/brand/SalaServidores";
import { quieto } from "@/lib/movimiento";

/*
 * El equipo que trabaja en la sala del ingreso: caminan entre los racks, revisan, comentan y reaccionan a lo que
 * pasa con el acceso. Es solo decorativo (la escena entera va con aria-hidden).
 */

type Look = { piel: string; pelo: string; ropa: string; peinado: number; extra?: ReactNode };
type Lugar = Look & { min: number; max: number; piso: number; escalera?: boolean; chico?: boolean };

const TINTA = "#141c2c";
const LENTES = (
  <g fill="none" stroke={TINTA} strokeWidth="1.5">
    <circle cx="-2" cy="-97" r="5" />
    <circle cx="9" cy="-97" r="5" />
  </g>
);
const AURICULARES = (
  <>
    <path d="M-15-98a15 15 0 0130 0" fill="none" stroke="#e8eef8" strokeWidth="3" />
    <rect x="-18" y="-102" width="7" height="12" rx="3" fill="#ff8b5c" />
    <path d="M-13-91q6 7 14 5" stroke="#e8eef8" strokeWidth="1.6" fill="none" />
  </>
);

/** `min` y `max`: tramo que recorre, en fracción del ancho. `piso`: altura sobre el borde, en fracción de la sala. */
const EQUIPO: Lugar[] = [
  { piel: "#f3cdaa", pelo: "#6d7484", ropa: "#8c67e0", peinado: 3, min: 0.36, max: 0.36, piso: 0.06, escalera: true },
  { piel: "#f0c39c", pelo: "#4a2f1f", ropa: "#3f7be8", peinado: 0, extra: LENTES, min: 0.05, max: 0.3, piso: 0.06, chico: true },
  { piel: "#8a5636", pelo: "#17110e", ropa: "#f2b63c", peinado: 4, extra: AURICULARES, min: 0.42, max: 0.64, piso: 0.07 },
  { piel: "#e3ac80", pelo: "#a5532a", ropa: "#2bb58a", peinado: 2, min: 0.68, max: 0.95, piso: 0.05, chico: true },
  { piel: "#b97b50", pelo: "#1c1511", ropa: "#ff8b5c", peinado: 1, min: 0.16, max: 0.56, piso: 0.03 },
];

const CHARLA = [
  "¿Probaste reiniciar?",
  "El backup terminó bien",
  "Ping: 4 ms, un lujo",
  "¿Quién tocó este cable?",
  "Café y vuelvo",
  "Este disco ya pide cambio",
  "Todo en verde",
  "Falta etiquetar este",
  "Actualizando… no apagues",
  "¿Alguien pidió un tóner?",
  "La red vuela hoy",
  "Ese ticket lo tomo yo",
  "Acá hace frío, eh",
  "Siempre es el DNS",
];
const DE_NOCHE = ["Qué tranquila la noche", "Turno noche, presente", "Mate y monitoreo"];
const DE_MANANA = ["¡Buen día, equipo!", "Primero el café", "Arrancamos temprano"];
const SALUDO = ["¡Hola!", "¿Todo bien?", "Estoy trabajando, eh", "¿Me traés un mate?", "¡Pasá, pasá!"];
const REACCION: Partial<Record<EstadoSala, string[]>> = {
  error: ["Uh, esa clave no es", "Fijate el Bloq Mayús", "Probá de nuevo"],
  listo: ["¡Adelante!", "¡Buen turno!", "¡Llegó el refuerzo!"],
  caido: ["El servidor no responde", "Ya lo estamos mirando"],
};

const azar = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const entre = (a: number, b: number) => a + Math.random() * (b - a);

type Pose = "trabaja" | "camina" | "festeja" | "agarra" | "saluda";
type Tecnico = Lugar & { nodo: HTMLElement; giro: SVGGElement; globo: HTMLElement; x: number; destino: number; dir: number; pose: Pose; resta: number; habla: number };

export const Cuadrilla = memo(function Cuadrilla({ estado, hora }: { estado: EstadoSala; hora: number }) {
  const raiz = useRef<HTMLDivElement>(null);
  const vivo = useRef({ estado, hora });
  vivo.current = { estado, hora };
  const reaccionar = useRef<((e: EstadoSala) => void) | null>(null);
  const saludar = useRef<((i: number) => void) | null>(null);

  useEffect(() => reaccionar.current?.(estado), [estado]);

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const calma = quieto();
    let ancho = 0;
    let sala = 0;
    let escala = 1;
    let tarjeta: DOMRect | null = null;
    let origen = { x: 0, y: 0 };
    const gente: Tecnico[] = EQUIPO.map((l, i) => {
      const nodo = el.children[i] as HTMLElement;
      return {
        ...l,
        nodo,
        giro: nodo.querySelector<SVGGElement>(".tec")!,
        globo: el.children[EQUIPO.length + i] as HTMLElement,
        x: l.min + (l.max - l.min) * [0, 0.35, 0.7, 0.45, 0.9][i],
        destino: 0,
        dir: i % 2 ? 1 : -1,
        pose: "trabaja",
        resta: entre(1, 4),
        habla: 0,
      };
    });

    const medir = () => {
      ancho = el.clientWidth;
      sala = el.clientHeight;
      escala = Math.min(1.5, Math.max(0.62, sala * 0.004));
      const b = el.getBoundingClientRect();
      origen = { x: b.left, y: b.top };
      tarjeta = document.getElementById("tarjeta-ingreso")?.getBoundingClientRect() ?? null;
      el.style.setProperty("--tec", String(escala));
      gente.forEach(ubicar);
    };
    const alto = (p: Tecnico) => (p.escalera ? 96 : 0) * escala + p.piso * sala;
    /** Dónde va la punta del globo, y si la tarjeta de ingreso lo taparía. */
    const punta = (p: Tecnico) => {
      const y = sala - alto(p) - 124 * escala;
      const x = p.x * ancho;
      const medio = p.globo.offsetWidth / 2 + 8;
      const bajo = tarjeta && x + medio > tarjeta.left - origen.x && x - medio < tarjeta.right - origen.x ? tarjeta.bottom - origen.y : -Infinity;
      return { x: Math.min(ancho - medio, Math.max(medio, x)), y, tapado: y - 36 < bajo, bajo };
    };
    function ubicar(p: Tecnico) {
      p.nodo.style.transform = `translate(${(p.x * ancho).toFixed(1)}px, ${(-p.piso * sala).toFixed(1)}px)`;
      p.giro.style.transform = `scaleX(${p.dir})`;
      if (p.habla > 0) {
        const q = punta(p);
        p.globo.style.transform = `translate(${q.x.toFixed(1)}px, ${Math.max(q.y, q.bajo + 40).toFixed(1)}px)`;
      }
    }
    const posar = (p: Tecnico, pose: Pose, segundos: number) => {
      p.pose = pose;
      p.resta = segundos;
      p.giro.dataset.pose = pose;
    };
    const visible = (p: Tecnico) => p.nodo.offsetParent !== null;
    const callar = (p: Tecnico) => {
      p.habla = 0;
      p.globo.hidden = true;
    };
    const decir = (p: Tecnico, texto: string, segundos = 2.8) => {
      p.globo.firstChild!.textContent = texto;
      p.globo.hidden = false;
      p.habla = segundos;
      ubicar(p);
    };
    const aLaVista = () => gente.filter((p) => visible(p) && !punta(p).tapado);

    reaccionar.current = (e) => {
      const frases = REACCION[e];
      if (e === "normal" || e === "verificando") return gente.forEach((p) => calma && callar(p));
      if (!calma) gente.forEach((p) => posar(p, e === "listo" ? "festeja" : e === "error" ? "agarra" : "trabaja", e === "caido" ? 3 : 1.8));
      gente.forEach(callar);
      const p = azar(aLaVista());
      if (p && frases) decir(p, azar(frases));
    };
    saludar.current = (i) => {
      if (vivo.current.estado === "listo") return;
      const p = gente[i];
      if (!calma) posar(p, "saluda", 1.5);
      gente.forEach(callar);
      decir(p, azar(SALUDO));
    };

    medir();
    const t = window.setTimeout(medir, 1200);
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    const card = document.getElementById("tarjeta-ingreso");
    if (card) ro.observe(card);
    reaccionar.current(vivo.current.estado);

    let raf = 0;
    let antes = performance.now();
    let proxima = 2;
    const ciclo = (ahora: number) => {
      raf = requestAnimationFrame(ciclo);
      const dt = Math.min(0.05, Math.max(0, (ahora - antes) / 1000));
      antes = ahora;
      proxima -= dt;
      if (proxima < 0) {
        const { estado: e, hora: h } = vivo.current;
        const propias = h < 6 || h >= 21 ? DE_NOCHE : h < 10 ? DE_MANANA : [];
        const libres = aLaVista();
        if (libres.length && !gente.some((p) => p.habla > 0)) decir(azar(libres), azar(e === "caido" ? REACCION.caido! : propias.length && Math.random() < 0.35 ? propias : CHARLA));
        proxima = entre(3.5, 6);
      }
      for (const p of gente) {
        p.resta -= dt;
        if (p.habla > 0 && (p.habla -= dt) <= 0) callar(p);
        if (p.pose === "camina") {
          const falta = p.destino * ancho - p.x * ancho;
          p.dir = falta < 0 ? -1 : 1;
          p.x += (p.dir * Math.min(Math.abs(falta), dt * 58 * escala)) / (ancho || 1);
          if (Math.abs(falta) < 1) posar(p, "trabaja", entre(3, 7));
        } else if (p.resta < 0) {
          if (p.escalera) {
            p.dir = -p.dir;
            posar(p, "trabaja", entre(5, 9));
          } else {
            p.destino = entre(p.min, p.max);
            posar(p, "camina", 99);
          }
        } else if (p.habla <= 0) continue;
        ubicar(p);
      }
    };
    if (!calma) raf = requestAnimationFrame(ciclo);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
      ro.disconnect();
      reaccionar.current = null;
      saludar.current = null;
    };
  }, []);

  return (
    <div ref={raiz} className="pointer-events-none absolute inset-x-0 bottom-0 h-(--sala)">
      {EQUIPO.map((l, i) => (
        <div key={i} className={l.chico ? "absolute bottom-0 left-0" : "absolute bottom-0 left-0 hidden lg:block"}>
          <svg viewBox="0 0 80 234" className="tec-cuerpo pointer-events-none overflow-visible">
            <g transform="translate(40 230)">
              {l.escalera && (
                <g stroke="#e0a03c" strokeWidth="5" strokeLinecap="round">
                  <path d="M-26 0L-8-192M30 0L12-192" />
                  <path d="M-23-32h50M-19-64h43M-16-96h37M-13-126h31M-10-156h25" strokeWidth="4" />
                </g>
              )}
              <g transform={l.escalera ? "translate(0 -96)" : undefined}>
                <g
                  className="tec pointer-events-auto cursor-pointer"
                  data-pose="trabaja"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    saludar.current?.(i);
                  }}
                >
                  <Persona {...l} sombra={!l.escalera} />
                </g>
              </g>
            </g>
          </svg>
        </div>
      ))}
      {EQUIPO.map((_, i) => (
        <div key={i} hidden className="absolute left-0 top-0 w-max">
          <div className="tec-globo">&nbsp;</div>
        </div>
      ))}
    </div>
  );
});

function Persona({ piel, pelo, ropa, peinado, extra, sombra }: Look & { sombra: boolean }) {
  const brazo = (lado: "a" | "b") => {
    const x = lado === "a" ? -11 : 11;
    return (
      <g className={`tec-brazo-${lado}`}>
        <path d={`M${x}-76V-54`} stroke={ropa} strokeWidth="9" strokeLinecap="round" />
        <path d={`M${x}-54v5`} stroke={piel} strokeWidth="8" strokeLinecap="round" />
      </g>
    );
  };
  const pierna = (lado: "a" | "b") => (
    <g className={`tec-pierna-${lado}`}>
      <path d={`M${lado === "a" ? -6 : 6}-44V-7`} stroke="#27324a" strokeWidth="11" strokeLinecap="round" />
      <path d={`M${lado === "a" ? -8 : 4}-3h9`} stroke="#f0f4fa" strokeWidth="7" strokeLinecap="round" />
    </g>
  );
  return (
    <>
      {sombra && <ellipse cy="1" rx="22" ry="4" opacity=".28" />}
      {pierna("a")}
      {pierna("b")}
      <g className="tec-torso">
        {brazo("a")}
        <rect x="-15" y="-85" width="30" height="46" rx="11" fill={ropa} />
        <path d="M-5-84l5 22 5-22" fill="none" stroke="#f0f4fa" strokeWidth="1.6" />
        <rect x="-4" y="-63" width="8" height="10" rx="1.5" fill="#f7fafd" />
        <circle cy="-98" r="15" fill={piel} />
        <Pelo tipo={peinado} color={pelo} />
        <g className="tec-ojos" fill={TINTA}>
          <circle cx="-2" cy="-97" r="2" />
          <circle cx="8" cy="-97" r="2" />
        </g>
        <path d="M0-90q4 3 7 0" stroke={TINTA} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        {extra}
        {brazo("b")}
      </g>
    </>
  );
}

function Pelo({ tipo, color }: { tipo: number; color: string }) {
  if (tipo === 0) return <path d="M-16-99a16 16 0 0132 0q-3-8-10-9-12 3-22 9z" fill={color} />;
  if (tipo === 1) return <path d="M-17-98q-2-19 17-19t17 19v18q-5 3-6 0v-16q-10-1-14-7-3 6-8 8v16q-4 3-6-1z" fill={color} />;
  if (tipo === 2)
    return (
      <g fill={color}>
        <circle cy="-117" r="7" />
        <path d="M-16-98a16 16 0 0132 0q-6-9-16-9t-16 9z" />
      </g>
    );
  if (tipo === 3) return <path d="M-14-94q0 16 14 17 14-1 14-17-3 7-8 7-6-3-12 0-6 0-8-7z" fill={color} />;
  return (
    <g fill={color}>
      {[[-12, -106], [-5, -112], [5, -112], [12, -106], [-16, -98], [16, -98]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="7" />
      ))}
    </g>
  );
}
