import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Copy, Eye, EyeOff, History, Loader2, RotateCcw, Share2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type Historial = {
  eventos: {
    accion: string;
    actor_nombre: string | null;
    created_at: string;
    via: string | null;
    version: string | null;
  }[];
  versiones: {
    id: string;
    usuario_anterior: string | null;
    cambiado_por_nombre: string | null;
    created_at: string;
  }[];
  accesos: {
    id: string;
    user_id: string;
    full_name: string | null;
    hasta: string | null;
    motivo: string | null;
    creado_por_nombre: string | null;
    created_at: string;
    revocado_at: string | null;
    vigente: boolean;
  }[];
};

const DURACIONES = [
  ["1", "1 hora"],
  ["8", "8 horas (una jornada)"],
  ["24", "1 día"],
  ["168", "1 semana"],
  ["720", "1 mes"],
  ["0", "Sin vencimiento"],
] as const;

const fecha = (f: string) =>
  new Date(f).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" });

function textoEvento(e: Historial["eventos"][number]) {
  if (e.accion === "revelar") {
    if (e.via === "copiar") return "copió la clave";
    if (e.via === "version") return "vio una clave anterior";
    return "vio la clave";
  }
  if (e.accion === "crear") return "la creó";
  if (e.accion === "eliminar") return "la eliminó";
  return "la editó";
}

/**
 * Historial de una credencial: quién la vio, copió o cambió; claves anteriores (verlas o restaurarlas)
 * y con quién está compartida (con vencimiento opcional).
 */
export function HistorialCredencial({
  id,
  servicio,
  puedeEditar,
  onCambio,
}: {
  id: string;
  servicio: string;
  puedeEditar: boolean;
  onCambio: () => void;
}) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["credencial-historial", id],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await api.rpc("historial_credencial", { _id: id });
      if (error) throw error;
      return data as Historial;
    },
  });
  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ["credencial-historial", id] });
    onCambio();
  };
  const vigentes = data?.accesos.filter((a) => a.vigente) ?? [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label="Historial y compartir"
          title="Historial y compartir"
        >
          <History className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{servicio}</DialogTitle>
          <DialogDescription>
            Quién la usó, sus claves anteriores y con quién está compartida.
          </DialogDescription>
        </DialogHeader>
        {isLoading || !data ? (
          <div className="skeleton h-48" />
        ) : (
          <Tabs defaultValue="actividad">
            <TabsList className="w-full">
              <TabsTrigger value="actividad" className="flex-1">
                Actividad
              </TabsTrigger>
              <TabsTrigger value="versiones" className="flex-1">
                Claves anteriores ({data.versiones.length})
              </TabsTrigger>
              <TabsTrigger value="compartir" className="flex-1">
                Compartida ({vigentes.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="actividad" className="mt-3">
              {data.eventos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Todavía no hay actividad registrada.
                </p>
              ) : (
                <ul className="max-h-[50vh] space-y-1 overflow-y-auto pr-1">
                  {data.eventos.map((e, i) => (
                    <li
                      key={i}
                      className="flex items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm odd:bg-muted/30"
                    >
                      <span>
                        <b>{e.actor_nombre || "Alguien"}</b> {textoEvento(e)}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {fecha(e.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="versiones" className="mt-3">
              {data.versiones.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Cada vez que se cambie la clave, la anterior va a quedar guardada acá (cifrada).
                </p>
              ) : (
                <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
                  {data.versiones.map((v) => (
                    <Version key={v.id} v={v} puedeEditar={puedeEditar} onRestaurada={refrescar} />
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="compartir" className="mt-3 space-y-3">
              {puedeEditar && <Compartir credId={id} onListo={refrescar} />}
              {data.accesos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No está compartida con nadie en particular.
                </p>
              ) : (
                <ul className="max-h-[35vh] space-y-1.5 overflow-y-auto pr-1">
                  {data.accesos.map((a) => (
                    <li
                      key={a.id}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm",
                        !a.vigente && "opacity-55",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{a.full_name}</span>{" "}
                        {a.vigente ? (
                          <Badge variant={a.hasta ? "warn" : "secondary"} className="ml-1">
                            {a.hasta ? `hasta ${fecha(a.hasta)}` : "sin vencimiento"}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="ml-1">
                            {a.revocado_at ? "revocado" : "vencido"}
                          </Badge>
                        )}
                        <span className="block text-[11px] text-muted-foreground">
                          Compartió {a.creado_por_nombre} el {fecha(a.created_at)}
                          {a.motivo ? ` · ${a.motivo}` : ""}
                        </span>
                      </span>
                      {a.vigente && puedeEditar && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={async () => {
                            const { error } = await api.rpc("revocar_acceso_credencial", {
                              _id: a.id,
                            });
                            if (error) return toast.error(error.message);
                            toast.success("Acceso revocado");
                            refrescar();
                          }}
                        >
                          <UserMinus className="size-3.5" /> Quitar
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-muted-foreground">
                Sirve para credenciales limitadas a ciertos roles: la persona la ve aunque su rol no
                esté en la lista. Al vencer, deja de verla sola.
              </p>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Version({
  v,
  puedeEditar,
  onRestaurada,
}: {
  v: Historial["versiones"][number];
  puedeEditar: boolean;
  onRestaurada: () => void;
}) {
  const [secreto, setSecreto] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const ver = async () => {
    if (secreto !== null) return setSecreto(null);
    setCargando(true);
    const { data, error } = await api.rpc("revelar_version_credencial", { _id: v.id });
    setCargando(false);
    if (error) return toast.error(error.message);
    setSecreto((data as { secreto: string }).secreto);
  };
  const restaurar = async () => {
    setCargando(true);
    const { error } = await api.rpc("restaurar_version_credencial", { _id: v.id });
    setCargando(false);
    setConfirmar(false);
    if (error) return toast.error(error.message);
    toast.success("Clave restaurada. La que estaba quedó en el historial.");
    onRestaurada();
  };
  return (
    <li className="rounded-lg border border-border px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          Reemplazada el <b>{fecha(v.created_at)}</b>
          <span className="block text-[11px] text-muted-foreground">
            {v.cambiado_por_nombre ? `por ${v.cambiado_por_nombre}` : ""}
            {v.usuario_anterior ? ` · usuario: ${v.usuario_anterior}` : ""}
          </span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="h-7"
          onClick={() => void ver()}
          disabled={cargando}
        >
          {cargando ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : secreto !== null ? (
            <EyeOff className="size-3.5" />
          ) : (
            <Eye className="size-3.5" />
          )}
          {secreto !== null ? "Ocultar" : "Ver"}
        </Button>
        {puedeEditar &&
          (confirmar ? (
            <Button
              size="sm"
              variant="destructive"
              className="h-7"
              onClick={() => void restaurar()}
              disabled={cargando}
            >
              ¿Restaurar esta?
            </Button>
          ) : (
            <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirmar(true)}>
              <RotateCcw className="size-3.5" /> Restaurar
            </Button>
          ))}
      </div>
      {secreto !== null && (
        <p className="mt-1.5 flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1 font-mono text-xs">
          <span className="min-w-0 flex-1 break-all">{secreto || "(vacía)"}</span>
          <button
            type="button"
            aria-label="Copiar"
            onClick={() => {
              void navigator.clipboard.writeText(secreto);
              toast.success("Copiada");
            }}
          >
            <Copy className="size-3.5" />
          </button>
        </p>
      )}
    </li>
  );
}

function Compartir({ credId, onListo }: { credId: string; onListo: () => void }) {
  const [persona, setPersona] = useState("");
  const [horas, setHoras] = useState("8");
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const { data: perfiles = [] } = useQuery({
    queryKey: ["directorio_usuarios"],
    staleTime: 5 * 60_000,
    queryFn: async () =>
      ((await api.rpc("directorio_usuarios")).data ?? []) as { id: string; full_name: string }[],
  });
  const compartir = async () => {
    if (!persona) return toast.error("Elegí con quién compartirla");
    setGuardando(true);
    const { error } = await api.rpc("compartir_credencial", {
      _id: credId,
      _user_id: persona,
      _horas: Number(horas),
      _motivo: motivo,
    });
    setGuardando(false);
    if (error) return toast.error(error.message);
    toast.success("Compartida: le llegó un aviso");
    setPersona("");
    setMotivo("");
    onListo();
  };
  return (
    <div className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label className="text-xs">Con quién</Label>
        <Select value={persona} onValueChange={setPersona}>
          <SelectTrigger>
            <SelectValue placeholder="Elegí una persona" />
          </SelectTrigger>
          <SelectContent>
            {perfiles.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Por cuánto tiempo</Label>
        <Select value={horas} onValueChange={setHoras}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DURACIONES.map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Input
        className="sm:col-span-2"
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        placeholder="Motivo (opcional): ej. cubre la guardia del sábado"
        maxLength={300}
      />
      <Button className="sm:col-span-2" onClick={() => void compartir()} disabled={guardando}>
        {guardando ? <Loader2 className="animate-spin" /> : <Share2 />} Compartir
      </Button>
    </div>
  );
}
