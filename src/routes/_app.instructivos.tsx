import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, queryOptions } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  BookOpenCheck,
  CalendarClock,
  Clock3,
  Flame,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Home,
  LayoutGrid,
  List,
  Loader2,
  MoreVertical,
  Pencil,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VisorPdf } from "@/components/VisorPdf";
import { extraerTextoPdf } from "@/lib/texto-pdf";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/AppShell";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { ChecklistInstructivo } from "@/components/instructivos/Checklist";
import { PanelInstructivo } from "@/components/instructivos/PanelInstructivo";
import { Carrusel } from "@/components/Vivo";

export const Route = createFileRoute("/_app/instructivos")({
  // Precarga los datos al pasar el mouse por el menú (preload "intent"): la pantalla abre ya cargada.
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(consultaCarpetas); void context.queryClient.prefetchQuery(consultaDocs); void context.queryClient.prefetchQuery(consultaAdjuntosDocs);
  },
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    doc: (s.doc as string) || undefined,
    folder: (s.folder as string) || undefined,
  }),
  head: () => ({
    meta: [
      { title: "Instructivos · Nodara" },
      { name: "description", content: "Biblioteca de instructivos en carpetas, con PDF y su información." },
    ],
  }),
  component: InstructivosPage,
});

type Carpeta = { id: string; name: string; parent_id: string | null; created_at?: string };
type Doc = {
  id: string;
  folder_id: string | null;
  title: string;
  descripcion: string | null;
  tags: string[];
  pasos?: string[] | null;
  views: number;
  review_by?: string | null;
  created_at: string;
  updated_at: string;
};
type Adjunto = {
  id: string;
  doc_id: string;
  file_name: string;
  file_path: string;
  file_size: number | null;
  created_at: string;
};

const MAX_PDF_MB = 10;
const VIEW_KEY = "syswiki.instructivos.view";

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  // Una fecha sola (2027-05-02) se lee como día local: new Date() la tomaría en UTC y mostraría el día anterior.
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = soloFecha ? new Date(Number(soloFecha[1]), Number(soloFecha[2]) - 1, Number(soloFecha[3])) : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" });
}

function formatBytes(n?: number | null) {
  if (!n) return "—";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function tituloDesdeArchivo(name: string) {
  const base = name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function parseTags(text: string) {
  return [...new Set(text.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
}

const porNombre = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

/** Consultas principales del módulo (las comparten la pantalla y la precarga del menú). */
const consultaCarpetas = queryOptions({
  queryKey: ["wiki_folders"],
  queryFn: async () => {
    const { data, error } = await api.from("wiki_folders").select("id, name, parent_id, created_at").order("name");
    if (error) throw error;
    return data as Carpeta[];
  },
});

const consultaDocs = queryOptions({
  queryKey: ["wiki_docs"],
  queryFn: async () => {
    const { data, error } = await api
      .from("wiki_docs")
      .select("id, folder_id, title, descripcion, tags, pasos, views, review_by, created_at, updated_at")
      .order("title");
    if (error) throw error;
    return data as Doc[];
  },
});

const consultaAdjuntosDocs = queryOptions({
  queryKey: ["wiki_attachments"],
  queryFn: async () => {
    const { data, error } = await api
      .from("wiki_attachments")
      .select("id, doc_id, file_name, file_path, file_size, created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data as Adjunto[];
  },
});

function InstructivosPage() {
  const { user, puedeEscribir } = useAuth();
  const canWrite = puedeEscribir("instructivos");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { doc: docParam, folder: folderParam } = Route.useSearch();
  const currentFolderId = folderParam ?? null;
  const [q, setQ] = useState("");
  const [etiqueta, setEtiqueta] = useState<string | null>(null);
  const [view, setView] = useState<"grid" | "list">(() => {
    try {
      return (localStorage.getItem(VIEW_KEY) as "grid" | "list") || "grid";
    } catch {
      return "grid";
    }
  });
  const [dragging, setDragging] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [folderDialog, setFolderDialog] = useState<{ mode: "create" } | { mode: "rename"; folder: Carpeta } | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<Carpeta | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* sin almacenamiento */
    }
  }, [view]);

  const { data: carpetasRaw = [], isLoading: loadingFolders } = useQuery({ ...consultaCarpetas });

  // Orden alfabético real (sin distinguir mayúsculas ni acentos, "Carpeta 2" antes que "Carpeta 10").
  const carpetas = useMemo(() => [...carpetasRaw].sort((a, b) => porNombre.compare(a.name, b.name)), [carpetasRaw]);

  const { data: docsRaw = [], isLoading: loadingDocs } = useQuery({ ...consultaDocs });
  const docs = useMemo(() => [...docsRaw].sort((a, b) => porNombre.compare(a.title, b.title)), [docsRaw]);

  const { data: adjuntos = [] } = useQuery({ ...consultaAdjuntosDocs });

  const term = q.trim();
  const { data: contentMatches = [] } = useQuery({
    queryKey: ["wiki_search", term.toLowerCase()],
    enabled: term.length >= 3,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = (await api.rpc("buscar_instructivos", { _q: term })) as { data: unknown };
      return (data ?? []) as { id: string; fragmento?: string | null }[];
    },
  });

  const pdfByDoc = useMemo(() => {
    const map = new Map<string, Adjunto>();
    for (const a of adjuntos) if (!map.has(a.doc_id)) map.set(a.doc_id, a);
    return map;
  }, [adjuntos]);

  const folderById = useMemo(() => new Map(carpetas.map((c) => [c.id, c])), [carpetas]);
  const childrenOf = (id: string | null) => carpetas.filter((c) => (c.parent_id ?? null) === id);
  const docsIn = (id: string | null) => docs.filter((d) => (d.folder_id ?? null) === id);

  const countDeep = useMemo(() => {
    const memo = new Map<string, number>();
    const walk = (id: string): number => {
      if (memo.has(id)) return memo.get(id)!;
      const n =
        docs.filter((d) => d.folder_id === id).length +
        carpetas.filter((c) => c.parent_id === id).reduce((s, c) => s + walk(c.id), 0);
      memo.set(id, n);
      return n;
    };
    carpetas.forEach((c) => walk(c.id));
    return memo;
  }, [docs, carpetas]);

  const breadcrumb = useMemo(() => {
    const chain: Carpeta[] = [];
    let cur = currentFolderId ? folderById.get(currentFolderId) : undefined;
    let guard = 0;
    while (cur && guard++ < 20) {
      chain.unshift(cur);
      cur = cur.parent_id ? folderById.get(cur.parent_id) : undefined;
    }
    return chain;
  }, [currentFolderId, folderById]);

  const selectedDoc = docs.find((d) => d.id === docParam) ?? null;

  // Fragmento del PDF donde apareció la palabra (solo si no está en el título ni en la descripción).
  const fragmentos = useMemo(() => new Map(contentMatches.map((m) => [m.id, m.fragmento ?? null])), [contentMatches]);

  const searchResults = useMemo(() => {
    if (!term && !etiqueta) return null;
    const lower = term.toLowerCase();
    return docs.filter(
      (d) =>
        (!etiqueta || (d.tags ?? []).includes(etiqueta)) &&
        (!term ||
          d.title.toLowerCase().includes(lower) ||
          (d.descripcion ?? "").toLowerCase().includes(lower) ||
          (d.tags ?? []).join(" ").toLowerCase().includes(lower) ||
          (pdfByDoc.get(d.id)?.file_name ?? "").toLowerCase().includes(lower) ||
          fragmentos.has(d.id)),
    );
  }, [term, etiqueta, docs, fragmentos, pdfByDoc]);

  // Etiquetas para filtrar: solo las que distinguen (si todas las tienen, no sirven de filtro).
  const etiquetas = useMemo(() => {
    const n = new Map<string, number>();
    for (const d of docs) for (const t of d.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n.entries()].filter(([, c]) => c < docs.length).sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [docs]);
  const fragmentoDe = (d: Doc) => {
    const fr = fragmentos.get(d.id);
    if (!fr || !term) return null;
    const lower = term.toLowerCase();
    return d.title.toLowerCase().includes(lower) || (d.descripcion ?? "").toLowerCase().includes(lower) ? null : fr;
  };

  const subfolders = childrenOf(currentFolderId);
  // Los instructivos se cargan dentro de una carpeta: el botón aparece al entrar en ella.
  const puedeCargar = canWrite && !!currentFolderId && !searchResults;
  const files = searchResults ?? docsIn(currentFolderId);

  const goFolder = (id: string | null) =>
    navigate({ to: "/instructivos", search: { folder: id ?? undefined, doc: undefined } });
  const openDoc = (d: Doc) =>
    navigate({ to: "/instructivos", search: { doc: d.id, folder: d.folder_id ?? undefined } });

  const refreshAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["wiki_folders"] }),
      qc.invalidateQueries({ queryKey: ["wiki_docs"] }),
      qc.invalidateQueries({ queryKey: ["wiki_attachments"] }),
    ]);
  };

  const pickFiles = (list: FileList | File[] | null) => {
    const all = Array.from(list ?? []);
    const pdfs = all.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (all.length && !pdfs.length) return toast.error("Solo se pueden subir archivos PDF");
    if (pdfs.length < all.length) toast.warning(`${all.length - pdfs.length} archivo(s) ignorados: no son PDF`);
    const grandes = pdfs.filter((f) => f.size > MAX_PDF_MB * 1024 * 1024);
    if (grandes.length) toast.error(`Superan ${MAX_PDF_MB} MB: ${grandes.map((f) => f.name).join(", ")}`);
    const ok = pdfs.filter((f) => f.size <= MAX_PDF_MB * 1024 * 1024);
    if (ok.length) setPendingFiles(ok);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!puedeCargar) return;
    pickFiles(e.dataTransfer.files);
  };

  const eliminarCarpeta = async () => {
    const f = folderToDelete;
    if (!f) return;
    // El contenido sube un nivel (nada se pierde).
    const parent = f.parent_id ?? null;
    const r1 = await api.from("wiki_docs").update({ folder_id: parent }).eq("folder_id", f.id);
    const r2 = await api.from("wiki_folders").update({ parent_id: parent }).eq("parent_id", f.id);
    const r3 = await api.from("wiki_folders").delete().eq("id", f.id);
    const err = r1.error || r2.error || r3.error;
    if (err) return toast.error(err.message);
    toast.success(`Carpeta "${f.name}" eliminada; su contenido pasó a la carpeta superior`);
    setFolderToDelete(null);
    await refreshAll();
    if (currentFolderId === f.id) goFolder(parent);
  };

  if (selectedDoc) {
    return (
      <DocViewer
        doc={selectedDoc}
        pdf={pdfByDoc.get(selectedDoc.id) ?? null}
        carpetas={carpetas}
        breadcrumb={breadcrumb}
        canWrite={canWrite}
        userId={user?.id ?? null}
        onBack={() => goFolder(selectedDoc.folder_id)}
        onChanged={refreshAll}
        onDeleted={async () => {
          await refreshAll();
          goFolder(selectedDoc.folder_id);
        }}
      />
    );
  }

  const loading = loadingFolders || loadingDocs;
  const titulo = term ? `Resultados para “${term}”${etiqueta ? ` en #${etiqueta}` : ""}` : etiqueta ? `Instructivos con #${etiqueta}` : null;
  const enCarpeta = currentFolderId ? (countDeep.get(currentFolderId) ?? files.length) : docs.length;
  const resumen = searchResults
    ? plural(files.length, "instructivo encontrado", "instructivos encontrados")
    : [subfolders.length ? plural(subfolders.length, currentFolderId ? "subcarpeta" : "carpeta", currentFolderId ? "subcarpetas" : "carpetas") : null, plural(enCarpeta, "instructivo", "instructivos")]
        .filter(Boolean)
        .join(" · ");

  return (
    <div
      className="relative"
      onDragOver={(e) => {
        if (!puedeCargar || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <PageHeader
        title="Instructivos"
        description="El manual del área: procedimientos, guías y checklists."
        action={
          canWrite ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setFolderDialog({ mode: "create" })}>
                <FolderPlus /> Nueva carpeta
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  pickFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
          ) : null
        }
      />

      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="panel hidden h-fit p-2 lg:block">
          <p className="eyebrow px-2 pb-1.5 pt-1">Carpetas</p>
          <TreeItem
            label="Inicio"
            icon={<Home className="size-4" />}
            active={!currentFolderId && !searchResults}
            count={docs.length}
            onClick={() => {
              setQ("");
              setEtiqueta(null);
              goFolder(null);
            }}
          />
          <FolderTree
            parentId={null}
            depth={0}
            carpetas={carpetas}
            currentId={currentFolderId}
            countDeep={countDeep}
            openChain={new Set(breadcrumb.map((b) => b.id))}
            onOpen={(id) => {
              setQ("");
              setEtiqueta(null);
              goFolder(id);
            }}
          />
        </aside>

        <section className="min-w-0 space-y-4">
          <div className="sticky top-[96px] z-20 -mx-1 flex flex-col gap-2 bg-background/90 px-1 py-1.5 backdrop-blur md:top-14 sm:flex-row sm:items-center">
            <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-2sm" aria-label="Ruta">
              <button
                type="button"
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 hover:bg-muted",
                  !breadcrumb.length && "font-semibold",
                )}
                onClick={() => {
                  setQ("");
                  setEtiqueta(null);
                  goFolder(null);
                }}
              >
                <Home className="size-3.5" /> Inicio
              </button>
              {breadcrumb.map((b, i) => (
                <span key={b.id} className="inline-flex shrink-0 items-center gap-1">
                  <ChevronRight className="size-3.5 text-muted-foreground/60" />
                  <button
                    type="button"
                    onClick={() => goFolder(b.id)}
                    className={cn("rounded-md px-2 py-1 hover:bg-muted", i === breadcrumb.length - 1 && "text-base font-semibold tracking-tight")}
                  >
                    {b.name}
                  </button>
                </span>
              ))}
            </nav>
            <div className="flex gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-9 pl-9 pr-8"
                  placeholder="Buscar en todos los instructivos…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => setQ("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <div className="flex rounded-lg border border-border bg-card p-0.5">
                <ViewButton active={view === "grid"} onClick={() => setView("grid")} label="Vista de íconos">
                  <LayoutGrid className="size-4" />
                </ViewButton>
                <ViewButton active={view === "list"} onClick={() => setView("list")} label="Vista de lista">
                  <List className="size-4" />
                </ViewButton>
              </div>
            </div>
          </div>

          <div className="flex items-end justify-between gap-2">
            <div>
              {titulo && <h2 className="text-base font-semibold tracking-tight">{titulo}</h2>}
              <p className="text-xs text-muted-foreground">{resumen}</p>
            </div>
            {currentFolderId && !searchResults && canWrite && (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button size="sm" onClick={() => fileInput.current?.click()}>
                  <Upload /> Cargar instructivo
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm">
                      <MoreVertical /> Carpeta
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setFolderDialog({ mode: "rename", folder: breadcrumb.at(-1)! })}>
                      <Pencil /> Renombrar
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive" onClick={() => setFolderToDelete(breadcrumb.at(-1)!)}>
                      <Trash2 /> Eliminar carpeta
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>

          {etiquetas.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="size-3.5 text-muted-foreground" />
              {etiquetas.map(([t, c]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setEtiqueta(etiqueta === t ? null : t)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                    etiqueta === t ? "border-primary bg-primary/12 font-medium text-primary" : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  #{t} <span className="num opacity-60">{c}</span>
                </button>
              ))}
              {etiqueta && (
                <button type="button" onClick={() => setEtiqueta(null)} className="text-xs text-primary hover:underline">
                  Quitar filtro
                </button>
              )}
            </div>
          )}

          {!loading && !searchResults && !currentFolderId && (
            <AvisosInicio docs={docs} onOpen={openDoc} canWrite={canWrite} onIndexado={refreshAll} />
          )}

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="skeleton h-28" />
              ))}
            </div>
          ) : (
            <>
              {!searchResults && subfolders.length > 0 && (
                <div
                  className={
                    view === "list"
                      ? "panel divide-y divide-border/60 overflow-hidden"
                      : "grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(210px,1fr))] stagger"
                  }
                >
                  {subfolders.map((c) => (
                    <FolderCard
                      key={c.id}
                      lista={view === "list"}
                      folder={c}
                      count={countDeep.get(c.id) ?? 0}
                      subCount={childrenOf(c.id).length}
                      onOpen={() => goFolder(c.id)}
                      canWrite={canWrite}
                      onRename={() => setFolderDialog({ mode: "rename", folder: c })}
                      onDelete={() => setFolderToDelete(c)}
                    />
                  ))}
                </div>
              )}

              {files.length === 0 && (searchResults || subfolders.length === 0) ? (
                <DropHint
                  canWrite={puedeCargar}
                  enInicio={!currentFolderId && canWrite}
                  searching={!!searchResults}
                  onPick={() => fileInput.current?.click()}
                  onNuevaCarpeta={() => setFolderDialog({ mode: "create" })}
                />
              ) : files.length === 0 ? null : view === "grid" ? (
                <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] stagger">
                  {files.map((d) => (
                    <FileCard
                      key={d.id}
                      doc={d}
                      pdf={pdfByDoc.get(d.id) ?? null}
                      folderName={searchResults ? (folderById.get(d.folder_id ?? "")?.name ?? "Inicio") : undefined}
                      termino={term}
                      fragmento={fragmentoDe(d)}
                      onOpen={() => openDoc(d)}
                    />
                  ))}
                </div>
              ) : (
                <FileTable
                  docs={files}
                  pdfByDoc={pdfByDoc}
                  folderById={folderById}
                  showFolder={!!searchResults}
                  termino={term}
                  onOpen={openDoc}
                />
              )}
            </>
          )}

          {!loading && !searchResults && !currentFolderId && <DestacadosInicio docs={docs} folderById={folderById} onOpen={openDoc} />}
        </section>
      </div>

      {dragging && puedeCargar && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/70 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-primary bg-card px-10 py-8 text-center shadow-lg rise-in">
            <Upload className="mx-auto size-8 text-primary" />
            <p className="mt-3 font-semibold">Soltá los PDF para subirlos</p>
            <p className="text-sm text-muted-foreground">
              Se guardan en <strong>{breadcrumb.at(-1)?.name ?? "Inicio"}</strong>
            </p>
          </div>
        </div>
      )}

      {pendingFiles && (
        <UploadDialog
          files={pendingFiles}
          carpetas={carpetas}
          folderId={currentFolderId}
          userId={user?.id ?? null}
          onClose={() => setPendingFiles(null)}
          onDone={async () => {
            setPendingFiles(null);
            await refreshAll();
          }}
        />
      )}

      {folderDialog && (
        <FolderDialog
          state={folderDialog}
          parentId={currentFolderId}
          onClose={() => setFolderDialog(null)}
          onDone={async (created) => {
            setFolderDialog(null);
            await qc.invalidateQueries({ queryKey: ["wiki_folders"] });
            if (created) goFolder(created);
          }}
        />
      )}

      <AlertDialog open={!!folderToDelete} onOpenChange={(o) => !o && setFolderToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la carpeta “{folderToDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              No se borra ningún documento: todo lo que contiene pasa a la carpeta superior.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={eliminarCarpeta}>Eliminar carpeta</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ───────────── Árbol y tarjetas ───────────── */

function TreeItem({
  label,
  icon,
  active,
  count,
  depth = 0,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  active: boolean;
  count?: number;
  depth?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ paddingLeft: 8 + depth * 14 }}
      className={cn(
        "flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-2sm transition-colors",
        active ? "bg-primary/12 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count != null && <span className="num text-2xs opacity-70">{count}</span>}
    </button>
  );
}

function FolderTree({
  parentId,
  depth,
  carpetas,
  currentId,
  countDeep,
  openChain,
  onOpen,
}: {
  parentId: string | null;
  depth: number;
  carpetas: Carpeta[];
  currentId: string | null;
  countDeep: Map<string, number>;
  openChain: Set<string>;
  onOpen: (id: string) => void;
}) {
  const items = carpetas.filter((c) => (c.parent_id ?? null) === parentId);
  if (!items.length || depth > 6) return null;
  return (
    <>
      {items.map((c) => {
        const active = c.id === currentId;
        const open = openChain.has(c.id);
        return (
          <div key={c.id}>
            <TreeItem
              label={c.name}
              depth={depth + 1}
              active={active}
              count={countDeep.get(c.id) ?? 0}
              icon={open ? <FolderOpen className="size-4 shrink-0" /> : <Folder className="size-4 shrink-0" />}
              onClick={() => onOpen(c.id)}
            />
            {open && (
              <FolderTree
                parentId={c.id}
                depth={depth + 1}
                carpetas={carpetas}
                currentId={currentId}
                countDeep={countDeep}
                openChain={openChain}
                onOpen={onOpen}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

function ViewButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "grid size-8 place-items-center rounded-md transition-colors",
        active ? "bg-primary/12 text-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function FolderCard({
  folder,
  count,
  subCount,
  onOpen,
  canWrite,
  onRename,
  onDelete,
  lista = false,
}: {
  folder: Carpeta;
  count: number;
  subCount: number;
  onOpen: () => void;
  canWrite: boolean;
  onRename: () => void;
  onDelete: () => void;
  /** Vista de lista: fila compacta en lugar de tarjeta. */
  lista?: boolean;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={cn(
        "group flex cursor-pointer items-center gap-3",
        lista ? "fila-clic px-3 py-2" : "panel panel-hover p-3.5",
      )}
    >
      <div
        className={cn(
          "grid shrink-0 place-items-center rounded-xl bg-warn/14 text-[color-mix(in_oklab,var(--warn),var(--foreground)_25%)] transition-transform group-hover:scale-105",
          lista ? "size-8 rounded-lg" : "size-11",
        )}
      >
        <Folder className={lista ? "size-4" : "size-5"} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-2sm font-semibold leading-snug">{folder.name}</p>
        <p className="text-xs text-muted-foreground">
          {plural(count, "instructivo", "instructivos")}
          {subCount > 0 ? ` · ${subCount} subcarpeta${subCount === 1 ? "" : "s"}` : ""}
        </p>
      </div>
      {canWrite && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
            <Button variant="ghost" size="icon" className="size-8 opacity-60 group-hover:opacity-100" aria-label="Opciones de carpeta">
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onClick={onRename}>
              <Pencil /> Renombrar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive" onClick={onDelete}>
              <Trash2 /> Eliminar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Inicio: lo que esta persona tiene que leer y, para quien edita, lo que toca revisar y el indexado de los PDF. */
function AvisosInicio({ docs, onOpen, canWrite, onIndexado }: { docs: Doc[]; onOpen: (d: Doc) => void; canWrite: boolean; onIndexado: () => Promise<void> }) {
  const aRevisar = useMemo(() => (canWrite ? docs.filter(porRevisar) : []), [docs, canWrite]);
  const { data: pendientes = [], refetch } = useQuery({
    queryKey: ["instructivos_sin_texto"],
    enabled: canWrite,
    queryFn: async () => {
      const { data } = await api.rpc("instructivos_sin_texto");
      return (data ?? []) as { doc_id: string; adjunto_id: string }[];
    },
  });
  const [progreso, setProgreso] = useState<{ hechos: number; total: number } | null>(null);
  // Obligatorios que esta persona todavía no leyó (o salió una versión nueva).
  const { data: paraLeer = [] } = useQuery({
    queryKey: ["instructivos_para_leer"],
    queryFn: async () => {
      const { data } = await api.rpc("instructivos_para_leer");
      return (data ?? []) as { id: string; title: string; version: number; leida: number | null }[];
    },
  });

  const indexarTodos = async () => {
    const lista = pendientes;
    setProgreso({ hechos: 0, total: lista.length });
    for (let i = 0; i < lista.length; i++) {
      try {
        const url = await api.instructivos.pdfBlobUrl(lista[i].adjunto_id);
        const blob = await (await fetch(url)).blob();
        URL.revokeObjectURL(url);
        await indexarPdf(lista[i].doc_id, lista[i].adjunto_id, blob);
      } catch {
        /* sigue con el próximo */
      }
      setProgreso({ hechos: i + 1, total: lista.length });
    }
    setProgreso(null);
    toast.success("Listo: ya se puede buscar dentro de los PDF");
    await refetch();
    await onIndexado();
  };

  if (!aRevisar.length && !(canWrite && pendientes.length) && !paraLeer.length) return null;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {paraLeer.length > 0 && (
        <ListaInicio
          titulo={`Lectura pendiente para vos (${paraLeer.length})`}
          icono={<BookOpenCheck className="size-3.5" />}
          tono="warn"
          items={paraLeer.slice(0, 6).map((p) => ({
            id: p.id,
            titulo: p.title,
            extra: p.leida != null ? "versión nueva" : "obligatorio",
            doc: docs.find((x) => x.id === p.id),
          }))}
          onOpen={onOpen}
        />
      )}
      {aRevisar.length > 0 && (
        <ListaInicio
          titulo={`Revisión vencida (${aRevisar.length})`}
          icono={<CalendarClock className="size-3.5" />}
          tono="crit"
          items={aRevisar.slice(0, 6).map((d) => ({ id: d.id, titulo: d.title, extra: `desde ${formatDate(d.review_by)}`, doc: d }))}
          onOpen={onOpen}
        />
      )}
      {canWrite && pendientes.length > 0 && (
        <div className="panel p-3.5 text-2sm">
          <p className="font-medium">Búsqueda dentro de los PDF</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {pendientes.length} PDF todavía no se pueden buscar por su contenido. Se procesan en esta computadora; puede tardar un poco.
          </p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => void indexarTodos()} disabled={!!progreso}>
            {progreso ? <Loader2 className="animate-spin" /> : <Search />}
            {progreso ? `Procesando ${progreso.hechos}/${progreso.total}…` : "Indexar PDFs"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Inicio: los más consultados y los últimos actualizados, para usar la wiki como manual. */
function DestacadosInicio({ docs, folderById, onOpen }: { docs: Doc[]; folderById: Map<string, Carpeta>; onOpen: (d: Doc) => void }) {
  const masVistos = useMemo(() => [...docs].filter((d) => (d.views ?? 0) > 0).sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 7), [docs]);
  const recientes = useMemo(() => [...docs].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()).slice(0, 6), [docs]);
  if (!docs.length) return null;
  const carpeta = (d: Doc) => folderById.get(d.folder_id ?? "")?.name ?? "Inicio";
  return (
    <div className="space-y-4">
      {masVistos.length > 2 && (
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Flame className="size-4 text-primary" /> Más consultados
          </p>
          <Carrusel etiqueta="Instructivos más consultados">
            {podio(masVistos).map((d) => (
              <button key={d.id} type="button" onClick={() => onOpen(d)} className="flex h-36 w-full flex-col rounded-2xl bg-card p-4 text-left shadow-[var(--shadow-panel),var(--shadow-md)] transition-colors hover:bg-accent">
                <span className="text-xs text-muted-foreground">{carpeta(d)}</span>
                <span className="mt-1 text-base font-semibold leading-snug tracking-tight">{d.title}</span>
                <span className="mt-auto text-xs font-medium text-primary">{vistas(d.views)}</span>
              </button>
            ))}
          </Carrusel>
        </div>
      )}
      <ListaInicio
        columnas
        titulo="Actualizados hace poco"
        icono={<Clock3 className="size-3.5" />}
        items={recientes.map((d) => ({ id: d.id, titulo: d.title, detalle: carpeta(d), extra: formatDate(d.updated_at), doc: d }))}
        onOpen={onOpen}
      />
    </div>
  );
}

/** El más visto al medio y los demás a los costados, alternando. */
function podio<T>(lista: T[]): T[] {
  return lista.reduce<T[]>((r, x, i) => (i % 2 ? [...r, x] : [x, ...r]), []);
}

function ListaInicio({
  titulo,
  columnas,
  icono,
  tono,
  items,
  onOpen,
}: {
  titulo: string;
  /** Pantalla ancha: dos columnas, para no dejar la mitad vacía. */
  columnas?: boolean;
  icono: ReactNode;
  tono?: "warn" | "crit";
  items: { id: string; titulo: string; detalle?: string; extra?: string; doc?: Doc }[];
  onOpen: (d: Doc) => void;
}) {
  return (
    <div className={cn("panel overflow-hidden", tono === "warn" && "border-warn/40", tono === "crit" && "border-crit/30")}>
      <p
        className={cn(
          "eyebrow flex items-center gap-1.5 border-b border-border/60 px-3.5 py-2.5",
          tono === "warn" && "text-[color-mix(in_oklab,var(--warn),var(--foreground)_25%)]",
          tono === "crit" && "text-crit",
        )}
      >
        {icono} {titulo}
      </p>
      <ul className={cn("grid gap-px bg-border/60", columnas && "lg:grid-cols-2")}>
        {items.map((it) => (
          <li key={it.id} className="bg-card last:odd:col-span-full">
            <button
              type="button"
              disabled={!it.doc}
              onClick={() => it.doc && onOpen(it.doc)}
              className="flex w-full items-start gap-3 px-3.5 py-2 text-left transition-colors hover:bg-primary/5"
            >
              <FileText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block text-2sm leading-snug">{it.titulo}</span>
                {it.detalle && <span className="block text-2xs text-muted-foreground">{it.detalle}</span>}
              </span>
              {it.extra && <span className="shrink-0 pt-0.5 text-2xs text-muted-foreground">{it.extra}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** La fecha de revisión ya llegó. */
function porRevisar(doc: Doc) {
  return !!doc.review_by && doc.review_by.slice(0, 10) <= new Date().toLocaleDateString("sv-SE");
}

function vistas(n?: number | null) {
  const v = n ?? 0;
  return `${v} ${v === 1 ? "vista" : "vistas"}`;
}

function plural(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** Marca en el texto la palabra buscada. */
function Resaltar({ texto, termino }: { texto: string; termino?: string }) {
  const t = (termino ?? "").trim();
  if (t.length < 2) return <>{texto}</>;
  const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const base = sinAcentos(texto);
  const buscado = sinAcentos(t);
  const partes: ReactNode[] = [];
  let desde = 0;
  let i = base.indexOf(buscado);
  while (i >= 0 && partes.length < 20) {
    if (i > desde) partes.push(texto.slice(desde, i));
    partes.push(
      <mark key={i} className="rounded-sm bg-primary/20 px-0.5 text-foreground">
        {texto.slice(i, i + buscado.length)}
      </mark>,
    );
    desde = i + buscado.length;
    i = base.indexOf(buscado, desde);
  }
  partes.push(texto.slice(desde));
  return <>{partes}</>;
}

/** Guarda el texto del PDF para que la búsqueda encuentre palabras de adentro del documento. */
async function indexarPdf(docId: string, adjuntoId: string | undefined, archivo: Blob) {
  try {
    const texto = await extraerTextoPdf(archivo);
    await api.rpc("guardar_texto_instructivo", { _id: docId, _adjunto: adjuntoId ?? null, _texto: texto });
  } catch {
    /* PDF escaneado o dañado: se sigue buscando por título y etiquetas */
  }
}

function EstadoDoc({ doc, pdf }: { doc: Doc; pdf: Adjunto | null | undefined }) {
  return (
    <>
      {porRevisar(doc) && <span className="rounded bg-crit/12 px-1.5 py-0.5 text-2xs font-medium text-crit">Revisar</span>}
      {!pdf && (
        <span className="rounded bg-warn/14 px-1.5 py-0.5 text-2xs font-medium text-[color-mix(in_oklab,var(--warn),var(--foreground)_30%)]">
          Sin PDF
        </span>
      )}
    </>
  );
}

function FileCard({
  doc,
  pdf,
  folderName,
  termino,
  fragmento,
  onOpen,
}: {
  doc: Doc;
  pdf: Adjunto | null;
  folderName?: string;
  termino?: string;
  fragmento?: string | null;
  onOpen: () => void;
}) {
  return (
    <button type="button" onClick={onOpen} className="panel panel-hover group flex items-start gap-3 p-3.5 text-left">
      <div
        className={cn(
          "relative mt-0.5 grid h-11 w-9 shrink-0 place-items-center rounded-md border transition-transform group-hover:-translate-y-0.5",
          pdf ? "border-border bg-card shadow-sm" : "border-dashed border-border bg-muted/40",
        )}
      >
        <FileText className={cn("size-4", pdf ? "text-crit" : "text-muted-foreground/60")} />
        {pdf && <span className="absolute -bottom-1.5 rounded bg-crit px-1 font-mono text-[7.5px] font-bold text-background">PDF</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-2sm font-semibold leading-snug">
          <Resaltar texto={doc.title} termino={termino} />
        </p>
        {fragmento ? (
          <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
            <span className="mr-1 text-2xs font-medium uppercase tracking-wide text-primary">En el PDF:</span>…
            <Resaltar texto={fragmento} termino={termino} />…
          </p>
        ) : doc.descripcion ? (
          <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
            <Resaltar texto={doc.descripcion} termino={termino} />
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1">
          <EstadoDoc doc={doc} pdf={pdf} />
          {(doc.tags ?? []).slice(0, 4).map((t) => (
            <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">
              #{t}
            </span>
          ))}
        </div>
        <p className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-2xs text-muted-foreground">
          {folderName && (
            <span className="inline-flex items-center gap-1">
              <Folder className="size-3" /> {folderName}
            </span>
          )}
          <span>{formatDate(doc.updated_at)}</span>
          <span className="ml-auto inline-flex items-center gap-1">
            <Eye className="size-3" /> {vistas(doc.views)}
          </span>
        </p>
      </div>
    </button>
  );
}

function FileTable({
  docs,
  pdfByDoc,
  folderById,
  showFolder,
  termino,
  onOpen,
}: {
  docs: Doc[];
  pdfByDoc: Map<string, Adjunto>;
  folderById: Map<string, Carpeta>;
  showFolder: boolean;
  termino?: string;
  onOpen: (d: Doc) => void;
}) {
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[640px] text-2sm">
        <thead>
          <tr className="border-b border-border/70 bg-muted/40 text-left text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            <th className="px-3 py-2.5">Instructivo</th>
            {showFolder && <th className="px-3 py-2.5">Carpeta</th>}
            <th className="px-3 py-2.5">Etiquetas</th>
            <th className="px-3 py-2.5">Actualizado</th>
            <th className="px-3 py-2.5 text-right">Vistas</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => {
            const pdf = pdfByDoc.get(d.id);
            return (
              <tr
                key={d.id}
                onClick={() => onOpen(d)}
                className={cn("fila-clic border-b border-border/60 last:border-0", porRevisar(d) && "bg-crit/5")}
              >
                <td className="px-3 py-2.5">
                  <div className="flex items-start gap-2.5">
                    <FileText className={cn("mt-0.5 size-4 shrink-0", pdf ? "text-crit" : "text-muted-foreground/60")} />
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">
                        <Resaltar texto={d.title} termino={termino} />
                      </p>
                      {d.descripcion && <p className="line-clamp-1 text-xs text-muted-foreground">{d.descripcion}</p>}
                      {(!pdf || porRevisar(d)) && (
                        <div className="mt-1 flex gap-1">
                          <EstadoDoc doc={d} pdf={pdf} />
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                {showFolder && (
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">{folderById.get(d.folder_id ?? "")?.name ?? "Inicio"}</td>
                )}
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {(d.tags ?? []).slice(0, 4).map((t) => (
                      <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">
                        #{t}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">{formatDate(d.updated_at)}</td>
                <td className="num px-3 py-2.5 text-right text-xs text-muted-foreground">{d.views ?? 0}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DropHint({
  canWrite,
  enInicio,
  searching,
  onPick,
  onNuevaCarpeta,
}: {
  canWrite: boolean;
  enInicio: boolean;
  searching: boolean;
  onPick: () => void;
  onNuevaCarpeta: () => void;
}) {
  if (searching) {
    return (
      <div className="empty-state panel bg-grid">
        <Search className="mb-3 size-6 text-muted-foreground" />
        <p className="text-sm font-semibold">Sin resultados</p>
        <p className="mt-1 text-2sm text-muted-foreground">Probá con otra palabra, una etiqueta o el nombre del archivo.</p>
      </div>
    );
  }
  if (enInicio) {
    return (
      <button
        type="button"
        onClick={onNuevaCarpeta}
        className="flex w-full flex-col items-center rounded-xl border-2 border-dashed border-border bg-grid px-6 py-12 text-center transition-colors hover:border-primary/50"
      >
        <div className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
          <FolderPlus className="size-5" />
        </div>
        <p className="mt-3 text-sm font-semibold">Todavía no hay carpetas</p>
        <p className="mt-1 max-w-sm text-2sm text-muted-foreground">Creá una carpeta y entrá en ella para cargar los instructivos.</p>
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={!canWrite}
      onClick={onPick}
      className="flex w-full flex-col items-center rounded-xl border-2 border-dashed border-border bg-grid px-6 py-12 text-center transition-colors hover:border-primary/50 disabled:cursor-default"
    >
      <div className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
        <Upload className="size-5" />
      </div>
      <p className="mt-3 text-sm font-semibold">Esta carpeta está vacía</p>
      <p className="mt-1 max-w-sm text-2sm text-muted-foreground">
        {canWrite ? "Arrastrá PDFs acá o hacé clic para elegirlos. Vas a poder cargar título, descripción y etiquetas de cada uno." : "Todavía no hay instructivos cargados."}
      </p>
    </button>
  );
}

/* ───────────── Subida múltiple ───────────── */

type UploadRow = { file: File; title: string; descripcion: string; tags: string; status: "pendiente" | "subiendo" | "listo" | "error"; error?: string };

function UploadDialog({
  files,
  carpetas,
  folderId,
  userId,
  onClose,
  onDone,
}: {
  files: File[];
  carpetas: Carpeta[];
  folderId: string | null;
  userId: string | null;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [rows, setRows] = useState<UploadRow[]>(() =>
    files.map((f) => ({ file: f, title: tituloDesdeArchivo(f.name), descripcion: "", tags: "", status: "pendiente" })),
  );
  const [destino, setDestino] = useState<string>(folderId ?? "root");
  const [busy, setBusy] = useState(false);
  const done = rows.every((r) => r.status === "listo");

  const update = (i: number, patch: Partial<UploadRow>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const subir = async () => {
    if (rows.some((r) => !r.title.trim())) return toast.error("Cada documento necesita un título");
    setBusy(true);
    let ok = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.status === "listo") continue;
      update(i, { status: "subiendo", error: undefined });
      try {
        const { data, error } = await api.from("wiki_docs").insert({
          title: r.title.trim(),
          descripcion: r.descripcion.trim() || null,
          tags: parseTags(r.tags),
          folder_id: destino === "root" ? null : destino,
          content: "",
          views: 0,
          created_by: userId,
        });
        if (error) throw error;
        const doc = (Array.isArray(data) ? data[0] : data) as { id: string };
        const path = `${doc.id}/${Date.now()}-${r.file.name.replace(/[^\w.-]+/g, "_")}`;
        const up = await api.storage.from("instructivos").upload(path, r.file);
        if (up.error) {
          await api.from("wiki_docs").delete().eq("id", doc.id);
          throw up.error;
        }
        const att = await api.from("wiki_attachments").insert({
          doc_id: doc.id,
          file_name: r.file.name,
          file_path: path,
          file_size: r.file.size,
          created_by: userId,
        });
        if (att.error) throw att.error;
        const adjunto = (Array.isArray(att.data) ? att.data[0] : att.data) as { id?: string } | null;
        void indexarPdf(doc.id, adjunto?.id, r.file);
        update(i, { status: "listo" });
        ok++;
      } catch (e) {
        update(i, { status: "error", error: e instanceof Error ? e.message : "No se pudo subir" });
      }
    }
    setBusy(false);
    if (ok) toast.success(`${ok} instructivo(s) subidos`);
    if (ok && rows.length === ok) await onDone();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && (done ? void onDone() : onClose())}>
      <DialogContent className="max-h-[calc(var(--av)*0.90)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Subir {rows.length === 1 ? "instructivo" : `${rows.length} instructivos`}</DialogTitle>
          <DialogDescription>Completá la información de cada PDF. El título se toma del nombre del archivo.</DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label>Guardar en</Label>
          <Select value={destino} onValueChange={setDestino} disabled={busy}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="root">Inicio (sin carpeta)</SelectItem>
              {carpetas.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-3">
          {rows.map((r, i) => (
            <div key={i} className={cn("rounded-xl border p-3.5", r.status === "error" ? "border-destructive/40" : "border-border")}>
              <div className="mb-2.5 flex items-center gap-2 text-xs text-muted-foreground">
                <FileText className="size-4 text-crit" />
                <span className="min-w-0 flex-1 truncate">{r.file.name}</span>
                <span className="num">{formatBytes(r.file.size)}</span>
                {r.status === "subiendo" && <Loader2 className="size-4 animate-spin text-primary" />}
                {r.status === "listo" && <Badge variant="ok">Listo</Badge>}
                {r.status === "error" && <Badge variant="crit">Error</Badge>}
                {r.status === "pendiente" && !busy && rows.length > 1 && (
                  <button
                    type="button"
                    aria-label="Quitar"
                    onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                    className="hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Input
                  value={r.title}
                  onChange={(e) => update(i, { title: e.target.value })}
                  placeholder="Título"
                  disabled={busy || r.status === "listo"}
                  className="sm:col-span-2"
                />
                <Textarea
                  value={r.descripcion}
                  onChange={(e) => update(i, { descripcion: e.target.value })}
                  placeholder="Descripción: de qué trata, cuándo usarlo…"
                  rows={2}
                  disabled={busy || r.status === "listo"}
                  className="sm:col-span-2"
                />
                <Input
                  value={r.tags}
                  onChange={(e) => update(i, { tags: e.target.value })}
                  placeholder="Etiquetas separadas por coma: vpn, red, firewall"
                  disabled={busy || r.status === "listo"}
                  className="sm:col-span-2"
                />
              </div>
              {r.error && <p className="mt-2 text-xs text-destructive">{r.error}</p>}
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={done ? () => void onDone() : onClose} disabled={busy}>
            {done ? "Cerrar" : "Cancelar"}
          </Button>
          {!done && (
            <Button onClick={subir} disabled={busy || !rows.length}>
              {busy ? <Loader2 className="animate-spin" /> : <Upload />}
              {busy ? "Subiendo…" : rows.some((r) => r.status === "error") ? "Reintentar" : "Subir"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Carpeta: crear / renombrar ───────────── */

function FolderDialog({
  state,
  parentId,
  onClose,
  onDone,
}: {
  state: { mode: "create" } | { mode: "rename"; folder: Carpeta };
  parentId: string | null;
  onClose: () => void;
  onDone: (createdId?: string) => Promise<void>;
}) {
  const [name, setName] = useState(state.mode === "rename" ? state.folder.name : "");
  const [busy, setBusy] = useState(false);

  const guardar = async () => {
    const n = name.trim();
    if (!n) return toast.error("Ingresá un nombre");
    setBusy(true);
    if (state.mode === "create") {
      const { data, error } = await api.from("wiki_folders").insert({ name: n, parent_id: parentId });
      setBusy(false);
      if (error) return toast.error(error.message);
      toast.success(`Carpeta "${n}" creada`);
      const created = (Array.isArray(data) ? data[0] : data) as { id: string } | undefined;
      await onDone(created?.id);
    } else {
      const { error } = await api.from("wiki_folders").update({ name: n }).eq("id", state.folder.id);
      setBusy(false);
      if (error) return toast.error(error.message);
      toast.success("Carpeta renombrada");
      await onDone();
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{state.mode === "create" ? "Nueva carpeta" : "Renombrar carpeta"}</DialogTitle>
          {state.mode === "create" && (
            <DialogDescription>Se crea dentro de la carpeta en la que estás.</DialogDescription>
          )}
        </DialogHeader>
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void guardar()}
          placeholder="Ej. Redes y VPN"
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {state.mode === "create" ? "Crear" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Visor del documento ───────────── */

function DocViewer({
  doc,
  pdf,
  carpetas,
  breadcrumb,
  canWrite,
  userId,
  onBack,
  onChanged,
  onDeleted,
}: {
  doc: Doc;
  pdf: Adjunto | null;
  carpetas: Carpeta[];
  breadcrumb: Carpeta[];
  canWrite: boolean;
  userId: string | null;
  onBack: () => void;
  onChanged: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const [pdfSrc, setPdfSrc] = useState("");
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const replaceInput = useRef<HTMLInputElement>(null);
  // Versión anterior que se está mirando (null = la actual) y PDF nuevo esperando la nota de cambios.
  const [viendo, setViendo] = useState<{ id: string; version: number; created_at: string } | null>(null);
  const [pendiente, setPendiente] = useState<File | null>(null);
  const [cambios, setCambios] = useState("");
  const qcDoc = useQueryClient();
  const [form, setForm] = useState({
    title: doc.title,
    descripcion: doc.descripcion ?? "",
    tags: (doc.tags ?? []).join(", "),
    folder: doc.folder_id ?? "root",
  });

  useEffect(() => {
    setForm({ title: doc.title, descripcion: doc.descripcion ?? "", tags: (doc.tags ?? []).join(", "), folder: doc.folder_id ?? "root" });
    setEditing(false);
    setViendo(null);
    // Contador dedicado: no genera revisiones ni auditoría.
    void api.rpc("registrar_vista_instructivo", { _id: doc.id });
  }, [doc.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    let url = "";
    setPdfSrc("");
    const idPdf = viendo?.id ?? pdf?.id;
    if (!idPdf) return;
    setLoadingPdf(true);
    api.instructivos
      .pdfBlobUrl(idPdf)
      .then((u) => {
        url = u;
        if (alive) setPdfSrc(u);
        else URL.revokeObjectURL(u);
      })
      .catch((err) => alive && toast.error(err instanceof Error ? err.message : "No se pudo abrir el PDF"))
      .finally(() => alive && setLoadingPdf(false));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pdf?.id, viendo?.id]);

  const guardar = async () => {
    if (!form.title.trim()) return toast.error("El título no puede quedar vacío");
    const { error } = await api
      .from("wiki_docs")
      .update({
        title: form.title.trim(),
        descripcion: form.descripcion.trim() || null,
        tags: parseTags(form.tags),
        folder_id: form.folder === "root" ? null : form.folder,
      })
      .eq("id", doc.id);
    if (error) return toast.error(error.message);
    toast.success("Información actualizada");
    setEditing(false);
    await onChanged();
  };

  const reemplazar = (file: File) => {
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return toast.error("Solo PDF");
    if (file.size > MAX_PDF_MB * 1024 * 1024) return toast.error(`El PDF supera ${MAX_PDF_MB} MB`);
    // Primero se pregunta qué cambió (queda en el historial de versiones).
    setCambios("");
    setPendiente(file);
  };

  /** Sube el PDF nuevo como versión: el anterior no se borra, queda en Versiones. */
  const subirVersion = async () => {
    const file = pendiente;
    if (!file) return;
    setReplacing(true);
    const path = `${doc.id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const up = await api.storage.from("instructivos").upload(path, file);
    if (up.error) {
      setReplacing(false);
      return toast.error(up.error.message);
    }
    const { data, error } = await api.rpc("instructivo_nueva_version", {
      _id: doc.id,
      _file_name: file.name,
      _file_path: path,
      _file_size: file.size,
      _cambios: cambios,
    });
    setReplacing(false);
    if (error) return toast.error(error.message);
    const r = data as { version: number; adjunto: string | null };
    setPendiente(null);
    setViendo(null);
    void indexarPdf(doc.id, r.adjunto ?? undefined, file);
    toast.success(pdf ? `PDF actualizado: versión ${r.version}` : "PDF cargado");
    void qcDoc.invalidateQueries({ queryKey: ["instructivo_detalle", doc.id] });
    await onChanged();
  };

  const programarRevision = async (meses: number) => {
    const { error } = await api.rpc("programar_revision_instructivo", { _id: doc.id, _meses: meses });
    if (error) return toast.error(error.message);
    toast.success(meses ? `Próxima revisión en ${meses} meses` : "Revisión periódica quitada");
    await onChanged();
  };

  const eliminar = async () => {
    if (pdf) await api.storage.from("instructivos").remove(pdf.file_path);
    const { error } = await api.from("wiki_docs").delete().eq("id", doc.id);
    if (error) return toast.error(error.message);
    toast.success("Instructivo eliminado");
    await onDeleted();
  };

  const descargar = () => {
    if (!pdfSrc) return;
    const a = document.createElement("a");
    a.href = pdfSrc;
    a.download = pdf?.file_name || `${doc.title}.pdf`;
    a.click();
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft /> Volver
        </Button>
        <nav className="flex min-w-0 items-center gap-1 text-2sm text-muted-foreground">
          <span>Instructivos</span>
          {breadcrumb.map((b) => (
            <span key={b.id} className="inline-flex items-center gap-1">
              <ChevronRight className="size-3.5" />
              {b.name}
            </span>
          ))}
        </nav>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="panel h-fit overflow-hidden">
          {viendo && (
            <div className="flex flex-wrap items-center gap-2 border-b border-warn/40 bg-warn/10 px-3 py-2 text-2sm">
              <span>
                Estás viendo la <b>versión {viendo.version}</b> ({formatDate(viendo.created_at)}), que ya no es la vigente.
              </span>
              <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => setViendo(null)}>
                Volver a la actual
              </Button>
            </div>
          )}
          {loadingPdf ? (
            <div className="grid h-[calc(var(--av)*0.70)] place-items-center text-sm text-muted-foreground">
              <Loader2 className="size-6 animate-spin" />
            </div>
          ) : pdfSrc ? (
            <VisorPdf src={pdfSrc} className="h-[min(calc(var(--av)*0.78),900px)]" />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 bg-grid px-6 py-10 text-center">
              <FileText className="size-7 text-muted-foreground" />
              <p className="text-sm font-medium">Este instructivo todavía no tiene PDF</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                {canWrite ? "Subilo para que el equipo pueda leerlo y buscar dentro del texto." : "Avisale a quien lo cargó para que suba el documento."}
              </p>
              {canWrite && (
                <Button onClick={() => replaceInput.current?.click()} disabled={replacing}>
                  {replacing ? <Loader2 className="animate-spin" /> : <Upload />} Subir PDF
                </Button>
              )}
            </div>
          )}
        </div>

        <aside className="panel h-fit space-y-5 p-5">
          {editing ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Título</Label>
                <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Descripción</Label>
                <Textarea rows={4} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Etiquetas</Label>
                <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="vpn, red" />
              </div>
              <div className="space-y-1.5">
                <Label>Carpeta</Label>
                <Select value={form.folder} onValueChange={(v) => setForm({ ...form, folder: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="root">Inicio (sin carpeta)</SelectItem>
                    {carpetas.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2 pt-1">
                <Button onClick={guardar} className="flex-1">
                  Guardar
                </Button>
                <Button variant="outline" onClick={() => setEditing(false)}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <p className="eyebrow">Instructivo</p>
                <h1 className="mt-1 text-lg font-semibold leading-snug tracking-tight">{doc.title}</h1>
                {doc.descripcion ? (
                  <p className="mt-2 whitespace-pre-line text-2sm leading-relaxed text-muted-foreground">{doc.descripcion}</p>
                ) : (
                  <p className="mt-2 text-2sm italic text-muted-foreground/70">Sin descripción.</p>
                )}
                {doc.tags?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {doc.tags.map((t) => (
                      <span key={t} className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="size-3.5" /> {vistas(doc.views)}
                  </span>
                  <span>Actualizado {formatDate(doc.updated_at)}</span>
                </p>
              </div>

              {(pdf || canWrite) && (
                <div className="flex gap-2">
                  {pdf && (
                    <Button onClick={descargar} disabled={!pdfSrc} className="flex-1">
                      <Download /> Descargar
                    </Button>
                  )}
                  {canWrite && (
                    <Button variant="outline" onClick={() => setEditing(true)} className="flex-1">
                      <Pencil /> Editar
                    </Button>
                  )}
                  {canWrite && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="icon" aria-label="Más acciones">
                          <MoreVertical />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {pdf && (
                          <DropdownMenuItem onClick={() => replaceInput.current?.click()} disabled={replacing}>
                            <RefreshCw /> Reemplazar PDF
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => setEditing(true)}>
                          <FolderInput /> Mover a otra carpeta
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => setConfirmDelete(true)}>
                          <Trash2 /> Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              )}

              <ChecklistInstructivo docId={doc.id} titulo={doc.title} pasos={doc.pasos ?? []} canWrite={canWrite} onChanged={onChanged} />

              <PanelInstructivo docId={doc.id} canWrite={canWrite} viendo={viendo?.id ?? null} onVerVersion={setViendo} onCambio={onChanged} />

              {(doc.review_by || canWrite) && (
                <div className="border-t border-border/70 pt-4 text-2sm">
                  <p className="eyebrow">Revisión</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {doc.review_by ? (
                      <span className={cn("font-medium", porRevisar(doc) && "text-crit")}>
                        {porRevisar(doc) ? "Para revisar desde el " : "Próxima: "}
                        {formatDate(doc.review_by)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Sin revisión periódica</span>
                    )}
                    {canWrite && (
                      <Select value="" onValueChange={(v) => void programarRevision(Number(v))}>
                        <SelectTrigger className="h-7 w-auto gap-1 text-xs">
                          <SelectValue placeholder={doc.review_by ? "Revisado / cambiar" : "Programar"} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="3">Revisado: volver en 3 meses</SelectItem>
                          <SelectItem value="6">Revisado: volver en 6 meses</SelectItem>
                          <SelectItem value="12">Revisado: volver en 12 meses</SelectItem>
                          {doc.review_by && <SelectItem value="0">Sin revisión periódica</SelectItem>}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              )}

              <details className="group border-t border-border/70 pt-3 text-2sm">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                  <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" /> Más datos
                </summary>
                <dl className="mt-3 grid grid-cols-2 gap-3">
                  {pdf && <Meta label="Archivo" value={pdf.file_name} wide />}
                  {pdf && <Meta label="Tamaño" value={formatBytes(pdf.file_size)} />}
                  <Meta label="Vistas" value={String(doc.views ?? 0)} />
                  <Meta label="Creado" value={formatDate(doc.created_at)} />
                  <Meta label="Actualizado" value={formatDate(doc.updated_at)} />
                </dl>
              </details>
            </>
          )}
        </aside>
      </div>

      <input
        ref={replaceInput}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void reemplazar(f);
          e.target.value = "";
        }}
      />

      <Dialog open={!!pendiente} onOpenChange={(v) => !v && !replacing && setPendiente(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{pdf ? "Nueva versión del instructivo" : "Subir el PDF"}</DialogTitle>
            <DialogDescription>
              {pdf
                ? "La versión actual queda guardada en Versiones. Si es de lectura obligatoria, todos van a tener que volver a leerlo."
                : pendiente?.name}
            </DialogDescription>
          </DialogHeader>
          {pdf && (
            <div className="space-y-1.5">
              <Label>¿Qué cambió?</Label>
              <Textarea
                rows={3}
                value={cambios}
                onChange={(e) => setCambios(e.target.value)}
                placeholder="Ej.: se agregó el paso para configurar la VPN en Windows 11"
                maxLength={500}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPendiente(null)} disabled={replacing}>
              Cancelar
            </Button>
            <Button onClick={() => void subirVersion()} disabled={replacing}>
              {replacing ? <Loader2 className="animate-spin" /> : <Upload />} {pdf ? "Subir versión" : "Subir PDF"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar “{doc.title}”?</AlertDialogTitle>
            <AlertDialogDescription>Se borran el documento y su PDF. Queda registrado en auditoría.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={eliminar}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Meta({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-0.5 truncate font-medium" title={value}>
        {value}
      </dd>
    </div>
  );
}
