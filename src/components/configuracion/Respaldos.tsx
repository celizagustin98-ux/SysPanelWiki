import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  DatabaseBackup,
  Download,
  FolderSync,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type Respaldo = {
  nombre: string;
  bytes: number;
  fecha: string;
  motivo: string;
  verificado: boolean | null;
  archivos: number | null;
  copia: { ok: boolean; dir: string; error?: string } | null;
  version: string | null;
  nombreOriginal: string | null;
  claveCoincide: boolean | null;
};

export type ConfigRespaldos = {
  activo: boolean;
  hora: number;
  conservar: number;
  incluirArchivos: boolean;
  copiaDir: string;
};

export type EstadoRespaldos = {
  dir: string;
  dirArchivos: string;
  enCurso: boolean;
  fase: string | null;
  ultimoError: { mensaje: string; fecha: string } | null;
  restaurando: { fase: string; inicio: string } | null;
  ultimaRestauracion: {
    ok: boolean;
    fecha: string;
    nombre: string;
    seguridad?: string;
    error?: string;
    usuario?: string;
  } | null;
  config: ConfigRespaldos;
  proximo: string | null;
  herramientas: { pg_dump: boolean; psql: boolean; tar: boolean } | null;
  respaldos: Respaldo[];
};

export function bytes(n?: number | null) {
  if (!n) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString("es-AR", { maximumFractionDigits: i >= 3 ? 1 : 0 })} ${u[i]}`;
}

function haceCuanto(fecha: string) {
  const min = Math.round((Date.now() - new Date(fecha).getTime()) / 60_000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}

const fechaHora = (f: string) =>
  new Date(f).toLocaleString("es-AR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

const MOTIVOS: Record<
  string,
  { label: string; variant: "secondary" | "outline" | "info" | "warn" }
> = {
  automático: { label: "Automático", variant: "secondary" },
  manual: { label: "Manual", variant: "outline" },
  "antes de restaurar": { label: "Antes de restaurar", variant: "warn" },
  subido: { label: "Subido", variant: "info" },
};

export async function pedirSistema<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const p = await r.json().catch(() => null);
  if (!r.ok) throw new Error(p?.error || "No se pudo completar");
  return p as T;
}

type Problema = { tono: "crit" | "warn"; titulo: string; detalle: string; comando?: string };

function diagnosticar(e: EstadoRespaldos): Problema[] {
  const p: Problema[] = [];
  const ultimo = e.respaldos.find((r) => r.motivo !== "subido" && r.verificado !== false);
  if (e.herramientas && !e.herramientas.pg_dump)
    p.push({
      tono: "crit",
      titulo: "Los respaldos no pueden funcionar: falta una herramienta en el servidor",
      detalle: "Pedile a quien administra el servidor que ejecute este comando (una sola vez):",
      comando: "sudo apt install postgresql-client",
    });
  if (e.ultimoError)
    p.push({
      tono: "crit",
      titulo: `El último respaldo falló (${haceCuanto(e.ultimoError.fecha)})`,
      detalle: e.ultimoError.mensaje,
    });
  if (!ultimo)
    p.push({
      tono: "crit",
      titulo: "Todavía no hay ningún respaldo",
      detalle: "Hacé uno ahora con el botón de arriba.",
    });
  else if (Date.now() - new Date(ultimo.fecha).getTime() > 48 * 3600_000)
    p.push({
      tono: "crit",
      titulo: `El último respaldo es de ${haceCuanto(ultimo.fecha)}`,
      detalle: "Debería haber uno por día. Revisá que el respaldo automático esté encendido.",
    });
  if (!e.config.activo)
    p.push({
      tono: "warn",
      titulo: "El respaldo automático está apagado",
      detalle: "Encendelo en la configuración de abajo para que se haga solo todos los días.",
    });
  if (!e.config.copiaDir)
    p.push({
      tono: "warn",
      titulo: "Los respaldos están solo en este servidor",
      detalle:
        "Si se rompe el disco, se pierden también los respaldos. Elegí una carpeta en otro disco o en la red, o descargá uno cada tanto.",
    });
  else if (ultimo?.copia && !ultimo.copia.ok)
    p.push({
      tono: "warn",
      titulo: "No se pudo copiar el último respaldo a la carpeta externa",
      detalle: ultimo.copia.error ?? "Revisá que la carpeta siga disponible.",
    });
  return p;
}

/** Respaldos guiados: estado claro, configuración simple, lista, restauración paso a paso y subida. */
export function Respaldos({
  estado,
  onCambio,
}: {
  estado: EstadoRespaldos;
  onCambio: () => Promise<unknown> | void;
}) {
  const [haciendo, setHaciendo] = useState(false);
  const [restaurar, setRestaurar] = useState<string | null>(null);
  const [subir, setSubir] = useState(false);
  const problemas = diagnosticar(estado);
  const graves = problemas.some((p) => p.tono === "crit");
  const ultimo = estado.respaldos.find((r) => r.motivo !== "subido" && r.verificado !== false);
  const ocupado = haciendo || estado.enCurso;

  const respaldar = async () => {
    setHaciendo(true);
    try {
      await pedirSistema<{ nombre: string }>("/api/system/respaldos", {
        method: "POST",
        body: "{}",
      });
      toast.success("Respaldo hecho y verificado");
      await onCambio();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo hacer el respaldo");
      await onCambio();
    } finally {
      setHaciendo(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card
        className={cn(
          "panel overflow-hidden",
          graves ? "border-crit/40" : problemas.length ? "border-warn/40" : "border-ok/35",
        )}
      >
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <div
            className={cn(
              "grid size-14 shrink-0 place-items-center rounded-2xl",
              graves
                ? "bg-crit/12 text-crit"
                : problemas.length
                  ? "bg-warn/15 text-warn"
                  : "bg-ok/12 text-ok",
            )}
          >
            {graves ? <ShieldAlert className="size-7" /> : <ShieldCheck className="size-7" />}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-base font-semibold">
              {graves
                ? "Atención: tus datos no están bien protegidos"
                : problemas.length
                  ? "Respaldos funcionando, con una recomendación"
                  : "Tus datos están protegidos"}
            </p>
            <p className="text-sm text-muted-foreground">
              {ultimo ? (
                <>
                  Último respaldo <b className="text-foreground">{haceCuanto(ultimo.fecha)}</b> (
                  {fechaHora(ultimo.fecha)}){ultimo.verificado ? " · verificado" : ""}
                </>
              ) : (
                "Todavía no se hizo ningún respaldo."
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {estado.config.activo && estado.proximo
                ? `Próximo automático: ${fechaHora(estado.proximo)} · `
                : "Respaldo automático apagado · "}
              se guardan los últimos {estado.config.conservar}
              {estado.config.incluirArchivos ? " · incluye los archivos adjuntos" : ""}
            </p>
            {ocupado && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                <Loader2 className="size-3.5 animate-spin" />{" "}
                {estado.fase ?? "Haciendo el respaldo"}…
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
            <Button onClick={() => void respaldar()} disabled={ocupado || !!estado.restaurando}>
              {ocupado ? <Loader2 className="animate-spin" /> : <DatabaseBackup />} Hacer respaldo
              ahora
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                setRestaurar(estado.respaldos.find((r) => r.verificado !== false)?.nombre ?? "")
              }
              disabled={!estado.respaldos.length || ocupado}
            >
              <RotateCcw /> Restaurar un respaldo…
            </Button>
          </div>
        </CardContent>
      </Card>

      {problemas.length > 0 && (
        <div className="space-y-2">
          {problemas.map((p) => (
            <div
              key={p.titulo}
              className={cn(
                "flex gap-3 rounded-xl border px-4 py-3 text-sm",
                p.tono === "crit" ? "border-crit/35 bg-crit/8" : "border-warn/35 bg-warn/8",
              )}
            >
              {p.tono === "crit" ? (
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-crit" />
              ) : (
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
              )}
              <div className="min-w-0 space-y-1">
                <p className="font-medium">{p.titulo}</p>
                <p className="text-muted-foreground">{p.detalle}</p>
                {p.comando && (
                  <div className="flex items-center gap-2">
                    <code className="rounded-md bg-muted px-2 py-1 font-mono text-xs">
                      {p.comando}
                    </code>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => {
                        void navigator.clipboard.writeText(p.comando!);
                        toast.success("Comando copiado");
                      }}
                    >
                      Copiar
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {estado.ultimaRestauracion && (
        <div
          className={cn(
            "flex gap-3 rounded-xl border px-4 py-3 text-sm",
            estado.ultimaRestauracion.ok ? "border-info/30 bg-info/8" : "border-crit/35 bg-crit/8",
          )}
        >
          <History className="mt-0.5 size-4 shrink-0" />
          <p>
            {estado.ultimaRestauracion.ok
              ? `Se restauró un respaldo ${haceCuanto(estado.ultimaRestauracion.fecha)}${estado.ultimaRestauracion.usuario ? ` (${estado.ultimaRestauracion.usuario})` : ""}. Si hizo falta volver atrás, el estado anterior quedó guardado como «Antes de restaurar».`
              : `La última restauración falló y no se cambió nada: ${estado.ultimaRestauracion.error}`}
          </p>
        </div>
      )}

      <ConfigRespaldosCard config={estado.config} onGuardado={onCambio} />

      <Card className="panel">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <History className="size-4 text-primary" /> Respaldos guardados (
            {estado.respaldos.length})
          </CardTitle>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setSubir(true)}>
            <Upload className="size-3.5" /> Subir un respaldo
          </Button>
        </CardHeader>
        <CardContent>
          {estado.respaldos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay respaldos.</p>
          ) : (
            <ul className="divide-y divide-border/60 rounded-lg border border-border">
              {estado.respaldos.map((r) => {
                const m = MOTIVOS[r.motivo] ?? { label: r.motivo, variant: "outline" as const };
                return (
                  <li
                    key={r.nombre}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{fechaHora(r.fecha)}</span>
                        <span className="text-xs text-muted-foreground">{haceCuanto(r.fecha)}</span>
                        <Badge variant={m.variant} className="h-5 text-[10px]">
                          {m.label}
                        </Badge>
                        {r.verificado ? (
                          <Badge variant="ok" className="h-5 gap-1 text-[10px]">
                            <CheckCircle2 className="size-3" /> Verificado
                          </Badge>
                        ) : r.verificado === false ? (
                          <Badge variant="crit" className="h-5 text-[10px]">
                            Dañado
                          </Badge>
                        ) : null}
                        {r.copia?.ok && (
                          <Badge variant="info" className="h-5 gap-1 text-[10px]">
                            <FolderSync className="size-3" /> Copiado afuera
                          </Badge>
                        )}
                        {r.claveCoincide === false && (
                          <Badge variant="warn" className="h-5 text-[10px]">
                            Otra clave de cifrado
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Base {bytes(r.bytes)}
                        {r.archivos ? ` · archivos ${bytes(r.archivos)}` : ""}
                        {r.version ? ` · versión ${r.version}` : ""}
                        {r.nombreOriginal ? ` · ${r.nombreOriginal}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button asChild size="sm" variant="outline" className="h-7">
                        <a href={`/api/system/respaldos/${encodeURIComponent(r.nombre)}`} download>
                          <Download className="size-3.5" /> Base
                        </a>
                      </Button>
                      {r.archivos ? (
                        <Button asChild size="sm" variant="outline" className="h-7">
                          <a
                            href={`/api/system/respaldos/${encodeURIComponent(r.nombre)}?tipo=archivos`}
                            download
                          >
                            <Download className="size-3.5" /> Archivos
                          </a>
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7"
                        disabled={r.verificado === false || ocupado}
                        onClick={() => setRestaurar(r.nombre)}
                      >
                        <RotateCcw className="size-3.5" /> Restaurar
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            Carpeta en el servidor: <code className="font-mono">{estado.dir}</code>. Los respaldos
            no incluyen la clave de cifrado: guardala aparte (ver más abajo).
          </p>
        </CardContent>
      </Card>

      <RestaurarDialog
        respaldos={estado.respaldos}
        inicial={restaurar}
        onCerrar={() => {
          setRestaurar(null);
          void onCambio();
        }}
      />
      <SubirDialog
        open={subir}
        onOpenChange={setSubir}
        onSubido={async (nombre) => {
          await onCambio();
          setSubir(false);
          setRestaurar(nombre);
        }}
      />
    </div>
  );
}

function ConfigRespaldosCard({
  config,
  onGuardado,
}: {
  config: ConfigRespaldos;
  onGuardado: () => Promise<unknown> | void;
}) {
  const [f, setF] = useState(config);
  const [guardando, setGuardando] = useState(false);
  const [probando, setProbando] = useState(false);
  useEffect(() => setF(config), [config]);
  const cambiado = JSON.stringify(f) !== JSON.stringify(config);

  const guardar = async () => {
    setGuardando(true);
    try {
      await pedirSistema("/api/system/respaldos/config", {
        method: "PUT",
        body: JSON.stringify(f),
      });
      toast.success("Configuración de respaldos guardada");
      await onGuardado();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  };
  const probar = async () => {
    if (!f.copiaDir.trim()) return toast.error("Escribí la ruta de la carpeta");
    setProbando(true);
    try {
      await pedirSistema("/api/system/respaldos/probar-carpeta", {
        method: "POST",
        body: JSON.stringify({ dir: f.copiaDir }),
      });
      toast.success("La carpeta funciona: el sistema puede guardar ahí");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo usar esa carpeta");
    } finally {
      setProbando(false);
    }
  };

  return (
    <Card className="panel">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Configuración automática</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-start gap-2.5 text-sm">
          <Checkbox
            checked={f.activo}
            onCheckedChange={(v) => setF({ ...f, activo: v === true })}
            className="mt-0.5"
          />
          <span>
            <b>Hacer un respaldo automático todos los días</b>
            <span className="block text-xs text-muted-foreground">
              Recomendado. Se verifica solo y te avisa por el bot si falla.
            </span>
          </span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>A qué hora</Label>
            <Select
              value={String(f.hora)}
              onValueChange={(v) => setF({ ...f, hora: Number(v) })}
              disabled={!f.activo}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 24 }, (_, h) => (
                  <SelectItem key={h} value={String(h)}>
                    {String(h).padStart(2, "0")}:00
                    {h >= 1 && h <= 5 ? " (recomendado: de noche)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Cuántos guardar</Label>
            <Select
              value={String(f.conservar)}
              onValueChange={(v) => setF({ ...f, conservar: Number(v) })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[7, 14, 30, 60, 90].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    Los últimos {n} (≈ {n} días)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <label className="flex items-start gap-2.5 text-sm">
          <Checkbox
            checked={f.incluirArchivos}
            onCheckedChange={(v) => setF({ ...f, incluirArchivos: v === true })}
            className="mt-0.5"
          />
          <span>
            <b>Incluir los archivos adjuntos</b> (PDFs de instructivos, fotos, remitos)
            <span className="block text-xs text-muted-foreground">
              Ocupa más espacio, pero así no se pierde nada.
            </span>
          </span>
        </label>
        <div className="space-y-1.5">
          <Label>Copia en otro disco o carpeta de red (recomendado)</Label>
          <div className="flex gap-2">
            <Input
              value={f.copiaDir}
              onChange={(e) => setF({ ...f, copiaDir: e.target.value })}
              placeholder="/mnt/respaldos"
              className="font-mono"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => void probar()}
              disabled={probando}
            >
              {probando ? <Loader2 className="animate-spin" /> : <FolderSync />} Probar
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Ruta dentro del servidor (por ejemplo un disco externo o una carpeta de red ya montada).
            Cada respaldo se copia también ahí. Dejala vacía para no copiar.
          </p>
        </div>
        <div className="flex justify-end gap-2">
          {cambiado && (
            <Button variant="ghost" onClick={() => setF(config)}>
              Descartar
            </Button>
          )}
          <Button onClick={() => void guardar()} disabled={!cambiado || guardando}>
            {guardando && <Loader2 className="animate-spin" />} Guardar configuración
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type Avance = {
  restaurando: { fase: string; inicio: string } | null;
  ultima: { ok: boolean; fecha: string; error: string | null } | null;
};

/** Restauración en 4 pasos: elegir, entender qué pasa, confirmar y esperar. */
function RestaurarDialog({
  respaldos,
  inicial,
  onCerrar,
}: {
  respaldos: Respaldo[];
  inicial: string | null;
  onCerrar: () => void;
}) {
  const open = inicial !== null;
  const [paso, setPaso] = useState(1);
  const [nombre, setNombre] = useState("");
  const [archivos, setArchivos] = useState(false);
  const [confirmacion, setConfirmacion] = useState("");
  const [password, setPassword] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [avance, setAvance] = useState<Avance | null>(null);
  const [resultado, setResultado] = useState<{ ok: boolean; error?: string | null } | null>(null);
  const inicio = useRef<number>(0);

  useEffect(() => {
    if (!open) return;
    setPaso(1);
    setNombre(inicial || respaldos.find((r) => r.verificado !== false)?.nombre || "");
    setArchivos(false);
    setConfirmacion("");
    setPassword("");
    setAvance(null);
    setResultado(null);
  }, [open, inicial, respaldos]);

  // Paso 4: se consulta el avance hasta que termina.
  useEffect(() => {
    if (paso !== 4 || resultado) return;
    const t = window.setInterval(async () => {
      try {
        const r = await fetch("/api/system/restauracion", { credentials: "same-origin" });
        const a = (await r.json()) as Avance;
        setAvance(a);
        if (
          !a.restaurando &&
          a.ultima &&
          new Date(a.ultima.fecha).getTime() >= inicio.current - 5000
        ) {
          setResultado({ ok: a.ultima.ok, error: a.ultima.error });
        }
      } catch {
        /* el servidor puede estar ocupado: se reintenta */
      }
    }, 1500);
    return () => window.clearInterval(t);
  }, [paso, resultado]);

  const elegido = respaldos.find((r) => r.nombre === nombre);
  const corriendo = paso === 4 && !resultado;

  const restaurar = async () => {
    setEnviando(true);
    try {
      inicio.current = Date.now();
      await pedirSistema("/api/system/respaldos/restaurar", {
        method: "POST",
        body: JSON.stringify({ nombre, archivos, confirmacion, password }),
      });
      setPaso(4);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo iniciar la restauración");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !corriendo && onCerrar()}>
      <DialogContent
        className="sm:max-w-xl"
        onInteractOutside={(e) => corriendo && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="size-4 text-primary" /> Restaurar un respaldo
          </DialogTitle>
          <DialogDescription>
            Paso {Math.min(paso, 4)} de 4 ·{" "}
            {
              ["Elegí el respaldo", "Qué va a pasar", "Confirmá", "Restaurando"][
                Math.min(paso, 4) - 1
              ]
            }
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-1">
          {[1, 2, 3, 4].map((n) => (
            <span
              key={n}
              className={cn("h-1 flex-1 rounded-full", n <= paso ? "bg-primary" : "bg-muted")}
            />
          ))}
        </div>

        {paso === 1 && (
          <div className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
            {respaldos.map((r) => (
              <button
                key={r.nombre}
                type="button"
                disabled={r.verificado === false}
                onClick={() => setNombre(r.nombre)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50",
                  r.nombre === nombre
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{fechaHora(r.fecha)}</span>{" "}
                  <span className="text-xs text-muted-foreground">· {haceCuanto(r.fecha)}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {MOTIVOS[r.motivo]?.label ?? r.motivo} · base {bytes(r.bytes)}
                    {r.archivos ? ` · con archivos` : ""}
                  </span>
                </span>
                {r.verificado && <CheckCircle2 className="size-4 text-ok" />}
              </button>
            ))}
          </div>
        )}

        {paso === 2 && elegido && (
          <div className="space-y-3 text-sm">
            <p>
              Vas a volver el sistema a como estaba el <b>{fechaHora(elegido.fecha)}</b>.
            </p>
            <ul className="space-y-2">
              <li className="flex gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
                <span>
                  Se reemplazan <b>todos los datos</b> por los del respaldo. Lo cargado después de
                  esa fecha (tickets, cambios de tóner, equipos…) <b>se pierde</b>.
                </span>
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
                <span>
                  Antes de empezar se guarda <b>automáticamente un respaldo del estado actual</b>{" "}
                  («Antes de restaurar»), por si necesitás volver atrás.
                </span>
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
                <span>
                  Si algo falla en el medio, <b>no se cambia nada</b>: la base queda como estaba.
                </span>
              </li>
              <li className="flex gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-info" />
                <span>
                  Tarda unos minutos. Mientras tanto nadie puede usar el sistema, y al terminar
                  todos van a tener que volver a entrar.
                </span>
              </li>
            </ul>
            {elegido.archivos ? (
              <label className="flex items-start gap-2.5 rounded-lg border border-border p-3">
                <Checkbox
                  checked={archivos}
                  onCheckedChange={(v) => setArchivos(v === true)}
                  className="mt-0.5"
                />
                <span>
                  <b>Restaurar también los archivos adjuntos</b>
                  <span className="block text-xs text-muted-foreground">
                    Recupera PDFs y fotos borrados. Los archivos nuevos no se borran.
                  </span>
                </span>
              </label>
            ) : null}
            {elegido.claveCoincide === false && (
              <p className="rounded-lg border border-warn/35 bg-warn/8 px-3 py-2 text-xs">
                Este respaldo se hizo con <b>otra clave de cifrado</b>. Los datos se restauran, pero
                las contraseñas de Credenciales solo se van a poder leer si este servidor usa
                aquella clave.
              </p>
            )}
            {elegido.motivo === "subido" && (
              <p className="rounded-lg border border-info/30 bg-info/8 px-3 py-2 text-xs">
                Si este respaldo viene de otro servidor, para leer las contraseñas de Credenciales
                vas a necesitar la clave de cifrado de ese servidor.
              </p>
            )}
          </div>
        )}

        {paso === 3 && elegido && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void restaurar();
            }}
          >
            <p className="text-sm">
              Restaurar al <b>{fechaHora(elegido.fecha)}</b>
              {archivos ? " (con archivos adjuntos)" : ""}.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="conf-restaurar">
                Para confirmar, escribí <b className="font-mono">RESTAURAR</b>
              </Label>
              <Input
                id="conf-restaurar"
                value={confirmacion}
                onChange={(e) => setConfirmacion(e.target.value)}
                autoComplete="off"
                className="font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pass-restaurar">Tu contraseña</Label>
              <Input
                id="pass-restaurar"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
            <button type="submit" hidden />
          </form>
        )}

        {paso === 4 && (
          <div className="space-y-3 py-2 text-center">
            {!resultado ? (
              <>
                <Loader2 className="mx-auto size-10 animate-spin text-primary" />
                <p className="font-medium">{avance?.restaurando?.fase ?? "Preparando"}…</p>
                <p className="text-xs text-muted-foreground">
                  No cierres esta ventana. Puede tardar unos minutos.
                </p>
              </>
            ) : resultado.ok ? (
              <>
                <CheckCircle2 className="mx-auto size-10 text-ok" />
                <p className="font-medium">
                  Listo: el sistema quedó como el {elegido ? fechaHora(elegido.fecha) : ""}.
                </p>
                <p className="text-xs text-muted-foreground">
                  El estado anterior quedó guardado como «Antes de restaurar». Ahora hay que volver
                  a entrar.
                </p>
              </>
            ) : (
              <>
                <CircleAlert className="mx-auto size-10 text-crit" />
                <p className="font-medium">No se pudo restaurar. No se cambió nada.</p>
                <p className="text-xs text-muted-foreground">{resultado.error}</p>
              </>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          {paso > 1 && paso < 4 && (
            <Button variant="ghost" onClick={() => setPaso(paso - 1)}>
              <ArrowLeft /> Atrás
            </Button>
          )}
          {paso < 3 && (
            <Button onClick={() => setPaso(paso + 1)} disabled={!elegido}>
              Siguiente <ArrowRight />
            </Button>
          )}
          {paso === 3 && (
            <Button
              variant="destructive"
              onClick={() => void restaurar()}
              disabled={enviando || confirmacion.trim().toUpperCase() !== "RESTAURAR" || !password}
            >
              {enviando ? <Loader2 className="animate-spin" /> : <RotateCcw />} Restaurar ahora
            </Button>
          )}
          {paso === 4 && resultado?.ok && (
            <Button onClick={() => window.location.assign("/")}>Volver a entrar</Button>
          )}
          {paso === 4 && resultado && !resultado.ok && <Button onClick={onCerrar}>Cerrar</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SubirDialog({
  open,
  onOpenChange,
  onSubido,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubido: (nombre: string) => Promise<void>;
}) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  useEffect(() => {
    if (open) setArchivo(null);
  }, [open]);

  const subir = async () => {
    if (!archivo) return;
    if (!/\.sql\.gz$/i.test(archivo.name))
      return toast.error("Elegí un archivo de respaldo de la base (termina en .sql.gz)");
    setSubiendo(true);
    try {
      const r = await pedirSistema<{ nombre: string }>("/api/system/respaldos/subir", {
        method: "POST",
        body: archivo,
        headers: {
          "content-type": "application/gzip",
          "x-nombre-archivo": encodeURIComponent(archivo.name),
        },
      });
      toast.success("Respaldo subido y verificado");
      await onSubido(r.nombre);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir");
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !subiendo && onOpenChange(v)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Subir un respaldo</DialogTitle>
          <DialogDescription>
            Para traer un respaldo descargado antes o de otro servidor. Se verifica antes de
            aceptarlo; no se restaura hasta que lo confirmes.
          </DialogDescription>
        </DialogHeader>
        <Input type="file" accept=".gz" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        {archivo && (
          <p className="text-xs text-muted-foreground">
            {archivo.name} · {bytes(archivo.size)}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={subiendo}>
            Cancelar
          </Button>
          <Button onClick={() => void subir()} disabled={!archivo || subiendo}>
            {subiendo ? <Loader2 className="animate-spin" /> : <Upload />} Subir y verificar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
