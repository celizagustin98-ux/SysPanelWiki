/** true si la persona pidió menos movimiento (en el sistema operativo o en Mi cuenta → Accesibilidad). */
export function quieto() {
  if (typeof window === "undefined") return true;
  return document.documentElement.classList.contains("a11y-quieto") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const SALIDA = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * Cierra el hueco de algo que se borró: la fila se achica hasta desaparecer y las de abajo suben.
 * Llamar cuando el servidor ya confirmó y ANTES de recargar la lista. Acepta un elemento o el id de `data-fila`.
 */
export async function colapsar(que: Element | string | null | undefined) {
  if (typeof document === "undefined" || !que || quieto()) return;
  const lista = typeof que === "string" ? [...document.querySelectorAll<HTMLElement>(`[data-fila="${CSS.escape(que)}"]`)] : [que as HTMLElement];
  const opciones: KeyframeAnimationOptions = { duration: 280, easing: SALIDA, fill: "forwards" };
  const cerrar = (el: HTMLElement) => {
    const h = el.offsetHeight;
    if (!h) return Promise.resolve();
    el.style.overflow = "hidden";
    return el.animate(
      [
        { height: `${h}px`, minHeight: "0", opacity: 1 },
        { opacity: 0, offset: 0.45 },
        { height: "0", minHeight: "0", opacity: 0, paddingBlock: "0", marginBlock: "0", borderBlockWidth: "0" },
      ],
      opciones,
    ).finished;
  };
  const fila = (tr: HTMLElement) =>
    // Una fila de tabla no se puede achicar directo: se achica lo que tiene cada celda.
    [...tr.children].flatMap((td) => [
      td.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0, paddingBlock: "0", lineHeight: "0", height: "0" }], opciones).finished,
      ...[...td.children].map((h) => cerrar(h as HTMLElement)),
    ]);
  try {
    await Promise.all(lista.flatMap((el) => (el.tagName === "TR" ? fila(el) : [cerrar(el)])));
  } catch {
    /* animación cancelada: la lista se recarga igual */
  }
}
