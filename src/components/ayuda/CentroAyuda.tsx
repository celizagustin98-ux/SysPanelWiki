import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Boxes,
  BriefcaseBusiness,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  DatabaseBackup,
  FileDown,
  History,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Lightbulb,
  Printer,
  QrCode,
  Rocket,
  Search,
  Send,
  Server,
  Settings2,
  Smartphone,
  Ticket,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/lib/auth";
import { getMarca } from "@/lib/brand";
import { GUIA, type SeccionGuia } from "@/lib/guia";
import { ESTILO_DOC, escHtml, imprimirHtml } from "@/lib/imprimir";
import { cn } from "@/lib/utils";

const ICONOS: Record<string, LucideIcon> = {
  Rocket,
  LayoutDashboard,
  Ticket,
  Boxes,
  QrCode,
  ClipboardList,
  Printer,
  CalendarClock,
  BookOpen,
  BriefcaseBusiness,
  KeyRound,
  History,
  Inbox,
  Settings2,
  Server,
  UserRound,
  Send,
  Smartphone,
  DatabaseBackup,
};

/** Sin tildes y en minúsculas, para buscar "camara" y encontrar "cámara". */
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Resalta las coincidencias de la búsqueda dentro de un texto. */
function Resaltado({ texto, q }: { texto: string; q: string }) {
  if (!q) return <>{texto}</>;
  const n = normal(texto);
  const b = normal(q);
  const partes: { t: string; m: boolean }[] = [];
  let i = 0;
  for (let j = n.indexOf(b); j >= 0 && b; j = n.indexOf(b, i)) {
    if (j > i) partes.push({ t: texto.slice(i, j), m: false });
    partes.push({ t: texto.slice(j, j + b.length), m: true });
    i = j + b.length;
  }
  if (i < texto.length) partes.push({ t: texto.slice(i), m: false });
  return (
    <>
      {partes.map((p, k) =>
        p.m ? (
          <mark key={k} className="rounded-sm bg-primary/25 px-0.5 text-foreground">
            {p.t}
          </mark>
        ) : (
          <span key={k}>{p.t}</span>
        ),
      )}
    </>
  );
}

/** Genera la guía completa como documento para imprimir o guardar en PDF. */
function descargarGuia(secciones: SeccionGuia[]) {
  const marca = getMarca();
  const fecha = new Date().toLocaleDateString("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const indice = secciones
    .map((s, i) => `<li><span>${i + 1}.</span> ${escHtml(s.titulo)}</li>`)
    .join("");
  const cuerpo = secciones
    .map(
      (s, i) => `<section class="sec">
      <h2><span>${i + 1}</span>${escHtml(s.titulo)}</h2>
      <p class="resumen">${escHtml(s.resumen)}</p>
      ${
        s.pasos?.length
          ? `<ol class="pasos">${s.pasos.map((p) => `<li><strong>${escHtml(p.titulo)}.</strong> ${escHtml(p.detalle)}</li>`).join("")}</ol>`
          : ""
      }
      ${s.consejos?.length ? `<div class="tips"><b>Consejos</b><ul>${s.consejos.map((c) => `<li>${escHtml(c)}</li>`).join("")}</ul></div>` : ""}
    </section>`,
    )
    .join("");
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Centro de ayuda · ${escHtml(marca.nombre)}</title><style>${ESTILO_DOC}
    .portada { min-height: 240mm; display: flex; flex-direction: column; justify-content: center; page-break-after: always; }
    .portada .marca { font-size: 11px; letter-spacing: 3px; text-transform: uppercase; color: ${marca.color}; font-weight: 700; }
    .portada h1 { font-size: 34px; margin: 10px 0 6px; }
    .portada p { color: #555; font-size: 13px; margin: 0; }
    .indice { margin-top: 28px; columns: 2; font-size: 12px; padding: 0; list-style: none; }
    .indice li { padding: 3px 0; } .indice span { color: ${marca.color}; font-weight: 700; display: inline-block; width: 22px; }
    .sec { page-break-inside: avoid; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid #e5e5e5; }
    .sec h2 { font-size: 16px; margin: 0 0 6px; display: flex; align-items: center; gap: 8px; }
    .sec h2 span { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 6px; background: ${marca.color}; color: #fff; font-size: 11px; }
    .resumen { font-size: 12px; color: #333; margin: 0 0 8px; }
    .pasos { font-size: 11.5px; line-height: 1.5; margin: 0; padding-left: 18px; } .pasos li { margin-bottom: 3px; }
    .tips { margin-top: 8px; background: #f5f8fa; border-left: 3px solid ${marca.color}; padding: 6px 10px; font-size: 11px; }
    .tips ul { margin: 4px 0 0; padding-left: 16px; }
  </style></head><body>
    <div class="portada">
      <div class="marca">${escHtml(marca.nombre)} · ${escHtml(marca.area)}</div>
      <h1>Manual de uso</h1>
      <p>Cómo se usa cada módulo, paso a paso. Actualizado al ${escHtml(fecha)}.</p>
      <ol class="indice">${indice}</ol>
    </div>
    ${cuerpo}
    <div class="pie">${escHtml(marca.pie)} · Manual de uso</div>
  </body></html>`;
  imprimirHtml(html, "Manual-de-uso");
}

/**
 * Centro de ayuda: temas navegables, buscador (sin tildes) y descarga en PDF.
 * Los temas de administración se ven solo si la persona es administradora.
 */
export function CentroAyuda({
  temaInicial,
  onTema,
}: {
  temaInicial?: string | null;
  onTema?: (id: string) => void;
}) {
  const { isAdmin } = useAuth();
  const secciones = useMemo(() => GUIA.filter((s) => !s.soloAdmin || isAdmin), [isAdmin]);
  const indiceDe = (id?: string | null) =>
    Math.max(
      0,
      secciones.findIndex((s) => s.id === id),
    );
  const [actual, setActual] = useState(() => indiceDe(temaInicial));
  const [q, setQ] = useState("");
  useEffect(() => setActual(indiceDe(temaInicial)), [temaInicial, secciones]); // eslint-disable-line react-hooks/exhaustive-deps

  const ir = (i: number) => {
    setActual(i);
    setQ("");
    onTema?.(secciones[i].id);
  };

  // Búsqueda: en títulos, resúmenes, pasos y consejos.
  const resultados = useMemo(() => {
    const b = normal(q.trim());
    if (b.length < 2) return null;
    return secciones
      .map((s, i) => {
        const pasos = (s.pasos ?? []).filter((p) => normal(`${p.titulo} ${p.detalle}`).includes(b));
        const enCabecera = normal(
          `${s.titulo} ${s.resumen} ${(s.consejos ?? []).join(" ")}`,
        ).includes(b);
        return { s, i, pasos, puntos: (enCabecera ? 3 : 0) + pasos.length };
      })
      .filter((r) => r.puntos > 0)
      .sort((a, b2) => b2.puntos - a.puntos);
  }, [q, secciones]);

  const sec = secciones[actual] ?? secciones[0];
  const Icono = ICONOS[sec.icono] ?? BookOpen;

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
      <aside className="panel space-y-2 p-2 lg:sticky lg:top-20">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar: tóner, restaurar, QR…"
            className="pl-8 pr-8"
            aria-label="Buscar en la ayuda"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label="Limpiar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        {/* En el celular, un selector compacto: así el tema queda a la vista sin bajar toda la lista. */}
        <div className="lg:hidden">
          <Select
            value={sec.id}
            onValueChange={(id) =>
              ir(
                Math.max(
                  0,
                  secciones.findIndex((s) => s.id === id),
                ),
              )
            }
          >
            <SelectTrigger aria-label="Elegir tema">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {secciones.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.titulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <nav className="hidden gap-0.5 lg:grid" aria-label="Temas de ayuda">
          {secciones.map((s, i) => {
            const I = ICONOS[s.icono] ?? BookOpen;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => ir(i)}
                aria-current={i === actual && !resultados ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors",
                  i === actual && !resultados
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <I className="size-4 shrink-0" />
                <span className="truncate">{s.titulo}</span>
              </button>
            );
          })}
        </nav>
        <Button
          variant="outline"
          className="hidden w-full lg:flex"
          onClick={() => descargarGuia(secciones)}
        >
          <FileDown /> Descargar manual en PDF
        </Button>
      </aside>

      {resultados ? (
        <section className="panel space-y-3 p-5 sm:p-6" aria-live="polite">
          <p className="text-sm text-muted-foreground">
            {resultados.length
              ? `${resultados.length} tema${resultados.length === 1 ? "" : "s"} con «${q.trim()}»`
              : `No encontré nada con «${q.trim()}». Probá con otra palabra.`}
          </p>
          {resultados.map(({ s, i, pasos }) => {
            const I = ICONOS[s.icono] ?? BookOpen;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => ir(i)}
                className="fila-clic block w-full rounded-xl border border-border/70 p-3 text-left"
              >
                <p className="flex items-center gap-2 font-semibold">
                  <I className="size-4 text-primary" /> <Resaltado texto={s.titulo} q={q.trim()} />
                </p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  <Resaltado texto={s.resumen} q={q.trim()} />
                </p>
                {pasos.slice(0, 3).map((p) => (
                  <p key={p.titulo} className="mt-1.5 text-[13px]">
                    <b>
                      <Resaltado texto={p.titulo} q={q.trim()} />:
                    </b>{" "}
                    <span className="text-muted-foreground">
                      <Resaltado texto={p.detalle} q={q.trim()} />
                    </span>
                  </p>
                ))}
              </button>
            );
          })}
        </section>
      ) : (
        <article key={sec.id} className="panel p-5 rise-in sm:p-6">
          <header className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icono className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="eyebrow">
                Tema {actual + 1} de {secciones.length}
              </p>
              <h2 className="text-xl font-semibold tracking-tight">{sec.titulo}</h2>
            </div>
          </header>
          <p className="mt-3 text-sm leading-relaxed text-foreground/85">{sec.resumen}</p>

          {sec.pasos && (
            <ol className="mt-5 grid gap-2.5 md:grid-cols-2">
              {sec.pasos.map((p, i) => (
                <li
                  key={p.titulo}
                  className="flex gap-3 rounded-xl border border-border/70 bg-muted/20 p-3"
                >
                  <span className="num grid size-6 shrink-0 place-items-center rounded-md bg-primary text-[11px] font-semibold text-primary-foreground">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{p.titulo}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                      {p.detalle}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {sec.consejos && (
            <div className="mt-4 rounded-xl border border-info/30 bg-info/8 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-info">
                <Lightbulb className="size-3.5" /> Consejos
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[13px]">
                {sec.consejos.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}

          <footer className="mt-5 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
            <Button
              variant="ghost"
              size="sm"
              disabled={actual === 0}
              onClick={() => ir(actual - 1)}
              className="min-w-0"
            >
              <ChevronLeft />{" "}
              <span className="truncate">
                {actual > 0 ? secciones[actual - 1].titulo : "Anterior"}
              </span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={actual === secciones.length - 1}
              onClick={() => ir(actual + 1)}
              className="min-w-0"
            >
              <span className="truncate">
                {actual < secciones.length - 1 ? secciones[actual + 1].titulo : "Siguiente"}
              </span>{" "}
              <ChevronRight />
            </Button>
          </footer>
          <Button
            variant="outline"
            className="mt-3 w-full lg:hidden"
            onClick={() => descargarGuia(secciones)}
          >
            <FileDown /> Descargar manual en PDF
          </Button>
        </article>
      )}
    </div>
  );
}
