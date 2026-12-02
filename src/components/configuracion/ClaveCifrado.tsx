import { useState } from "react";
import { CheckCircle2, Download, KeyRound, Loader2, ShieldAlert } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { pedirSistema } from "./Respaldos";

export type EstadoClave = {
  origen: "variable" | "archivo" | "generada" | "provisoria";
  corta: boolean;
  generadaEn: string | null;
  error: string | null;
  huella: string;
  archivo: string | null;
  confirmada: { fecha: string; usuario: string } | null;
};

const ORIGEN: Record<EstadoClave["origen"], string> = {
  variable: "Configurada en el servicio (variable SECRETS_ENCRYPTION_KEY)",
  archivo: "Generada por el sistema y guardada en un archivo privado del servidor",
  generada: "Generada por el sistema recién, al arrancar",
  provisoria: "Provisoria (derivada de la conexión a la base)",
};

/**
 * Clave con la que se cifran las contraseñas de Credenciales. Guía para guardar una copia fuera del servidor:
 * sin ella, aunque haya respaldo, las contraseñas no se pueden recuperar.
 */
export function ClaveCifrado({
  clave,
  onCambio,
}: {
  clave: EstadoClave;
  onCambio: () => Promise<unknown> | void;
}) {
  const [pidiendo, setPidiendo] = useState(false);
  const [password, setPassword] = useState("");
  const [descargando, setDescargando] = useState(false);
  const [descargada, setDescargada] = useState(false);
  const [guardadaAfuera, setGuardadaAfuera] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const provisoria = clave.origen === "provisoria";
  const huella = clave.huella.match(/.{1,4}/g)?.join(" ") ?? clave.huella;

  const descargar = async () => {
    setDescargando(true);
    try {
      const r = await pedirSistema<{ contenido: string; huella: string }>(
        "/api/system/clave/copia",
        {
          method: "POST",
          body: JSON.stringify({ password }),
        },
      );
      const url = URL.createObjectURL(
        new Blob([r.contenido], { type: "text/plain;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `clave-cifrado-${r.huella}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      setDescargada(true);
      setPidiendo(false);
      setPassword("");
      toast.success("Copia descargada. Guardala fuera del servidor.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo descargar");
    } finally {
      setDescargando(false);
    }
  };

  const confirmar = async () => {
    setConfirmando(true);
    try {
      await pedirSistema("/api/system/clave/confirmar", { method: "POST", body: "{}" });
      toast.success("Listo: copia de la clave confirmada");
      setDescargada(false);
      setGuardadaAfuera(false);
      await onCambio();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo confirmar");
    } finally {
      setConfirmando(false);
    }
  };

  return (
    <Card
      className={cn("panel", !clave.confirmada && "border-warn/40", provisoria && "border-crit/40")}
    >
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <KeyRound className="size-4 text-primary" /> Clave de cifrado de las contraseñas
        </CardTitle>
        {provisoria ? (
          <Badge variant="crit">Provisoria</Badge>
        ) : clave.confirmada ? (
          <Badge variant="ok" className="gap-1">
            <CheckCircle2 className="size-3" /> Copia guardada
          </Badge>
        ) : (
          <Badge variant="warn">Falta guardar una copia</Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Las contraseñas de <b>Credenciales</b> y de la agenda se guardan cifradas con esta clave.
          Los respaldos <b>no la incluyen</b> a propósito: si alguien se lleva un respaldo, no puede
          leerlas.
        </p>
        <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Origen</dt>
          <dd>{ORIGEN[clave.origen]}</dd>
          <dt className="text-muted-foreground">Huella</dt>
          <dd>
            <code className="font-mono">{huella}</code>{" "}
            <span className="text-muted-foreground">
              (para comprobar que una copia es la misma clave)
            </span>
          </dd>
          {clave.archivo && (
            <>
              <dt className="text-muted-foreground">Archivo</dt>
              <dd className="break-all font-mono">{clave.archivo}</dd>
            </>
          )}
          {clave.confirmada && (
            <>
              <dt className="text-muted-foreground">Copia confirmada</dt>
              <dd>
                {new Date(clave.confirmada.fecha).toLocaleString("es-AR")} por{" "}
                {clave.confirmada.usuario}
              </dd>
            </>
          )}
        </dl>

        {provisoria ? (
          <div className="flex gap-2.5 rounded-lg border border-crit/35 bg-crit/8 px-3 py-2.5">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-crit" />
            <p>
              El sistema no pudo crear una clave propia{clave.error ? ` (${clave.error})` : ""}.
              Pedile al administrador del servidor que configure{" "}
              <code className="font-mono">SECRETS_ENCRYPTION_KEY</code> y reinicie el servicio.
            </p>
          </div>
        ) : !clave.confirmada ? (
          <div className="space-y-2 rounded-lg border border-warn/35 bg-warn/8 px-3 py-3">
            <p className="font-medium">
              Guardá una copia de la clave fuera del servidor (una sola vez):
            </p>
            <ol className="list-decimal space-y-1 pl-5 text-[13px]">
              <li className={cn(descargada && "text-muted-foreground line-through")}>
                Descargá la copia (te pide tu contraseña).
              </li>
              <li>
                Guardala en un <b>pendrive</b>, un <b>gestor de contraseñas</b> o impresa en un
                lugar seguro. <b>No</b> junto a los respaldos.
              </li>
              <li>Confirmá acá que ya la guardaste.</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                size="sm"
                variant={descargada ? "outline" : "default"}
                onClick={() => setPidiendo(true)}
              >
                <Download className="size-3.5" />{" "}
                {descargada ? "Descargar de nuevo" : "1. Descargar copia"}
              </Button>
              {descargada && (
                <>
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={guardadaAfuera}
                      onCheckedChange={(v) => setGuardadaAfuera(v === true)}
                    />
                    Ya la guardé fuera del servidor
                  </label>
                  <Button
                    size="sm"
                    onClick={() => void confirmar()}
                    disabled={!guardadaAfuera || confirmando}
                  >
                    {confirmando && <Loader2 className="animate-spin" />} 3. Confirmar
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setPidiendo(true)}>
            <Download className="size-3.5" /> Descargar otra copia
          </Button>
        )}
        {clave.corta && (
          <p className="text-xs text-warn">
            La clave configurada es corta (menos de 32 caracteres). Sigue funcionando; no se cambia
            para no perder datos.
          </p>
        )}
      </CardContent>

      <Dialog open={pidiendo} onOpenChange={(v) => !descargando && setPidiendo(v)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Descargar la clave de cifrado</DialogTitle>
            <DialogDescription>
              Por seguridad, confirmá tu contraseña. Queda registrado en la auditoría.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void descargar();
            }}
            className="space-y-1.5"
          >
            <Label htmlFor="pass-clave">Tu contraseña</Label>
            <Input
              id="pass-clave"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
            />
          </form>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPidiendo(false)} disabled={descargando}>
              Cancelar
            </Button>
            <Button onClick={() => void descargar()} disabled={!password || descargando}>
              {descargando ? <Loader2 className="animate-spin" /> : <Download />} Descargar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
