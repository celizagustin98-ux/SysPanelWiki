import type { EstadoSala } from "@/components/brand/SalaServidores";
import { CHARLAS, COSQUILLAS, ESPERA, LLAMADO, RESPUESTAS, SUELTAS, SUENIOS, TOQUES, delDia, type Momento } from "@/components/brand/equipo-guion";

/*
 * Motor del equipo de la sala: cada uno sigue la rutina del momento del día y, cada tanto, un director les hace
 * hacer un libreto (una charla o un lío). Los libretos son funciones que esperan con `esperar` e `ir`; si pasa
 * algo más importante (alguien ingresa, cambia la hora) se cortan y todo vuelve a su lugar.
 */

/** Lo que el lienzo de los racks necesita saber de la escena. */
export type Ambiente = { corte: boolean; noche: boolean };

export type Puesto = { min: number; max: number; piso: number; escalera?: boolean; guardia?: boolean; cama?: number };

type Pose = "trabaja" | "camina" | "corre" | "festeja" | "agarra" | "tapa" | "saluda" | "come" | "toma" | "duerme" | "cabecea" | "cae" | "baila" | "silla" | "apunta" | "limpia";
type Objeto = "taza" | "mate" | "pizza" | "matafuego" | "lampazo";
type Viaje = { x: number; vel: number; pose: Pose; ok: () => void; no: (e: Error) => void };
type Tecnico = Puesto & {
  i: number;
  nodo: HTMLElement;
  dibujo: SVGGElement;
  globo: HTMLElement;
  x: number;
  /** Altura sobre el piso (la escalera), en unidades del dibujo. */
  alto: number;
  dir: number;
  pose: Pose;
  /** Segundos que le quedan a una pose pasajera; mientras tanto no sigue la rutina. */
  fija: number;
  resta: number;
  destino: number | null;
  habla: number;
  /** Lo maneja un libreto. */
  ocupado: boolean;
  viaje: Viaje | null;
  toques: number[];
};
type Cosa = "escalera" | "mesa" | "gato" | "humo" | "charco" | "avion" | "notas" | "espuma";

class Cortado extends Error {}
const azar = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const entre = (a: number, b: number) => a + Math.random() * (b - a);
const ALTO_ESCALERA = 96;
const ESCALERA = 0.36;
export const SUCESOS = ["apagon", "humo", "cafe", "gato", "baile", "avion", "silla", "alarma"] as const;
type Suceso = (typeof SUCESOS)[number];

export function montarEquipo(raiz: HTMLElement, puestos: Puesto[], ambiente: Ambiente, inicio: { estado: EstadoSala; momento: Momento; calma: boolean; suceso: string | null }) {
  const { calma } = inicio;
  let estado: EstadoSala = "normal";
  let momento = inicio.momento;
  let ancho = 0;
  let sala = 0;
  let escala = 1;
  let chica = false;
  /** Hasta dónde se camina sin quedar detrás de la tarjeta, y su borde de abajo. */
  let tope = 0.92;
  let tarjeta = { x0: 0, x1: 0, bajo: -Infinity };
  const nacio = performance.now();
  let ultimaAccion = nacio;
  let ultimaClave = -1e9;
  let ultimaEscritura = -1e9;
  const cosa = Object.fromEntries([...raiz.querySelectorAll<HTMLElement>("[data-cosa]")].map((e) => [e.dataset.cosa, e])) as Record<Cosa, HTMLElement>;
  const gato = { x: -0.1, destino: -0.1, vel: 60, dir: 1, quieto: "sentado" as "sentado" | "duerme", visible: false };

  const gente: Tecnico[] = puestos.map((p, i) => {
    const nodo = raiz.querySelector<HTMLElement>(`[data-tec="${i}"]`)!;
    return { ...p, i, nodo, dibujo: nodo.querySelector<SVGGElement>(".tec")!, globo: raiz.querySelector<HTMLElement>(`[data-globo="${i}"]`)!, x: entre(p.min, p.max), alto: 0, dir: i % 2 ? 1 : -1, pose: "trabaja", fija: 0, resta: entre(1, 4), destino: null, habla: 0, ocupado: false, viaje: null, toques: [] };
  });

  // ── Ubicación ──
  const medir = () => {
    ancho = raiz.clientWidth || 1;
    sala = raiz.clientHeight;
    chica = window.innerWidth < 1024;
    escala = Math.min(1.5, Math.max(0.62, sala * 0.004));
    const o = raiz.getBoundingClientRect();
    const t = document.getElementById("tarjeta-ingreso")?.getBoundingClientRect();
    tarjeta = t ? { x0: t.left - o.left, x1: t.right - o.left, bajo: t.bottom - o.top } : { x0: 0, x1: 0, bajo: -Infinity };
    tope = !chica && t ? Math.min(0.92, (tarjeta.x0 - 20) / ancho) : 0.92;
    raiz.style.setProperty("--tec", String(escala));
    cosa.escalera.style.transform = `translate(${ESCALERA * ancho}px, ${-0.06 * sala}px)`;
    cosa.mesa.style.left = `${centro() * ancho}px`;
    cosa.mesa.style.width = `${(visibles().length * SEPARA + 34) * escala}px`;
    gente.forEach(ubicar);
  };
  const visibles = () => gente.filter((p) => p.nodo.offsetParent !== null);
  const SEPARA = 82;
  const centro = () => (chica ? 0.5 : tope * 0.5);
  const punta = (p: Tecnico) => {
    const acostado = p.pose === "duerme" || p.pose === "cae";
    const y = sala - p.piso * sala - (p.alto + (acostado ? 66 : 124)) * escala;
    const x = p.x * ancho - (p.pose === "duerme" ? 70 * escala : 0);
    const medio = p.globo.offsetWidth / 2 + 8;
    const bajo = x + medio > tarjeta.x0 && x - medio < tarjeta.x1 ? tarjeta.bajo : -Infinity;
    return { x: Math.min(ancho - medio, Math.max(medio, x)), y, bajo, tapado: y - 36 < bajo };
  };
  function ubicar(p: Tecnico) {
    p.nodo.style.transform = `translate(${(p.x * ancho).toFixed(1)}px, ${(-p.piso * sala - p.alto * escala).toFixed(1)}px)`;
    p.dibujo.style.transform = `scaleX(${p.dir})`;
    if (p.habla > 0) {
      const q = punta(p);
      p.globo.style.transform = `translate(${q.x.toFixed(1)}px, ${Math.max(q.y, q.bajo + 40).toFixed(1)}px)`;
    }
  }
  const posar = (p: Tecnico, pose: Pose) => {
    if (p.pose === pose) return;
    p.pose = pose;
    p.dibujo.dataset.pose = pose;
  };
  const llevar = (p: Tecnico, o: Objeto | null) => {
    if ((p.dibujo.dataset.objeto ?? "") !== (o ?? "")) p.dibujo.dataset.objeto = o ?? "";
  };
  const mostrar = (c: Cosa, x?: number) => {
    if (x !== undefined) cosa[c].style.left = `${x * ancho}px`;
    cosa[c].dataset.on = "1";
  };
  const ocultar = (c: Cosa) => delete cosa[c].dataset.on;

  // ── Globos ──
  const callar = (p: Tecnico) => {
    p.habla = 0;
    p.globo.hidden = true;
  };
  const decir = (p: Tecnico, texto: string, segundos = 1.5 + texto.length * 0.055) => {
    p.globo.firstElementChild!.textContent = texto;
    p.globo.hidden = false;
    p.habla = calma ? Infinity : segundos;
    ubicar(p);
  };
  const aLaVista = () => visibles().filter((p) => !punta(p).tapado);
  const despiertos = () => aLaVista().filter((p) => p.pose !== "duerme" && p.pose !== "cabecea");

  // ── Rutina según la hora ──
  type Lugar = { x: number; alto: number; pose: Pose; objeto: Objeto | null; dir?: number };
  const lugarFijo = (p: Tecnico): Lugar | null => {
    if (momento === "almuerzo" || momento === "merienda") {
      const v = visibles();
      const orden = [1, 4, 0, 2, 3].map((i) => gente[i]).filter((q) => v.includes(q));
      const n = orden.indexOf(p) - (orden.length - 1) / 2;
      const come = momento === "almuerzo";
      return { x: centro() + (n * SEPARA * escala) / ancho, alto: 0, pose: come ? "come" : "toma", objeto: come ? "pizza" : "mate", dir: n > 0 ? -1 : 1 };
    }
    if (momento === "noche") {
      if (p.escalera) return { x: ESCALERA, alto: ALTO_ESCALERA, pose: "cabecea", objeto: null, dir: 1 };
      if (p.cama) return { x: chica ? 0.46 : p.cama, alto: 0, pose: "duerme", objeto: null, dir: 1 };
      return null;
    }
    return p.escalera ? { x: ESCALERA, alto: ALTO_ESCALERA, pose: "trabaja", objeto: null } : null;
  };
  const quehacer = (p: Tecnico): [Pose, Objeto | null] => {
    if (momento === "noche") return ["toma", "taza"];
    if (momento === "manana" && p.i !== 2) return ["toma", "taza"];
    if (momento === "cierre" && p.guardia) return ["limpia", "lampazo"];
    return ["trabaja", null];
  };
  const tramo = (p: Tecnico): [number, number] => {
    if (momento === "noche" && p.guardia) return chica ? [0.58, 0.9] : [0.2, tope - 0.02];
    return [p.min, p.max];
  };
  /** Un paso de la rutina: llegar a su lugar y hacer lo que toca. */
  const rutina = (p: Tecnico, dt: number) => {
    const fijo = lugarFijo(p);
    const meta = fijo ? fijo.x : p.destino;
    const falta = meta === null ? 0 : (meta - p.x) * ancho;
    if (Math.abs(falta) > 1.5) {
      // Para moverse primero hay que bajar de la escalera.
      if (p.alto > 0) return subir(p, 0, dt);
      llevar(p, null);
      return caminar(p, falta, dt * 74, "camina");
    }
    if (fijo) {
      if (p.alto !== fijo.alto) return subir(p, fijo.alto, dt);
      p.x = fijo.x;
      llevar(p, fijo.objeto);
      posar(p, fijo.pose);
      if (fijo.dir) p.dir = fijo.dir;
      else if ((p.resta -= dt) < 0) {
        p.dir = -p.dir;
        p.resta = entre(5, 9);
      }
      return;
    }
    if (p.alto > 0) return subir(p, 0, dt);
    if (p.destino !== null) {
      p.destino = null;
      p.resta = entre(3, 7);
    }
    const [pose, objeto] = quehacer(p);
    posar(p, pose);
    llevar(p, objeto);
    if ((p.resta -= dt) < 0) p.destino = entre(...tramo(p));
  };
  const subir = (p: Tecnico, hasta: number, dt: number) => {
    posar(p, "camina");
    const d = hasta - p.alto;
    p.alto += Math.sign(d) * Math.min(Math.abs(d), dt * 70);
  };
  const caminar = (p: Tecnico, falta: number, paso: number, pose: Pose) => {
    posar(p, pose);
    p.dir = falta < 0 ? -1 : 1;
    p.x += (p.dir * Math.min(Math.abs(falta), paso * escala)) / ancho;
  };
  /** Pone a todos en su lugar sin caminar: al cargar la página o con movimiento reducido. */
  const acomodar = () => {
    for (const p of gente) {
      const fijo = lugarFijo(p);
      const [pose, objeto] = quehacer(p);
      const [a, b] = tramo(p);
      p.destino = null;
      p.x = fijo ? fijo.x : Math.min(b, Math.max(a, p.x));
      p.alto = fijo?.alto ?? 0;
      if (fijo?.dir) p.dir = fijo.dir;
      posar(p, fijo?.pose ?? pose);
      llevar(p, fijo ? fijo.objeto : objeto);
      ubicar(p);
    }
  };

  // ── Libretos ──
  type Espera = { resta: number; ok: () => void; no: (e: Error) => void };
  let esperas: Espera[] = [];
  let turno = 0;
  let enLibreto = false;
  const esperar = (segundos: number) => new Promise<void>((ok, no) => esperas.push({ resta: segundos, ok, no }));
  const ir = (p: Tecnico, x: number, vel = 74, pose: Pose = "camina") => new Promise<void>((ok, no) => (p.viaje = { x: Math.min(1.1, Math.max(-0.1, x)), vel, pose, ok, no }));
  const correr = (p: Tecnico, x: number) => ir(p, x, 190, "corre");
  const hablar = async (p: Tecnico, texto: string) => {
    decir(p, texto);
    await esperar(p.habla + 0.15);
  };
  const tomar = (...ps: Tecnico[]) =>
    ps.forEach((p) => {
      p.ocupado = true;
      p.fija = 0;
      llevar(p, null);
    });
  const todos = (pose: Pose, menos: Tecnico[] = []) => visibles().filter((p) => !menos.includes(p) && !p.escalera).forEach((p) => (tomar(p), posar(p, pose)));
  const ordenar = () => {
    for (const p of gente) {
      p.ocupado = false;
      p.viaje = null;
      p.destino = null;
      p.dibujo.dataset.grita = "";
    }
    (["humo", "charco", "avion", "notas", "espuma"] as Cosa[]).forEach(ocultar);
    corte(false);
    enLibreto = false;
  };
  const cortar = () => {
    turno++;
    const pendientes = [...esperas, ...gente.flatMap((p) => (p.viaje ? [p.viaje] : []))];
    esperas = [];
    ordenar();
    pendientes.forEach((e) => e.no(new Cortado()));
  };
  const actuar = (libreto: () => Promise<void>) => {
    cortar();
    const mio = turno;
    enLibreto = true;
    libreto()
      .catch((e) => {
        if (!(e instanceof Cortado)) console.error(e);
      })
      .finally(() => {
        if (mio === turno) ordenar();
      });
  };
  const corte = (si: boolean) => {
    ambiente.corte = si;
    raiz.dataset.luz = si ? "corte" : momento === "noche" ? "noche" : "";
    const reloj = document.getElementById("reloj-ingreso");
    if (reloj) reloj.dataset.corte = si ? "1" : "";
  };
  /** Dos o más que estén en el piso, y si se puede fuera de la tarjeta. */
  const elenco = (n: number) => {
    const v = visibles().filter((p) => p.alto === 0);
    const lista = v.sort((a, b) => Number(punta(a).tapado) - Number(punta(b).tapado) || Math.random() - 0.5);
    return lista.length >= n ? lista.slice(0, n) : null;
  };
  /** Un lugar del piso a la vista, lejos de los bordes. */
  const lado = (f: number) => (chica ? 0.12 : 0.05) + f * (tope - (chica ? 0.24 : 0.12));
  const mirarse = (a: Tecnico, b: Tecnico) => {
    a.dir = a.x <= b.x ? 1 : -1;
    b.dir = -a.dir;
  };

  const charla = async () => {
    const e = momento === "noche" ? null : elenco(2);
    if (!e) return;
    const [a, b] = e;
    const texto = azar(CHARLAS[momento] ?? CHARLAS.trabajo);
    // En la mesa y en la ronda de mate charlan desde su lugar.
    if (!lugarFijo(a)) {
      tomar(a, b);
      const [izq, der] = a.x <= b.x ? [a, b] : [b, a];
      const medio = Math.min(tope - 0.1, Math.max(0.12, (a.x + b.x) / 2));
      const d = (46 * escala) / ancho;
      await Promise.all([ir(izq, medio - d), ir(der, medio + d)]);
      mirarse(a, b);
      posar(a, "toma");
      posar(b, "toma");
    }
    for (const [quien, frase] of texto) await hablar(e[quien], frase);
  };

  const libretos: Record<Suceso, () => Promise<void>> = {
    // Alguien se enreda con un cable y deja la sala a oscuras.
    apagon: async () => {
      const e = elenco(2);
      if (!e) return;
      const [p, q] = e;
      tomar(p, q);
      await ir(p, lado(0.55), 110);
      posar(p, "cae");
      await esperar(0.3);
      corte(true);
      todos("agarra", [p]);
      await esperar(0.5);
      await hablar(q, "¡¿Quién apagó todo?!");
      await hablar(p, "Fui yo… me enredé con un cable");
      posar(p, "trabaja");
      await esperar(0.7);
      corte(false);
      todos("festeja");
      await hablar(q, "¡Volvió! Acá no pasó nada");
    },
    // Sale humo de un rack y llega el matafuego.
    humo: async () => {
      const e = elenco(2);
      if (!e) return;
      const [p, q] = e;
      const x = lado(0.62);
      tomar(p, q);
      mostrar("humo", x);
      q.dir = q.x < x ? 1 : -1;
      posar(q, "agarra");
      await hablar(q, "¡Sale humo del rack!");
      llevar(p, "matafuego");
      decir(p, "¡Permiso, permiso!");
      await correr(p, x - (74 * escala) / ancho);
      p.dir = 1;
      posar(p, "apunta");
      mostrar("espuma", x - (34 * escala) / ancho);
      await esperar(1.7);
      ocultar("humo");
      ocultar("espuma");
      llevar(p, null);
      posar(p, "saluda");
      await hablar(p, "Era la tostadora, tranquilos");
      posar(q, "trabaja");
      await hablar(q, "¿Quién enchufó una tostadora acá?");
    },
    cafe: async () => {
      const e = elenco(2);
      if (!e) return;
      const [p, q] = e;
      const x = lado(0.4);
      tomar(p, q);
      llevar(p, "taza");
      await ir(p, x);
      p.dir = 1;
      llevar(p, null);
      posar(p, "cae");
      mostrar("charco", x + (52 * escala) / ancho);
      await hablar(p, "¡Mi cafecito!");
      llevar(q, "lampazo");
      await correr(q, x + (96 * escala) / ancho);
      q.dir = -1;
      posar(q, "limpia");
      posar(p, "agarra");
      await hablar(q, "Tercera vez en la semana");
      ocultar("charco");
      await hablar(p, "El piso empezó");
    },
    gato: async () => {
      const e = elenco(2);
      if (!e) return;
      const [p, q] = e;
      Object.assign(gato, { visible: true, x: -0.05, destino: lado(0.5), vel: 80, quieto: "sentado" });
      await esperar(2.2);
      tomar(p, q);
      posar(p, "saluda");
      await hablar(p, "¿Y ese gato?");
      await hablar(q, "Vino por el mouse");
      const huye = p.x < lado(0.5) ? 1.08 : -0.08;
      gato.vel = 230;
      gato.destino = huye;
      decir(p, "¡Vení, michi!");
      await correr(p, lado(huye > 1 ? 0.95 : 0.05));
      posar(p, "agarra");
      await hablar(q, "Dejalo, trabaja más que vos");
      gato.visible = false;
    },
    baile: async () => {
      const e = elenco(2);
      if (!e) return;
      const [p, q] = e;
      tomar(p);
      posar(p, "saluda");
      await hablar(p, "¡Temazo! Subí el volumen");
      todos("baila");
      mostrar("notas", centro());
      await esperar(2.4);
      decir(q, "¡Ese pasito!");
      await esperar(3);
      ocultar("notas");
      todos("trabaja");
      await hablar(p, "Disimulen, disimulen");
    },
    avion: async () => {
      const e = elenco(2);
      if (!e) return;
      const [p, q] = e;
      tomar(p, q);
      mirarse(p, q);
      posar(q, "trabaja");
      q.dir = p.dir;
      posar(p, "saluda");
      await esperar(0.5);
      const alto = (p.piso * sala + 100 * escala) | 0;
      const a = cosa.avion;
      mostrar("avion", p.x);
      const dx = (q.x - p.x) * ancho;
      a.animate(
        [
          { transform: `translate(0px, ${-alto}px) scaleX(${Math.sign(dx) || 1}) rotate(-14deg)` },
          { transform: `translate(${dx * 0.5}px, ${-alto - 60 * escala}px) scaleX(${Math.sign(dx) || 1}) rotate(0deg)` },
          { transform: `translate(${dx}px, ${-alto}px) scaleX(${Math.sign(dx) || 1}) rotate(18deg)` },
        ],
        { duration: 1400, easing: "ease-in-out", fill: "forwards" },
      );
      posar(p, "trabaja");
      await esperar(1.35);
      ocultar("avion");
      posar(q, "agarra");
      await hablar(q, "¡Eh! ¿Quién fue?");
      p.dir = -p.dir;
      await hablar(p, "El viento, seguro");
    },
    silla: async () => {
      const e = elenco(2);
      if (!e) return;
      const [p, q] = e;
      tomar(p, q);
      await Promise.all([ir(p, lado(0), 130), ir(q, lado(0.45))]);
      decir(p, "¡Abran cancha!", 1.6);
      posar(q, "agarra");
      await ir(p, lado(1), 330, "silla");
      p.dir = -1;
      posar(p, "festeja");
      await hablar(p, "¡Récord del pasillo!");
      posar(q, "trabaja");
      await hablar(q, "Esa silla tiene ticket abierto");
    },
    // De noche: suena algo, saltan todos y era el despertador.
    alarma: async () => {
      const guardia = gente.find((p) => p.guardia)!;
      const otros = visibles().filter((p) => p !== guardia);
      tomar(guardia, ...otros);
      posar(guardia, "agarra");
      guardia.dibujo.dataset.grita = "1";
      await hablar(guardia, "¡Alarma! ¡Arriba todos!");
      otros.forEach((p) => posar(p, "agarra"));
      await esperar(0.4);
      await hablar(azar(otros), "¡¿Qué se cayó?!");
      guardia.dibujo.dataset.grita = "";
      posar(guardia, "saluda");
      await hablar(guardia, "Era mi despertador, perdón");
      await hablar(azar(otros), "Mañana cobramos horas extras");
    },
  };
  const posibles = (): Suceso[] => {
    if (momento === "noche") return ["alarma", "gato"];
    if (momento === "almuerzo" || momento === "merienda") return ["gato"];
    return ["apagon", "humo", "cafe", "gato", "baile", "avion", "silla"];
  };
  // Con `?suceso=humo` se ve un lío puntual sin esperar a que toque.
  let pedido = SUCESOS.find((s) => s === inicio.suceso);
  let hechos: Suceso[] = [];
  const lio = () => {
    // No se repite uno hasta que pasaron los demás.
    let quedan = posibles().filter((s) => !hechos.includes(s));
    if (!quedan.length) {
      hechos = [];
      quedan = posibles();
    }
    const s = pedido ?? azar(quedan);
    pedido = undefined;
    hechos.push(s);
    actuar(libretos[s]);
  };

  // ── Director ──
  let proximaFrase = pedido ? 6 : 1.6;
  let proximoLio = pedido ? 1.6 : entre(9, 14);
  /** Mientras alguien escribe no hay líos: que no distraigan. */
  const escribiendo = () => performance.now() - ultimaEscritura < 6000;
  const frase = () => {
    if (estado === "caido") {
      const p = azar(despiertos());
      return p && decir(p, azar(RESPUESTAS.caido));
    }
    if (!enLibreto && !escribiendo() && momento !== "noche" && Math.random() < 0.42) return actuar(charla);
    const fiesta = delDia(new Date());
    const p = azar(aLaVista());
    if (!p) return;
    if (p.pose === "duerme" || p.pose === "cabecea") return decir(p, azar(SUENIOS));
    const lista = performance.now() - ultimaAccion > 40_000 && Math.random() < 0.3 ? ESPERA : fiesta.length && Math.random() < 0.2 ? fiesta : SUELTAS[momento];
    decir(p, azar(lista));
  };

  const moverGato = (dt: number) => {
    const duerme = momento === "noche" && !enLibreto;
    if (duerme && !gato.visible && !calma) Object.assign(gato, { visible: true, x: chica ? 0.16 : 0.24, destino: chica ? 0.16 : 0.24 });
    if (!duerme && !enLibreto) {
      if (momento === "almuerzo" && !gato.visible && !calma) Object.assign(gato, { visible: true, x: -0.05, vel: 60 });
      // En el almuerzo se queda al lado de la mesa, por si cae algo.
      if (momento === "almuerzo") gato.destino = Math.max(0.03, centro() - ((visibles().length * SEPARA * 0.5 + 62) * escala) / ancho);
      else if (gato.visible && gato.destino > -0.08) Object.assign(gato, { destino: -0.08, vel: 90 });
    }
    gato.quieto = duerme ? "duerme" : "sentado";
    const falta = (gato.destino - gato.x) * ancho;
    const anda = Math.abs(falta) > 1.5;
    if (anda) {
      gato.dir = falta < 0 ? -1 : 1;
      gato.x += (gato.dir * Math.min(Math.abs(falta), dt * gato.vel * escala)) / ancho;
    } else if (gato.destino <= -0.08) gato.visible = false;
    cosa.gato.hidden = !gato.visible;
    cosa.gato.dataset.pose = anda ? "camina" : gato.quieto;
    cosa.gato.style.transform = `translate(${(gato.x * ancho).toFixed(1)}px, ${(-0.015 * sala).toFixed(1)}px) scaleX(${gato.dir})`;
  };

  let raf = 0;
  let antes = performance.now();
  const ciclo = (ahora: number) => {
    raf = requestAnimationFrame(ciclo);
    const dt = Math.min(0.05, Math.max(0, (ahora - antes) / 1000));
    antes = ahora;
    const listas = esperas.filter((e) => (e.resta -= dt) <= 0);
    if (listas.length) {
      esperas = esperas.filter((e) => e.resta > 0);
      listas.forEach((e) => e.ok());
    }
    if (estado === "normal" || estado === "caido") {
      if (!enLibreto && !gente.some((p) => p.habla > 0) && (proximaFrase -= dt) < 0) {
        proximaFrase = entre(1.6, 3.6);
        frase();
      }
      if (estado === "normal" && !enLibreto && !escribiendo() && (proximoLio -= dt) < 0) {
        proximoLio = momento === "noche" ? entre(24, 38) : entre(13, 22);
        lio();
      }
    }
    for (const p of gente) {
      if (p.habla > 0 && (p.habla -= dt) <= 0) callar(p);
      if (p.viaje) {
        const v = p.viaje;
        const falta = (v.x - p.x) * ancho;
        if (p.alto > 0) subir(p, 0, dt);
        else if (Math.abs(falta) > 1.5) caminar(p, falta, dt * v.vel, v.pose);
        else {
          p.viaje = null;
          v.ok();
        }
      } else if (p.fija > 0) p.fija -= dt;
      else if (!p.ocupado) rutina(p, dt);
      ubicar(p);
    }
    moverGato(dt);
  };

  // ── Lo que pasa afuera ──
  const pasajera = (p: Tecnico, pose: Pose, segundos: number) => {
    if (calma) return;
    llevar(p, null);
    posar(p, pose);
    p.fija = segundos;
  };
  const cambiarEstado = (e: EstadoSala) => {
    if (e === estado) return;
    const antesEra = estado;
    estado = e;
    ultimaAccion = performance.now();
    if (e === "verificando") return;
    if (e === "normal") {
      if (calma || antesEra === "caido") gente.forEach(callar);
      return;
    }
    cortar();
    gente.forEach(callar);
    const dormian = momento === "noche";
    if (e !== "caido") visibles().forEach((p) => pasajera(p, e === "listo" ? "festeja" : "agarra", e === "listo" ? 6 : 1.9));
    const p = azar(aLaVista().filter((q) => q.pose !== "duerme"));
    if (p) decir(p, azar(e === "listo" ? RESPUESTAS.listo : e === "caido" ? RESPUESTAS.caido : dormian ? RESPUESTAS.errorNoche : RESPUESTAS.error));
  };
  const vestir = () => {
    ambiente.noche = momento === "noche";
    corte(false);
    if (momento === "almuerzo") mostrar("mesa");
    else ocultar("mesa");
  };
  const cambiarMomento = (m: Momento) => {
    if (m === momento) return;
    momento = m;
    cortar();
    hechos = [];
    gente.forEach(callar);
    vestir();
    proximaFrase = 3;
    // Al cargar, la hora real llega un instante después: ahí todos aparecen ya en su lugar.
    if (calma || performance.now() - nacio < 1500) return acomodar();
    if (estado === "normal") {
      const p = azar(aLaVista());
      if (p) decir(p, LLAMADO[m]);
    }
  };
  const tocar = (i: number) => {
    if (estado === "listo") return;
    const p = gente[i];
    const ahora = performance.now();
    ultimaAccion = ahora;
    p.toques = [...p.toques.filter((t) => ahora - t < 4000), ahora];
    const dormia = p.pose === "duerme" || p.pose === "cabecea";
    gente.forEach(callar);
    if (p.toques.length >= 4) {
      if (!p.ocupado) pasajera(p, "baila", 1.6);
      return decir(p, azar(COSQUILLAS));
    }
    if (!p.ocupado && momento !== "almuerzo") pasajera(p, dormia ? "agarra" : "saluda", dormia ? 2.6 : 1.5);
    decir(p, azar(momento === "noche" ? TOQUES.noche! : (TOQUES[momento] ?? TOQUES.trabajo)));
  };
  const tocarGato = () => {
    if (calma) return;
    ultimaAccion = performance.now();
    const p = azar(despiertos());
    Object.assign(gato, { vel: 230, destino: gato.x > 0.3 ? -0.08 : gato.x + 0.22 });
    if (p && !enLibreto) decir(p, "¡No asustes al gato!");
  };
  /** Cuando se va a escribir la contraseña, se tapan los ojos. */
  const alEnfocar = (e: FocusEvent) => {
    ultimaAccion = performance.now();
    if ((e.target as HTMLElement | null)?.id !== "password" || calma || estado !== "normal" || momento === "noche" || momento === "almuerzo") return;
    if (ultimaAccion - ultimaClave < 15_000) return;
    ultimaClave = ultimaAccion;
    cortar();
    gente.forEach(callar);
    visibles().forEach((p) => pasajera(p, "tapa", 2.4));
    const p = azar(aLaVista());
    if (p) decir(p, azar(RESPUESTAS.clave));
  };
  const alEscribir = () => (ultimaEscritura = ultimaAccion = performance.now());

  medir();
  vestir();
  acomodar();
  const t = window.setTimeout(() => {
    medir();
    if (calma) acomodar();
  }, 1200);
  const ro = new ResizeObserver(() => {
    medir();
    if (calma) acomodar();
  });
  ro.observe(raiz);
  const card = document.getElementById("tarjeta-ingreso");
  if (card) ro.observe(card);
  document.addEventListener("focusin", alEnfocar);
  document.addEventListener("input", alEscribir);
  cambiarEstado(inicio.estado);
  if (!calma) raf = requestAnimationFrame(ciclo);

  return {
    cambiarEstado,
    cambiarMomento,
    tocar,
    tocarGato,
    fin() {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
      ro.disconnect();
      document.removeEventListener("focusin", alEnfocar);
      document.removeEventListener("input", alEscribir);
      cortar();
    },
  };
}
