import { memo, useEffect, useRef, type RefObject } from "react";
import type { Ambiente } from "@/components/brand/equipo-motor";
import { quieto } from "@/lib/movimiento";

/*
 * Lienzo del ingreso: la fila de racks, con su piso, y los cables que los unen al reloj y a la tarjeta. Cada dato
 * que se completa enchufa su cable, y los racks cuentan lo que pasa: reciben paquetes al escribir, se ponen rojos
 * si la clave está mal, verdes en cadena al entrar, y ámbar si el servidor no responde.
 */

export type EstadoSala = "normal" | "verificando" | "error" | "listo" | "caido";

type Tono = "ok" | "info" | "warn";
type Led = { x: number; y: number; w: number; h: number; tono: Tono; v: number; f: number; rack: number };
type Pantalla = { x: number; y: number; w: number; h: number; tipo: "pulso" | "texto"; rack: number };
type Cable = { x0: number; y0: number; x1: number; y1: number; caida: number; color: string };
type Rack = { x: number; w: number };
type Plano = { k: number; w: number; h: number; techo: number; piso: number; racks: Rack[]; leds: Led[]; pantallas: Pantalla[]; noche: HTMLCanvasElement; dia: HTMLCanvasElement };
type Punto = { x: number; y: number };
/** Cable visible. `campo`: 0 usuario, 1 contraseña (se enciende al completarlo); null si sale del reloj. */
type Tendido = { ruta: Punto[]; largo: number; color: string; campo: 0 | 1 | null; llega: boolean };
type Paquete = { ruta: Punto[]; largo: number; t0: number; ms: number; color: string; rack: number | null };

const CABLES = ["#4f8dff", "#ffc24a", "#3fd39a", "#c58bff"];
const LUZ: Record<Tono, string> = { ok: "#4be3a0", info: "#6fb0ff", warn: "#ffbf4d" };
const PIEL = {
  noche: { marco: "#060a17", hueco: "#0b1229", placa: "#273561", placa2: "#304175", linea: "#4a609c", detalle: "#0a1126", texto: "#b4c5ec", piso: "#33456b" },
  dia: { marco: "#1b2b46", hueco: "#22365a", placa: "#3f5c8b", placa2: "#4b6ba0", linea: "#7895c4", detalle: "#1c2d4a", texto: "#dbe7fa", piso: "#51688f" },
};

/** Serie fija: la misma sala en cada visita. */
function serie(semilla: number) {
  let s = semilla;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

/** Qué lleva cada rack, de arriba hacia abajo (número = unidades de alto). */
type Pieza = "server" | "discos" | "switch" | "patch" | "pulso" | "texto" | "ups" | "tapa";
const ALTO: Record<Pieza, number> = { server: 1, discos: 2, switch: 1, patch: 1, pulso: 4, texto: 4, ups: 2, tapa: 1 };
const RACKS: Pieza[][] = [
  ["switch", "patch", "server", "server", "discos", "server", "discos", "server", "server", "ups", "ups"],
  ["server", "server", "discos", "discos", "tapa", "server", "server", "server", "discos", "ups"],
  ["patch", "switch", "tapa", "texto", "server", "server", "discos", "server", "ups"],
  ["discos", "discos", "discos", "server", "server", "switch", "patch", "server", "discos", "ups"],
  ["switch", "patch", "switch", "patch", "server", "server", "server", "discos", "tapa", "server", "server", "ups"],
  ["server", "discos", "pulso", "server", "server", "discos", "server", "server", "ups"],
];

function armar(w: number, h: number, alto: number, dpr: number): Plano {
  const piso = h - Math.round(alto * 0.13);
  // Los racks se ven enteros: su escala sale del alto de la sala (--sala, en styles.css).
  const k = Math.min(1.5, Math.max(0.7, (piso - h + alto) / 238));
  const techo = h - alto;
  const rw = 122 * k;
  const paso = rw + 7 * k;
  const n = Math.ceil(w / paso) + 1;
  const x0 = (w - n * paso) / 2;
  const r = serie(23);
  const leds: Led[] = [];
  const pantallas: Pantalla[] = [];
  const racks: Rack[] = [];
  const cables: Cable[] = [];
  type Placa = { x: number; y: number; w: number; h: number; tipo: Pieza };
  const placas: Placa[] = [];
  const u = 14.5 * k;

  for (let i = 0; i < n; i++) {
    const x = x0 + i * paso;
    racks.push({ x, w: rw });
    let y = techo + 17 * k;
    const px = x + 7 * k;
    const pw = rw - 14 * k;
    const luz = (lx: number, ly: number, tono: Tono, a = 2.6, b = 2.6) =>
      leds.push({ x: lx, y: ly, w: a * k, h: b * k, tono, v: 0.5 + r() * 5, f: r() * 6.3, rack: i });
    let puertos: Punto[] = [];
    for (const tipo of RACKS[i % RACKS.length]) {
      const ph = ALTO[tipo] * u - 2 * k;
      placas.push({ x: px, y, w: pw, h: ph, tipo });
      if (tipo === "server") {
        luz(px + 6 * k, y + ph / 2 - 1.3 * k, "ok");
        luz(px + 11 * k, y + ph / 2 - 1.3 * k, r() > 0.86 ? "warn" : "info");
      } else if (tipo === "discos") {
        const c = 10;
        for (let j = 0; j < c; j++) luz(px + 7 * k + (j * (pw - 12 * k)) / c + 2 * k, y + ph - 6 * k, r() > 0.93 ? "warn" : "ok", 3.4, 2);
      } else if (tipo === "switch" || tipo === "patch") {
        const c = 12;
        const fila = Array.from({ length: c }, (_, j) => ({ x: px + 9 * k + (j * (pw - 16 * k)) / c + 2.6 * k, y: y + ph / 2 + 1.5 * k }));
        if (tipo === "switch") fila.forEach((p) => luz(p.x - 1.3 * k, y + 1.8 * k, r() > 0.75 ? "info" : "ok", 2.6, 1.8));
        // Los cables cortos van de una bandeja a la de abajo.
        if (puertos.length)
          puertos.forEach((p, j) => {
            if (r() < 0.62) {
              const q = fila[Math.min(c - 1, Math.max(0, j + Math.round((r() - 0.5) * 5)))];
              cables.push({ x0: p.x, y0: p.y, x1: q.x, y1: q.y, caida: (6 + r() * 9) * k, color: CABLES[Math.floor(r() * 4)] });
            }
          });
        puertos = puertos.length ? [] : fila;
        y += ph + 2 * k;
        continue;
      } else if (tipo === "pulso" || tipo === "texto") {
        pantallas.push({ x: px + 7 * k, y: y + 5 * k, w: pw - 14 * k, h: ph - 10 * k, tipo, rack: i });
      } else if (tipo === "ups") {
        for (let j = 0; j < 5; j++) luz(px + pw - (32 - j * 5) * k, y + ph / 2 - 1.5 * k, "ok", 3.4, 3.4);
      }
      puertos = [];
      y += ph + 2 * k;
    }
  }

  const pintar = (p: (typeof PIEL)["noche"]) => {
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil((alto + 40 * k) * dpr);
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.translate(0, -(techo - 40 * k));
    const caja = (x: number, y: number, a: number, b: number, rad: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(x, y, a, b, rad);
      g.fill();
    };
    // Bandeja de cables que corre por encima de los racks.
    caja(-10, techo - 17 * k, w + 20, 9 * k, 0, p.marco);
    for (let x = 0; x < w; x += 16 * k) caja(x, techo - 15 * k, 10 * k, 5 * k, 1, p.placa);
    caja(0, techo + 3 * k, w, alto, 0, p.detalle);
    racks.forEach((rk, i) => {
      caja(rk.x + rk.w / 2 - 7 * k, techo - 9 * k, 14 * k, 10 * k, 0, p.marco);
      caja(rk.x, techo, rk.w, alto + 10, 4 * k, p.marco);
      caja(rk.x + 5 * k, techo + 15 * k, rk.w - 10 * k, alto, 1, p.hueco);
      g.fillStyle = p.texto;
      g.font = `600 ${8 * k}px "JetBrains Mono", ui-monospace, monospace`;
      g.fillText(`RACK ${String(i + 1).padStart(2, "0")}`, rk.x + 8 * k, techo + 10.5 * k);
    });
    for (const s of placas) {
      if (s.tipo === "tapa") {
        caja(s.x, s.y, s.w, s.h, 1.5 * k, p.detalle);
        continue;
      }
      caja(s.x, s.y, s.w, s.h, 1.5 * k, s.tipo === "discos" ? p.placa2 : p.placa);
      g.fillStyle = p.linea;
      g.fillRect(s.x, s.y, s.w, 0.8 * k);
      if (s.tipo === "server") {
        caja(s.x + 18 * k, s.y + s.h / 2 - 0.8 * k, 24 * k, 1.6 * k, 1, p.linea);
        for (let x = s.x + 50 * k; x < s.x + s.w - 6 * k; x += 4.4 * k) caja(x, s.y + 3.2 * k, 2 * k, s.h - 6.4 * k, 1, p.detalle);
      } else if (s.tipo === "discos") {
        for (let j = 0; j < 10; j++) caja(s.x + 6 * k + (j * (s.w - 12 * k)) / 10, s.y + 3 * k, (s.w - 12 * k) / 10 - 1.6 * k, s.h - 6 * k, 1, p.detalle);
      } else if (s.tipo === "switch" || s.tipo === "patch") {
        for (let j = 0; j < 12; j++) caja(s.x + 9 * k + (j * (s.w - 16 * k)) / 12, s.y + 4.4 * k, 5.2 * k, 5 * k, 0.8, p.detalle);
      } else if (s.tipo === "pulso" || s.tipo === "texto") {
        caja(s.x + 5 * k, s.y + 3 * k, s.w - 10 * k, s.h - 6 * k, 2 * k, "#050a16");
      } else if (s.tipo === "ups") {
        caja(s.x + 8 * k, s.y + 6 * k, 32 * k, s.h - 12 * k, 1.5 * k, p.detalle);
        for (let j = 0; j < 3; j++) caja(s.x + 46 * k, s.y + (7 + j * 4.4) * k, 18 * k, 1.4 * k, 1, p.linea);
      }
    }
    g.lineCap = "round";
    for (const l of cables) {
      g.strokeStyle = l.color;
      g.globalAlpha = 0.85;
      g.lineWidth = 1.7 * k;
      g.beginPath();
      g.moveTo(l.x0, l.y0);
      g.bezierCurveTo(l.x0, l.y0 + l.caida, l.x1, l.y1 + l.caida, l.x1, l.y1);
      g.stroke();
    }
    // Piso técnico: placas en perspectiva delante de los racks.
    g.globalAlpha = 1;
    caja(0, piso, w, h - piso, 0, p.piso);
    g.fillStyle = p.linea;
    g.fillRect(0, piso, w, 1.5);
    g.strokeStyle = p.marco;
    g.globalAlpha = 0.45;
    g.lineWidth = 1.5;
    for (let x = -w * 0.1; x < w * 1.1; x += 116 * k) {
      g.beginPath();
      g.moveTo(x, piso + 2);
      g.lineTo(x + (x - w / 2) * 0.16, h);
      g.stroke();
    }
    return c;
  };
  const sobrePiso = (l: { y: number; h: number }) => l.y + l.h < piso - 2;
  return { k, w, h, techo, piso, racks, leds: leds.filter(sobrePiso), pantallas: pantallas.filter(sobrePiso), noche: pintar(PIEL.noche), dia: pintar(PIEL.dia) };
}

/** Punto a una distancia dada sobre una línea quebrada. */
function sobre(ruta: Punto[], d: number): Punto {
  for (let i = 1; i < ruta.length; i++) {
    const a = ruta[i - 1];
    const b = ruta[i];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= l) return { x: a.x + ((b.x - a.x) * d) / (l || 1), y: a.y + ((b.y - a.y) * d) / (l || 1) };
    d -= l;
  }
  return ruta[ruta.length - 1];
}
/** Redondea las esquinas de una ruta de tramos rectos. */
function redondear(r: Punto[], radio: number): Punto[] {
  return r.flatMap((p, i) => {
    const a = r[i - 1];
    const b = r[i + 1];
    if (!a || !b) return [p];
    const la = Math.hypot(a.x - p.x, a.y - p.y) || 1;
    const lb = Math.hypot(b.x - p.x, b.y - p.y) || 1;
    const q = Math.min(radio, la / 2, lb / 2);
    const i0 = { x: p.x + ((a.x - p.x) * q) / la, y: p.y + ((a.y - p.y) * q) / la };
    const i1 = { x: p.x + ((b.x - p.x) * q) / lb, y: p.y + ((b.y - p.y) * q) / lb };
    return Array.from({ length: 7 }, (_, j) => {
      const t = j / 6;
      return { x: (1 - t) ** 2 * i0.x + 2 * t * (1 - t) * p.x + t * t * i1.x, y: (1 - t) ** 2 * i0.y + 2 * t * (1 - t) * p.y + t * t * i1.y };
    });
  });
}
const medirRuta = (r: Punto[]) => r.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r[i - 1].x, p.y - r[i - 1].y) : 0), 0);

type Props = {
  /** 0 = pleno día, 1 = noche cerrada. */
  sombra: number;
  estado: EstadoSala;
  /** Cambia con cada tecla: manda un paquete a un rack. */
  pulso: number;
  /** Último toque sobre la escena: suelta una onda. */
  onda: { x: number; y: number; id: number } | null;
  /** Si la sala está a oscuras: de noche a medias, y del todo cuando el equipo corta la luz. */
  ambiente: RefObject<Ambiente>;
};

export const SalaServidores = memo(function SalaServidores(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const vivo = useRef(props);
  const enviar = useRef<(() => void) | null>(null);
  const ondas = useRef<{ x: number; y: number; t0: number }[]>([]);
  const cambio = useRef(0);
  if (vivo.current.estado !== props.estado) cambio.current = typeof performance === "undefined" ? 0 : performance.now();
  vivo.current = props;

  useEffect(() => {
    if (props.pulso) enviar.current?.();
  }, [props.pulso]);
  useEffect(() => {
    if (props.onda) ondas.current = [...ondas.current.slice(-5), { x: props.onda.x, y: props.onda.y, t0: performance.now() }];
  }, [props.onda]);

  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const calma = quieto();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const sala = () => c.nextElementSibling?.clientHeight || 200;
    let plano = armar(c.clientWidth, c.clientHeight, sala(), dpr);
    const medir = () => {
      if (!c.clientWidth) return;
      c.width = c.clientWidth * dpr;
      c.height = c.clientHeight * dpr;
      plano = armar(c.clientWidth, c.clientHeight, sala(), dpr);
    };
    medir();

    const r = serie(7);
    const estrellas = Array.from({ length: 80 }, () => ({ x: r(), y: r() * 0.72, t: 0.4 + r() * 0.8, f: r() * 6.3, v: 0.6 + r() * 1.4 }));
    const mouse = { x: -999, y: -999 };
    const paquetes: Paquete[] = [];
    const golpe: number[] = [];
    let proximo = 0;
    let vio = -9999;
    let tendidos: Tendido[] = [];
    let centro: number | null = null;
    /** Cuánto se encendió el cable de cada campo (0 a 1). */
    const encendido = [0, 0];

    /** Busca el reloj, la tarjeta y los campos, y arma los cables que los unen con la sala. */
    const tender = () => {
      const o = c.getBoundingClientRect();
      const caja = (id: string) => {
        const b = document.getElementById(id)?.getBoundingClientRect();
        return b ? { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height } : null;
      };
      const k = plano.k;
      const yb = plano.techo - 12.5 * k;
      const reloj = caja("reloj-ingreso");
      const t = caja("tarjeta-ingreso");
      tendidos = [];
      const sumar = (ruta: Punto[], color: string, campo: 0 | 1 | null, llega = true) => tendidos.push({ ruta, largo: medirRuta(ruta), color, campo, llega });
      centro = t ? t.x + t.w / 2 : null;
      if (!t || !reloj) return;
      const alLado = t.x > reloj.x + reloj.w;
      [0.14, 0.5, 0.86].forEach((f, i) => {
        const x = reloj.x + reloj.w * f;
        const y = reloj.y + reloj.h;
        if (!alLado) {
          if (t.y > y && x > t.x && x < t.x + t.w) sumar([{ x, y }, { x, y: t.y + 2 }], CABLES[[0, 2, 1][i]], null, false);
          return;
        }
        if (yb - y < 6) return;
        const corre = (i - 1) * 34 * k;
        const medio = (y + yb) / 2;
        sumar(redondear([{ x, y }, { x, y: medio }, { x: x + corre, y: medio }, { x: x + corre, y: yb }], 12 * k), CABLES[[0, 2, 1][i]], null);
      });
      ([0, 1] as const).forEach((i) => {
        const color = CABLES[i ? 3 : 0];
        if (alLado) {
          const f = caja(i ? "password" : "username");
          const y = f ? f.y + f.h / 2 : t.y + t.h * (0.4 + i * 0.12);
          const x = t.x - (i ? 20 : 38) * k;
          sumar(redondear([{ x: t.x + 2, y }, { x, y }, { x, y: Math.max(yb, y + 10) }], 12 * k), color, i);
        } else if (t.y + t.h < yb - 6) {
          const x = t.x + t.w / 2 + (i ? 14 : -14);
          sumar([{ x, y: t.y + t.h - 2 }, { x, y: yb }], color, i);
        }
      });
    };
    const autocompleta = typeof CSS !== "undefined" && CSS.supports?.("selector(:autofill)");
    const completo = (i: number) => {
      const el = document.getElementById(i ? "password" : "username") as HTMLInputElement | null;
      return !!el && (el.value.length > 0 || (!!autocompleta && el.matches(":autofill")));
    };

    const aRack = (i: number, desde: Punto): Punto[] => {
      const rk = plano.racks[i];
      const x = rk.x + rk.w / 2;
      const yb = plano.techo - 12.5 * plano.k;
      return [desde, { x, y: yb }, { x, y: plano.techo + 6 * plano.k }];
    };
    const visibles = () => plano.racks.map((_, i) => i).filter((i) => plano.racks[i].x + plano.racks[i].w / 2 > 0 && plano.racks[i].x + plano.racks[i].w / 2 < plano.w);
    const azar = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
    const lanzar = (de: "campo" | "reloj" | "rack", vuelta = false) => {
      if (calma || document.hidden || paquetes.length > 40) return;
      const destino = azar(visibles());
      const escribe = document.activeElement?.id === "password" ? 1 : 0;
      const posibles = tendidos.filter((t) => (de === "campo" ? t.campo !== null : t.campo === null));
      const cable = de === "campo" ? (vivo.current.estado === "verificando" ? azar(posibles) : posibles.find((t) => t.campo === escribe)) : azar(posibles);
      let ruta: Punto[];
      let color = azar(CABLES);
      let llega = true;
      if (de !== "rack" && cable) {
        ruta = cable.llega ? [...cable.ruta, ...aRack(destino, cable.ruta[0]).slice(1)] : cable.ruta;
        color = cable.color;
        llega = cable.llega;
      } else {
        const origen = azar(visibles());
        if (origen === destino) return;
        ruta = [...aRack(origen, { x: 0, y: 0 }).slice(1).reverse(), ...aRack(destino, { x: 0, y: 0 }).slice(1)];
      }
      if (vuelta) ruta = [...ruta].reverse();
      const largo = medirRuta(ruta);
      paquetes.push({ ruta, largo, t0: performance.now(), ms: 260 + largo * 0.75, color, rack: vuelta || !llega ? null : destino });
    };
    enviar.current = () => lanzar("campo");

    const seguir = (e: PointerEvent) => {
      const b = c.getBoundingClientRect();
      mouse.x = e.clientX - b.left;
      mouse.y = e.clientY - b.top;
    };

    /** Traza una ruta hasta cierta distancia. */
    const trazar = (ruta: Punto[], hasta: number, color: string) => {
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(ruta[0].x, ruta[0].y);
      for (let i = 1, d = 0; i < ruta.length && d < hasta; i++) {
        d += Math.hypot(ruta[i].x - ruta[i - 1].x, ruta[i].y - ruta[i - 1].y);
        const p = d > hasta ? sobre(ruta, hasta) : ruta[i];
        g.lineTo(p.x, p.y);
      }
      g.stroke();
    };

    let previo = 0;
    let penumbra = 0;
    const dibujar = (ahora: number) => {
      const ms = calma ? 4000 : ahora;
      const { w, h, k } = plano;
      const dt = Math.min(100, Math.max(0, ahora - previo));
      previo = ahora;
      const { sombra: n, estado } = vivo.current;
      if (ahora - vio > 40) {
        tender();
        vio = ahora;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      // Estrellas (solo de noche)
      if (n > 0.3) {
        g.fillStyle = "#fff";
        for (const p of estrellas) {
          g.globalAlpha = (n - 0.3) * (0.45 + 0.35 * Math.sin((ms / 1000) * p.v + p.f));
          g.beginPath();
          g.arc(p.x * w, p.y * h, p.t, 0, 6.3);
          g.fill();
        }
      }

      // Ondas de los toques. El toque puede llegar con una hora apenas posterior al cuadro: nunca un radio negativo.
      ondas.current = ondas.current.filter((o) => ahora - o.t0 < 1500);
      const radio = (o: { t0: number }) => Math.max(0, ahora - o.t0) * 0.55;
      g.strokeStyle = n > 0.5 ? "#a9c6ff" : "#2f62b8";
      for (const o of ondas.current) {
        g.globalAlpha = 0.6 * (1 - radio(o) / 825);
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(o.x, o.y, radio(o), 0, 6.3);
        g.stroke();
      }

      // Cables: los del reloj siempre andan; los de la tarjeta se encienden al completar cada campo.
      const aviso = estado === "error" ? "#ff5d5d" : estado === "listo" ? "#4be3a0" : estado === "caido" ? "#ffa63d" : null;
      g.lineJoin = "round";
      g.lineCap = "round";
      g.globalAlpha = 1;
      for (const t of tendidos) {
        let hasta = t.largo;
        if (t.campo !== null) {
          const v = encendido[t.campo] + ((completo(t.campo) ? 1 : -1) * dt) / 380;
          encendido[t.campo] = calma ? (completo(t.campo) ? 1 : 0) : Math.min(1, Math.max(0, v));
          hasta *= encendido[t.campo];
        }
        g.lineWidth = 6 * k;
        trazar(t.ruta, t.largo, n > 0.5 ? "#0a1226" : "#1b2b46");
        g.lineWidth = 3.4 * k;
        if (hasta < t.largo) trazar(t.ruta, t.largo, "#6b7d9c");
        if (hasta > 0) trazar(t.ruta, hasta, aviso ?? t.color);
      }

      // Racks: la versión de día y la de noche se mezclan según la hora.
      const alto = plano.noche.height / dpr;
      g.globalAlpha = 1;
      g.drawImage(plano.dia, 0, h - alto, w, alto);
      if (n > 0) {
        g.globalAlpha = n;
        g.drawImage(plano.noche, 0, h - alto, w, alto);
      }

      const { corte, noche } = vivo.current.ambiente.current;
      const meta = corte ? 0.72 : noche ? 0.38 : 0;
      penumbra = calma ? meta : penumbra + (meta - penumbra) * Math.min(1, dt / (corte ? 60 : 400));
      if (penumbra > 0.01) {
        g.globalAlpha = penumbra;
        g.fillStyle = "#03060f";
        g.fillRect(0, plano.techo - 17 * k, w, h);
      }

      // Tono general según lo que esté pasando
      const pasado = ahora - cambio.current;
      const cx = centro ?? w / 2;
      const tonoDe = (rack: number): string | null => {
        if (estado === "error") return "#ff5d5d";
        if (estado === "caido") return "#ffa63d";
        if (estado === "listo") return calma || pasado * 2.4 > Math.abs(plano.racks[rack].x - cx) ? "#4be3a0" : null;
        return null;
      };
      for (const l of corte ? [] : plano.leds) {
        const forzado = tonoDe(l.rack);
        let cercania = Math.max(0, 1 - Math.hypot(l.x - mouse.x, l.y - mouse.y) / 90);
        for (const o of ondas.current) cercania = Math.max(cercania, 1 - Math.abs(Math.hypot(l.x - o.x, l.y - o.y) - radio(o)) / 60);
        const toque = Math.max(0, 1 - (ahora - (golpe[l.rack] ?? -9999)) / 520);
        const late = Math.sin((ms / 1000) * l.v + l.f) + Math.sin((ms / 1000) * l.v * 2.7 + l.f * 3);
        let a = late > -0.35 ? 0.95 : 0.22;
        if (estado === "error") a = 0.45 + 0.55 * Math.abs(Math.sin(pasado / 130));
        else if (estado === "caido") a = 0.35 + 0.4 * Math.abs(Math.sin(ms / 900));
        else if (forzado) a = 1;
        a = Math.max(a, toque, cercania);
        const color = forzado ?? LUZ[l.tono];
        g.fillStyle = color;
        if (toque > 0 || cercania > 0 || forzado) {
          g.globalAlpha = 0.28 * Math.max(toque, cercania, forzado ? a : 0);
          g.fillRect(l.x - 2.5 * k, l.y - 2.5 * k, l.w + 5 * k, l.h + 5 * k);
        }
        g.globalAlpha = a;
        g.fillRect(l.x, l.y, l.w, l.h);
      }

      // Pantallas: un trazo que late o renglones de consola que van subiendo.
      for (const p of corte ? [] : plano.pantallas) {
        const color = tonoDe(p.rack) ?? "#4be3a0";
        g.save();
        g.beginPath();
        g.rect(p.x, p.y, p.w, p.h);
        g.clip();
        if (p.tipo === "pulso") {
          g.globalAlpha = 0.95;
          g.strokeStyle = color;
          g.lineWidth = 1.5 * k;
          g.beginPath();
          for (let i = 0; i <= p.w; i += 2) {
            const f = ((i / k + ms / 22) % 46) / 46;
            const alza = f > 0.4 && f < 0.62 ? Math.sin(((f - 0.4) / 0.22) * Math.PI * 2) : 0;
            const y = p.y + p.h / 2 - alza * p.h * 0.36;
            if (i) g.lineTo(p.x + i, y);
            else g.moveTo(p.x, y);
          }
          g.stroke();
        } else {
          const paso = 6.5 * k;
          const cuenta = ms / 420;
          const base = Math.floor(cuenta);
          for (let j = 0; j < Math.ceil(p.h / paso) + 1; j++) {
            const azarFijo = (((base + j) * 7919) % 97) / 97;
            const y = p.y + (j - (cuenta - base)) * paso + 2 * k;
            g.globalAlpha = 0.85;
            g.fillStyle = color;
            g.fillRect(p.x + 2 * k, y, 3 * k, 2 * k);
            g.globalAlpha = 0.5;
            g.fillStyle = "#cfe0ff";
            g.fillRect(p.x + 8 * k, y, (0.2 + azarFijo * 0.65) * (p.w - 12 * k), 2 * k);
          }
        }
        g.restore();
      }

      // Paquetes en viaje
      const cada = estado === "verificando" ? 70 : estado === "caido" ? 1e9 : 420;
      if (ahora > proximo) {
        if (proximo) lanzar(estado === "verificando" ? "campo" : Math.random() < 0.55 ? "reloj" : "rack", Math.random() < 0.4);
        proximo = ahora + cada;
      }
      g.lineCap = "round";
      for (let i = paquetes.length - 1; i >= 0; i--) {
        const p = paquetes[i];
        const t = (ahora - p.t0) / p.ms;
        if (t >= 1) {
          if (p.rack !== null) golpe[p.rack] = ahora;
          paquetes.splice(i, 1);
          continue;
        }
        const d = Math.max(0, t) * p.largo;
        for (let j = 5; j >= 0; j--) {
          const q = sobre(p.ruta, Math.max(0, d - j * 5 * k));
          g.globalAlpha = (1 - j / 6) * 0.95;
          g.fillStyle = j === 0 ? "#ffffff" : p.color;
          g.beginPath();
          g.arc(q.x, q.y, (j === 0 ? 2.6 : 2.2) * k, 0, 6.3);
          g.fill();
        }
      }
      g.globalAlpha = 1;
    };

    let raf = 0;
    let lento = 0;
    const ciclo = (t: number) => {
      // Primero se pide el cuadro que sigue: si uno falla, la escena no queda congelada.
      raf = requestAnimationFrame(ciclo);
      dibujar(t);
    };
    if (calma) {
      dibujar(performance.now());
      lento = window.setInterval(() => dibujar(performance.now()), 700);
    } else {
      raf = requestAnimationFrame(ciclo);
      window.addEventListener("pointermove", seguir, { passive: true });
    }
    const ro = new ResizeObserver(medir);
    ro.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(lento);
      ro.disconnect();
      window.removeEventListener("pointermove", seguir);
      enviar.current = null;
    };
  }, []);

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 size-full" />;
});
