import { useQuery } from "@tanstack/react-query";
import { Mail, Phone, Users } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api/client";
import { getMarca } from "@/lib/brand";
import { escHtml, imprimirHtml } from "@/lib/imprimir";

type Persona = {
  id: string;
  full_name: string;
  cargo: string | null;
  telefono: string | null;
  interno: string | null;
  avatar_url: string | null;
  email: string | null;
};

const normal = (t: unknown) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const iniciales = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

/** Personas del área (de Mi perfil): nombre, puesto, interno, teléfono y correo, con la misma búsqueda de arriba. */
export function DirectorioPersonas({ q, tactil }: { q: string; tactil: boolean }) {
  const { data = [] } = useQuery({
    queryKey: ["directorio_personas"],
    staleTime: 5 * 60_000,
    queryFn: async () => ((await api.rpc("directorio_personas")).data ?? []) as Persona[],
  });
  const t = normal(q.trim());
  const lista = data.filter(
    (p) =>
      !t ||
      [p.full_name, p.cargo, p.interno, p.telefono, p.email].some((v) => normal(v).includes(t)),
  );
  if (!data.length || (t && !lista.length)) return null;

  const copiar = async (texto: string, aviso: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(aviso);
    } catch {
      /* sin portapapeles */
    }
  };

  const titulo = (
    <span className="eyebrow flex items-center gap-1.5">
      <Users className="size-3.5" /> Personas del área ({lista.length})
    </span>
  );
  // Sin búsqueda queda plegado (para no tapar los internos); buscando, se muestra abierto.
  return (
    <details className="group space-y-2" open={!!t}>
      <summary className="cursor-pointer list-none">{titulo}</summary>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {lista.map((p) => (
          <li key={p.id} className="panel flex items-center gap-3 p-3">
            <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/12 font-mono text-xs font-semibold text-primary">
              {p.avatar_url ? (
                <img src={p.avatar_url} alt="" className="size-full object-cover" />
              ) : (
                iniciales(p.full_name)
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{p.full_name}</span>
              <span className="block truncate text-xs text-muted-foreground">{p.cargo || "—"}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                {p.interno &&
                  (tactil ? (
                    <a href={`tel:${p.interno}`} className="num font-semibold text-primary">
                      Int. {p.interno}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="num font-semibold text-primary hover:underline"
                      onClick={() => void copiar(p.interno!, `Interno ${p.interno} copiado`)}
                    >
                      Int. {p.interno}
                    </button>
                  ))}
                {p.telefono && (
                  <a
                    href={`tel:${p.telefono.replace(/[^\d+]/g, "")}`}
                    className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <Phone className="size-3" /> {p.telefono}
                  </a>
                )}
                {p.email && (
                  <a
                    href={`mailto:${p.email}`}
                    className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
                    title={p.email}
                  >
                    <Mail className="size-3" /> correo
                  </a>
                )}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Guía de internos para imprimir y pegar: agrupada por sector, en tres columnas. */
export function imprimirGuiaInternos(filas: { sector: string; nombre: string; interno: string }[]) {
  const marca = getMarca();
  const porSector = new Map<string, typeof filas>();
  for (const f of [...filas].sort(
    (a, b) => a.sector.localeCompare(b.sector, "es") || a.nombre.localeCompare(b.nombre, "es"),
  ))
    porSector.set(f.sector, [...(porSector.get(f.sector) ?? []), f]);
  const bloques = [...porSector.entries()]
    .map(
      ([s, fs]) =>
        `<section><h2>${escHtml(s)}</h2><table>${fs.map((f) => `<tr><td>${escHtml(f.nombre)}</td><td class="n">${escHtml(f.interno)}</td></tr>`).join("")}</table></section>`,
    )
    .join("");
  imprimirHtml(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Guía de internos</title><style>
      @page{size:A4;margin:10mm}body{font-family:system-ui,Segoe UI,sans-serif;color:#111;margin:0}
      header{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid ${marca.color};margin-bottom:4mm;padding-bottom:2mm}
      header h1{font-size:16pt;margin:0}header span{font-size:9pt;color:#666}
      .cols{columns:3;column-gap:6mm}section{break-inside:avoid;margin-bottom:4mm}
      h2{font-size:9.5pt;margin:0 0 1mm;color:${marca.color};text-transform:uppercase;letter-spacing:.5px}
      table{width:100%;border-collapse:collapse;font-size:9pt}td{padding:.6mm 0;border-bottom:1px dotted #ccc}
      td.n{text-align:right;font-weight:700;font-variant-numeric:tabular-nums;width:14mm}
    </style></head><body><header><h1>Guía de internos</h1><span>${escHtml(marca.nombre)} · ${new Date().toLocaleDateString("es-AR")}</span></header><div class="cols">${bloques}</div></body></html>`,
    "Guia-de-internos",
  );
}
