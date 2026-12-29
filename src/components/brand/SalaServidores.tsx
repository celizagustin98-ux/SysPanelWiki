import { memo, useEffect, useRef } from "react";
import { quieto } from "@/lib/movimiento";

/*
 * Lienzo del ingreso: arriba una red de equipos y abajo una fila de racks. Unos cables van de los racks a la
 * tarjeta de ingreso y por ellos viajan los datos. Los racks cuentan lo que pasa: reciben paquetes al escribir,
 * se ponen rojos si la clave está mal, verdes en cadena al entrar, y ámbar si el servidor no responde.
 */

export type EstadoSala = "normal" | "verificando" | "error" | "listo" | "caido";

type Tono = "ok" | "info" | "warn";
type Led = { x: number; y: number; w: number; h: number; tono: Tono; v: number; f: number; rack: number };
type Pantalla = { x: number; y: number; w: number; h: number; tipo: "pulso" | "texto"; rack: number };
type Cable = { x0: number; y0: number; x1: number; y1: number; caida: number; color: string };
type Rack = { x: number; w: number };
type Plano = { k: number; w: number; h: number; techo: number; racks: Rack[]; leds: Led[]; pantallas: Pantalla[]; noche: HTMLCanvasElement; dia: HTMLCanvasElement };
type Punto = { x: number; y: number };
type Paquete = { ruta: Punto[]; largo: number; t0: number; ms: number; color: string; rack: number | null };

const CABLES = ["#4f8dff", "#ffc24a", "#3fd39a", "#c58bff"];
const LUZ: Record<Tono, string> = { ok: "#4be3a0", info: "#6fb0ff", warn: "#ffbf4d" };
const PIEL = {
  noche: { marco: "#060a17", hueco: "#0b1229", placa: "#273561", placa2: "#304175", linea: "#4a609c", detalle: "#0a1126", texto: "#b4c5ec" },
  dia: { marco: "#1b2b46", hueco: "#22365a", placa: "#3f5c8b", placa2: "#4b6ba0", linea: "#7895c4", detalle: "#1c2d4a", texto: "#dbe7fa" },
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
  ["switch", "patch", "switch", "patch", "server", "server", "server", "discos", "server", "ups"],
  ["server", "discos", "pulso", "server", "server", "discos", "server", "server", "ups"],
];

function armar(w: number, h: number, dpr: number): Plano {
  const k = w < 640 ? 0.78 : h > 940 ? 1.3 : 1;
  // Un quinto de la pantalla (algo menos en el celular): el mismo lugar que deja libre el contenido (ver `pb` en routes/auth.tsx).
  const alto = Math.round(w < 640 ? Math.max(84, h * 0.16) : Math.min(256, Math.max(104, h * 0.2)));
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
    return c;
  };
  return { k, w, h, techo, racks, leds, pantallas, noche: pintar(PIEL.noche), dia: pintar(PIEL.dia) };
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
const medirRuta = (r: Punto[]) => r.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r[i - 1].x, p.y - r[i - 1].y) : 0), 0);

type Props = {
  /** 0 = pleno día, 1 = noche cerrada. */
  sombra: number;
  estado: EstadoSala;
  /** Cambia con cada tecla: manda un paquete a un rack. */
  pulso: number;
  /** Último toque sobre la escena: suelta una onda. */
  onda: { x: number; y: number; id: number } | null;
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
    if (props.onda) ondas.current.push({ x: props.onda.x, y: props.onda.y, t0: performance.now() });
  }, [props.onda]);

  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const calma = quieto();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let plano = armar(c.clientWidth, c.clientHeight, dpr);
    const medir = () => {
      if (!c.clientWidth) return;
      c.width = c.clientWidth * dpr;
      c.height = c.clientHeight * dpr;
      plano = armar(c.clientWidth, c.clientHeight, dpr);
    };
    medir();

    const r = serie(7);
    const nodos = Array.from({ length: 54 }, () => ({ x: r(), y: r() * 0.7, t: 1.3 + r() * 1.5, f: r() * 6.3 }));
    const estrellas = Array.from({ length: 80 }, () => ({ x: r(), y: r() * 0.72, t: 0.4 + r() * 0.8, f: r() * 6.3, v: 0.6 + r() * 1.4 }));
    const mouse = { x: -999, y: -999 };
    const paquetes: Paquete[] = [];
    const golpe: number[] = [];
    let proximo = 0;
    let vio = -9999;
    let reloj: { x: number; y: number; w: number; h: number } | null = null;
    let tarjeta: { x: number; y: number; abajo: boolean } | null = null;

    // Entrada de los cables a la tarjeta: por el costado si hay lugar, por abajo en pantallas angostas.
    const buscarTarjeta = () => {
      const rj = document.getElementById("reloj-ingreso")?.getBoundingClientRect();
      const base = c.getBoundingClientRect();
      reloj = rj ? { x: rj.left - base.left, y: rj.top - base.top, w: rj.width, h: rj.height } : null;
      const el = document.getElementById("tarjeta-ingreso");
      if (!el) return (tarjeta = null);
      const b = el.getBoundingClientRect();
      const o = c.getBoundingClientRect();
      if (b.left - o.left > 90) tarjeta = { x: b.left - o.left, y: b.top - o.top + b.height * 0.5, abajo: false };
      else if (b.bottom - o.top < plano.techo - 24) tarjeta = { x: b.left - o.left + b.width / 2, y: b.bottom - o.top, abajo: true };
      else tarjeta = null;
    };
    /** Recorrido del cable `i` entre la tarjeta y la bandeja. */
    const subida = (i: number): Punto[] => {
      if (!tarjeta) return [];
      const k = plano.k;
      const sep = (i - 1.5) * 6 * k;
      const yb = plano.techo - 12.5 * k;
      if (tarjeta.abajo) return [{ x: tarjeta.x + sep, y: tarjeta.y - 2 }, { x: tarjeta.x + sep, y: yb }];
      const x = tarjeta.x - 34 * k + sep;
      const y = tarjeta.y + sep;
      const q = 16 * k + sep;
      const curva = Array.from({ length: 7 }, (_, j) => {
        const a = (j / 6) * (Math.PI / 2);
        return { x: x + q - q * Math.sin(a), y: y + q - q * Math.cos(a) };
      });
      return [{ x: tarjeta.x + 2, y }, ...curva, { x, y: yb }];
    };
    const aRack = (i: number, desde: Punto): Punto[] => {
      const rk = plano.racks[i];
      const x = rk.x + rk.w / 2;
      const yb = plano.techo - 12.5 * plano.k;
      return [desde, { x, y: yb }, { x, y: plano.techo + 6 * plano.k }];
    };
    const visibles = () => plano.racks.map((_, i) => i).filter((i) => plano.racks[i].x + plano.racks[i].w / 2 > 0 && plano.racks[i].x + plano.racks[i].w / 2 < plano.w);
    const azar = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
    const lanzar = (deTarjeta: boolean, vuelta = false) => {
      if (calma || document.hidden || paquetes.length > 40) return;
      const destino = azar(visibles());
      const cual = Math.floor(Math.random() * 4);
      let ruta: Punto[];
      if (deTarjeta && tarjeta) {
        const s = subida(cual);
        ruta = [...s, ...aRack(destino, s[s.length - 1]).slice(1)];
      } else {
        const origen = azar(visibles());
        if (origen === destino) return;
        ruta = [...aRack(origen, { x: 0, y: 0 }).slice(1).reverse(), ...aRack(destino, { x: 0, y: 0 }).slice(1)];
      }
      if (vuelta) ruta = [...ruta].reverse();
      const largo = medirRuta(ruta);
      paquetes.push({ ruta, largo, t0: performance.now(), ms: 260 + largo * 0.75, color: CABLES[cual], rack: vuelta ? null : destino });
    };
    enviar.current = () => lanzar(true);

    const seguir = (e: PointerEvent) => {
      const b = c.getBoundingClientRect();
      mouse.x = e.clientX - b.left;
      mouse.y = e.clientY - b.top;
    };

    /** Detrás del reloj la red y las estrellas casi no se ven, y aparecen de a poco al alejarse. */
    const claro = (x: number, y: number) => {
      if (!reloj) return 1;
      const d = Math.hypot(x - Math.max(reloj.x, Math.min(x, reloj.x + reloj.w)), y - Math.max(reloj.y, Math.min(y, reloj.y + reloj.h)));
      return 0.12 + 0.88 * Math.min(1, d / 70);
    };

    const dibujar = (ahora: number) => {
      const ms = calma ? 4000 : ahora;
      const { w, h, k, techo } = plano;
      const { sombra: n, estado } = vivo.current;
      if (ahora - vio > 400) {
        buscarTarjeta();
        vio = ahora;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      // Estrellas (solo de noche)
      if (n > 0.3) {
        g.fillStyle = "#fff";
        for (const p of estrellas) {
          g.globalAlpha = claro(p.x * w, p.y * h) * (n - 0.3) * (0.45 + 0.35 * Math.sin((ms / 1000) * p.v + p.f));
          g.beginPath();
          g.arc(p.x * w, p.y * h, p.t, 0, 6.3);
          g.fill();
        }
      }

      // Red de equipos: nodos que derivan apenas y se enlazan con los vecinos.
      const tinta = n > 0.5 ? "#a9c6ff" : "#2f62b8";
      const cuantos = w < 640 ? 22 : 54;
      const alcance = w < 640 ? 95 : Math.min(200, w * 0.125);
      ondas.current = ondas.current.filter((o) => ahora - o.t0 < 1500);
      const pts = nodos.slice(0, cuantos).map((p) => {
        const x = p.x * w + Math.sin(ms / 5200 + p.f) * 12;
        const y = p.y * h + Math.cos(ms / 6100 + p.f * 2) * 10;
        let luz = Math.max(0, 1 - Math.hypot(x - mouse.x, y - mouse.y) / 210);
        for (const o of ondas.current) luz = Math.max(luz, 1 - Math.abs(Math.hypot(x - o.x, y - o.y) - (ahora - o.t0) * 0.55) / 70);
        return { x, y, t: p.t, luz, ve: claro(x, y) };
      });
      g.lineWidth = 1;
      g.strokeStyle = tinta;
      for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > alcance) continue;
          // El enlace vale lo que su tramo más tapado: así ninguno cruza los números.
          const ve = Math.min(a.ve, b.ve, claro((a.x + b.x) / 2, (a.y + b.y) / 2), claro(a.x * 0.75 + b.x * 0.25, a.y * 0.75 + b.y * 0.25), claro(a.x * 0.25 + b.x * 0.75, a.y * 0.25 + b.y * 0.75));
          g.globalAlpha = ve * (1 - d / alcance) * (0.3 + 0.6 * Math.max(a.luz, b.luz));
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.stroke();
          // Un dato que va y viene por algunos enlaces
          if ((i * 7 + j) % 5 === 0) {
            const t = (ms / 2600 + ((i * 13 + j * 5) % 10) / 10) % 1;
            g.globalAlpha = ve * Math.sin(t * Math.PI) * 0.9;
            g.fillStyle = tinta;
            g.beginPath();
            g.arc(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 1.5, 0, 6.3);
            g.fill();
          }
        }
      g.fillStyle = tinta;
      for (const p of pts) {
        g.globalAlpha = p.ve * (0.55 + 0.45 * p.luz);
        g.beginPath();
        g.arc(p.x, p.y, p.t + p.luz * 1.8, 0, 6.3);
        g.fill();
      }
      for (const o of ondas.current) {
        const e = ahora - o.t0;
        g.globalAlpha = 0.6 * (1 - e / 1500);
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(o.x, o.y, e * 0.55, 0, 6.3);
        g.stroke();
      }

      // Cables de la bandeja a la tarjeta
      if (tarjeta) {
        g.lineJoin = "round";
        g.lineCap = "butt";
        for (let i = 0; i < 4; i++) {
          const s = subida(i);
          g.beginPath();
          s.forEach((p, j) => (j ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
          g.globalAlpha = 1;
          g.lineWidth = 3 * k;
          g.strokeStyle = CABLES[i];
          g.stroke();
          g.globalAlpha = 0.08 + 0.22 * n;
          g.strokeStyle = "#050a18";
          g.stroke();
        }
      }

      // Racks: la versión de día y la de noche se mezclan según la hora.
      const alto = plano.noche.height / dpr;
      g.globalAlpha = 1;
      g.drawImage(plano.dia, 0, h - alto, w, alto);
      if (n > 0) {
        g.globalAlpha = n;
        g.drawImage(plano.noche, 0, h - alto, w, alto);
      }

      // Tono general según lo que esté pasando
      const pasado = ahora - cambio.current;
      const cx = tarjeta?.x ?? w / 2;
      const tonoDe = (rack: number): string | null => {
        if (estado === "error") return "#ff5d5d";
        if (estado === "caido") return "#ffa63d";
        if (estado === "listo") return calma || pasado * 2.4 > Math.abs(plano.racks[rack].x - cx) ? "#4be3a0" : null;
        return null;
      };
      for (const l of plano.leds) {
        const forzado = tonoDe(l.rack);
        const cercania = Math.max(0, 1 - Math.hypot(l.x - mouse.x, l.y - mouse.y) / 90);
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
      for (const p of plano.pantallas) {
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
        if (proximo) lanzar(estado === "verificando" || Math.random() < 0.25, estado === "verificando" ? Math.random() < 0.5 : Math.random() < 0.5);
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
      dibujar(t);
      raf = requestAnimationFrame(ciclo);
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
