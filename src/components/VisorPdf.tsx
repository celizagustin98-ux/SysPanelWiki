import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Loader2, Minus, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

// pdf.js se carga recién cuando hace falta (la build "legacy" también anda en tablets y celulares viejos).
let pdfjs: Promise<typeof import("pdfjs-dist")> | null = null;
export function cargarPdfjs() {
  pdfjs ??= Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib as unknown as typeof import("pdfjs-dist");
  });
  return pdfjs;
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/** Sin tildes y en minúsculas, letra por letra (así los índices coinciden con el texto original). */
function normalLetras(t: string) {
  let s = "";
  for (const c of t) {
    const n = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    s += n.length === 1 ? n : c.toLowerCase().slice(0, 1) || " ";
  }
  return s;
}

type RegistroResaltado = { set: (n: string, h: unknown) => void; delete: (n: string) => void };
const registroResaltado = (): RegistroResaltado | null =>
  typeof CSS !== "undefined" && "highlights" in CSS
    ? ((CSS as unknown as { highlights: RegistroResaltado }).highlights ?? null)
    : null;

/** Resalta lo buscado dentro de las capas de texto ya dibujadas (CSS Custom Highlight API). */
function resaltar(raiz: HTMLElement | null, termino: string) {
  const registro = registroResaltado();
  if (!registro) return;
  const b = normalLetras(termino.trim());
  if (!raiz || b.length < 2) {
    registro.delete("pdf-busqueda");
    return;
  }
  const rangos: Range[] = [];
  raiz.querySelectorAll(".textLayer span").forEach((span) => {
    const nodo = span.firstChild;
    if (!nodo || nodo.nodeType !== Node.TEXT_NODE) return;
    const texto = normalLetras(nodo.textContent ?? "");
    for (let i = texto.indexOf(b); i >= 0; i = texto.indexOf(b, i + b.length)) {
      const r = document.createRange();
      r.setStart(nodo, i);
      r.setEnd(nodo, Math.min(i + b.length, nodo.textContent?.length ?? 0));
      rangos.push(r);
    }
  });
  const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (H) registro.set("pdf-busqueda", new H(...rangos));
}

/**
 * Visor de PDF propio: dibuja cada página en un canvas, así se ve igual en celulares, tablets
 * y navegadores sin visor integrado (Thorium, Android, etc.), donde un <iframe> queda en blanco.
 * Encima de cada página va la capa de texto: se puede seleccionar y copiar, y buscar con resaltado.
 */
export function VisorPdf({ src, className }: { src: string; className?: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [error, setError] = useState("");
  const [ancho, setAncho] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [buscar, setBuscar] = useState("");
  const [termino, setTermino] = useState("");
  const [coincidencias, setCoincidencias] = useState<{ pagina: number; veces: number }[] | null>(
    null,
  );
  const [actual, setActual] = useState(0);
  const [buscando, setBuscando] = useState(false);
  const textos = useRef<Map<number, string>>(new Map());

  useEffect(() => {
    let vivo = true;
    let abierto: PdfDoc | null = null;
    setDoc(null);
    setError("");
    setCoincidencias(null);
    setTermino("");
    textos.current = new Map();
    (async () => {
      const lib = await cargarPdfjs();
      const datos = new Uint8Array(await (await fetch(src)).arrayBuffer());
      abierto = await lib.getDocument({ data: datos, isEvalSupported: false }).promise;
      if (vivo) setDoc(abierto);
      else void abierto.destroy();
    })().catch(() => vivo && setError("No se pudo mostrar el PDF. Probá descargarlo."));
    return () => {
      vivo = false;
      void abierto?.destroy();
      registroResaltado()?.delete("pdf-busqueda");
    };
  }, [src]);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cada vez que una página termina de dibujar su capa de texto, se vuelve a resaltar.
  const alDibujar = useCallback(() => resaltar(caja.current, termino), [termino]);
  // Con llaves: el efecto no debe devolver nada (si devolviera un valor, React lo tomaría como limpieza al salir).
  useEffect(() => {
    alDibujar();
  }, [alDibujar]);

  const irA = (pagina: number) =>
    caja.current
      ?.querySelector(`[data-pagina="${pagina}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });

  const ejecutarBusqueda = async (e?: FormEvent) => {
    e?.preventDefault();
    const b = normalLetras(buscar.trim());
    if (!doc || b.length < 2) {
      setCoincidencias(null);
      setTermino("");
      return;
    }
    setBuscando(true);
    const res: { pagina: number; veces: number }[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      let t = textos.current.get(p);
      if (t === undefined) {
        const contenido = await (await doc.getPage(p)).getTextContent();
        t = normalLetras(contenido.items.map((i) => ("str" in i ? i.str : "")).join(" "));
        textos.current.set(p, t);
      }
      let veces = 0;
      for (let i = t.indexOf(b); i >= 0; i = t.indexOf(b, i + b.length)) veces++;
      if (veces) res.push({ pagina: p, veces });
    }
    setBuscando(false);
    setCoincidencias(res);
    setTermino(buscar.trim());
    setActual(0);
    if (res[0]) irA(res[0].pagina);
  };
  const mover = (d: number) => {
    if (!coincidencias?.length) return;
    const n = (actual + d + coincidencias.length) % coincidencias.length;
    setActual(n);
    irA(coincidencias[n].pagina);
  };
  const total = coincidencias?.reduce((s, c) => s + c.veces, 0) ?? 0;

  const paso = (d: number) =>
    setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + d))]);

  return (
    <div className={cn("relative flex flex-col bg-muted", className)}>
      <div className="flex flex-wrap items-center justify-end gap-1 border-b border-border bg-card px-2 py-1.5">
        {doc && (
          <span className="mr-auto pl-1 text-xs text-muted-foreground">
            {doc.numPages} {doc.numPages === 1 ? "página" : "páginas"}
          </span>
        )}
        <form onSubmit={ejecutarBusqueda} className="flex items-center gap-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              placeholder="Buscar en el PDF"
              aria-label="Buscar en el PDF"
              className="h-8 w-40 rounded-md border border-input bg-background pl-7 pr-6 text-xs outline-none focus:ring-2 focus:ring-ring/40 sm:w-48"
            />
            {(buscar || coincidencias) && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setBuscar("");
                  setTermino("");
                  setCoincidencias(null);
                }}
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          {buscando ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : coincidencias ? (
            <>
              <span className="num px-1 text-xs text-muted-foreground" aria-live="polite">
                {total
                  ? `${total} en ${coincidencias.length} pág. · ${actual + 1}/${coincidencias.length}`
                  : "Sin resultados"}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => mover(-1)}
                disabled={!total}
                aria-label="Anterior"
              >
                <ChevronUp className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => mover(1)}
                disabled={!total}
                aria-label="Siguiente"
              >
                <ChevronDown className="size-4" />
              </Button>
            </>
          ) : null}
        </form>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={() => paso(-1)}
          disabled={zoom === ZOOMS[0]}
          aria-label="Alejar"
        >
          <Minus />
        </Button>
        <button
          type="button"
          className="num w-12 text-center text-xs text-muted-foreground"
          onClick={() => setZoom(1)}
          title="Ajustar al ancho"
        >
          {Math.round(zoom * 100)}%
        </button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={() => paso(1)}
          disabled={zoom === ZOOMS[ZOOMS.length - 1]}
          aria-label="Acercar"
        >
          <Plus />
        </Button>
      </div>
      <div ref={caja} className="min-h-0 flex-1 overflow-auto p-2 sm:p-4">
        {error ? (
          <p className="py-16 text-center text-sm text-muted-foreground">{error}</p>
        ) : !doc || !ancho ? (
          <div className="grid h-full min-h-40 place-items-center text-muted-foreground">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-3">
            {Array.from({ length: doc.numPages }, (_, i) => (
              <Pagina
                key={i}
                doc={doc}
                numero={i + 1}
                ancho={Math.max(200, ancho - 16) * zoom}
                // Las páginas con resultados se dibujan aunque estén lejos, para poder ir a ellas.
                forzar={!!coincidencias?.some((c) => c.pagina === i + 1)}
                onTexto={alDibujar}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Una página: se dibuja recién cuando se acerca a la pantalla. Encima lleva su capa de texto. */
function Pagina({
  doc,
  numero,
  ancho,
  forzar,
  onTexto,
}: {
  doc: PdfDoc;
  numero: number;
  ancho: number;
  forzar: boolean;
  onTexto: () => void;
}) {
  const marco = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState(ancho * 1.414);
  const [visible, setVisible] = useState(numero <= 2);
  const onTextoRef = useRef(onTexto);
  onTextoRef.current = onTexto;

  useEffect(() => {
    if (forzar) setVisible(true);
  }, [forzar]);

  useEffect(() => {
    const el = marco.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), {
      rootMargin: "600px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let tarea: { cancel: () => void } | null = null;
    let capaTexto: { cancel: () => void } | null = null;
    let vivo = true;
    void (async () => {
      const [lib, pagina] = await Promise.all([cargarPdfjs(), doc.getPage(numero)]);
      const el = lienzo.current;
      const div = capa.current;
      if (!vivo || !el || !div) return;
      const base = pagina.getViewport({ scale: 1 });
      const escala = ancho / base.width;
      const vista = pagina.getViewport({ scale: escala });
      // Nitidez en pantallas de alta densidad, con tope para no agotar la memoria del celular.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.floor(vista.width * dpr);
      el.height = Math.floor(vista.height * dpr);
      setAlto(vista.height);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      const render = pagina.render({
        canvasContext: ctx,
        viewport: vista,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      tarea = render;
      render.promise.catch(() => undefined);
      // Capa de texto: invisible, pero se puede seleccionar, copiar y resaltar.
      try {
        div.replaceChildren();
        div.style.setProperty("--scale-factor", String(escala));
        const tl = new lib.TextLayer({
          textContentSource: await pagina.getTextContent(),
          container: div,
          viewport: vista,
        });
        capaTexto = tl;
        await tl.render();
        if (vivo) onTextoRef.current();
      } catch {
        /* PDF escaneado (sin texto) o página cancelada: queda solo la imagen */
      }
    })();
    return () => {
      vivo = false;
      tarea?.cancel();
      capaTexto?.cancel();
    };
  }, [doc, numero, ancho, visible]);

  return (
    <div
      ref={marco}
      data-pagina={numero}
      className="relative scroll-mt-2"
      style={{ width: ancho, height: alto }}
    >
      <canvas
        ref={lienzo}
        className="block rounded-sm bg-white shadow-sm"
        style={{ width: ancho, height: alto }}
        aria-label={`Página ${numero}`}
      />
      <div ref={capa} className="textLayer" />
    </div>
  );
}
