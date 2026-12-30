import type { EstadoSala } from "@/components/brand/SalaServidores";
import { Descifrado } from "@/components/Vivo";

/** Segmentos encendidos (a-g) de cada cifra. */
const CIFRAS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
const ANCHO = 130;
const ALTO = 180;
const G = 25;

const horizontal = (y: number) => {
  const m = G / 2;
  return `${2},${y} ${2 + m},${y - m} ${ANCHO - 2 - m},${y - m} ${ANCHO - 2},${y} ${ANCHO - 2 - m},${y + m} ${2 + m},${y + m}`;
};
const vertical = (x: number, a: number, b: number) => {
  const m = G / 2;
  return `${x},${a + 2} ${x + m},${a + 2 + m} ${x + m},${b - 2 - m} ${x},${b - 2} ${x - m},${b - 2 - m} ${x - m},${a + 2 + m}`;
};
const [izq, der, arr, med, aba] = [G / 2, ANCHO - G / 2, G / 2, ALTO / 2, ALTO - G / 2];
const FORMA: [string, string][] = [
  ["a", horizontal(arr)],
  ["g", horizontal(med)],
  ["d", horizontal(aba)],
  ["f", vertical(izq, arr, med)],
  ["b", vertical(der, arr, med)],
  ["e", vertical(izq, med, aba)],
  ["c", vertical(der, med, aba)],
];

/**
 * El reloj del ingreso: una pantalla colgada del techo, conectada a los racks (los cables los dibuja
 * SalaServidores, que la busca por su id). Toma el color de lo que pasa con el acceso.
 */
export function RelojSala({ now, mirando, estado }: { now: Date | null; mirando: number | null; estado: EstadoSala }) {
  const h = mirando !== null ? Math.floor(mirando) : (now?.getHours() ?? 12);
  const m = mirando !== null ? Math.floor((mirando % 1) * 60) : (now?.getMinutes() ?? 0);
  const s = now?.getSeconds() ?? 0;
  const saludo = h < 6 ? "Buenas noches" : h < 13 ? "Buen día" : h < 20 ? "Buenas tardes" : "Buenas noches";
  const dos = (n: number) => String(n).padStart(2, "0");
  const cifras = [...dos(h), ...dos(m)].map(Number);
  return (
    <section className="dark entra relative mx-auto w-full max-w-md text-foreground sm:max-w-xl lg:mx-0 lg:max-w-[min(56rem,92vh)]" data-estado={estado}>
      <span aria-hidden className="reloj-tensor left-[42%]" />
      <span aria-hidden className="reloj-tensor left-[82%]" />
      <div id="reloj-ingreso" className="reloj-sala">
        <div className="flex items-baseline justify-between gap-4 text-base font-semibold sm:text-xl">
          <p>{now ? <Descifrado texto={saludo} /> : "\u00a0"}</p>
          <p className="num text-sm text-muted-foreground sm:text-base">{now && mirando === null ? `${dos(s)} s` : "\u00a0"}</p>
        </div>
        <p className="sr-only">{now ? `Son las ${dos(h)}:${dos(m)}` : ""}</p>
        <svg viewBox="0 0 652 180" className="my-3 block w-full sm:my-4" aria-hidden>
          {cifras.map((c, i) => (
            <g key={i} transform={`translate(${[0, 150, 372, 522][i]} 0)`}>
              {FORMA.map(([k, puntos]) => (
                <polygon key={k} points={puntos} className="reloj-seg" data-on={!!now && CIFRAS[c].includes(k)} />
              ))}
            </g>
          ))}
          <g className="reloj-dos-puntos">
            <circle cx="326" cy="56" r="12" className="reloj-seg" data-on={!!now} />
            <circle cx="326" cy="124" r="12" className="reloj-seg" data-on={!!now} />
          </g>
        </svg>
        <div className="h-1 overflow-hidden rounded-full bg-foreground/15" aria-hidden>
          <div className="reloj-barra h-full origin-left rounded-full transition-transform duration-1000 ease-linear" style={{ transform: `scaleX(${s / 59})`, transitionDuration: s === 0 ? "300ms" : undefined }} />
        </div>
        <p className="mt-2.5 text-sm font-medium first-letter:uppercase sm:text-base">
          {mirando !== null ? "Soltá para volver a la hora de ahora" : (now?.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) ?? "\u00a0")}
        </p>
      </div>
    </section>
  );
}
