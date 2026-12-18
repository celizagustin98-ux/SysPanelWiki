import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { BellRing, Loader2, Smartphone, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { activarPush, desactivarPush, estadoPush, type EstadoPush } from "@/lib/push";
import { cn } from "@/lib/utils";

/** Estado de las notificaciones push en este dispositivo, con activar / desactivar. */
export function usePush() {
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const qc = useQueryClient();
  const refrescar = useCallback(() => void estadoPush().then(setEstado).catch(() => setEstado("no-soportado")), []);
  useEffect(refrescar, [refrescar]);
  const activar = async () => {
    setOcupado(true);
    const error = await activarPush().catch((e: Error) => e.message);
    setOcupado(false);
    refrescar();
    void qc.invalidateQueries({ queryKey: ["push_dispositivos"] });
    if (error) toast.error(error);
    else toast.success("Listo: los avisos te van a llegar a este dispositivo");
  };
  const desactivar = async () => {
    setOcupado(true);
    await desactivarPush().catch(() => null);
    setOcupado(false);
    refrescar();
    void qc.invalidateQueries({ queryKey: ["push_dispositivos"] });
    toast.success("Notificaciones desactivadas en este dispositivo");
  };
  return { estado, ocupado, activar, desactivar };
}

const OCULTO = "nodara-push-invitacion-oculta";

/** Invitación en "Tu día" para activar los avisos en este dispositivo (se puede cerrar). */
export function InvitarPush() {
  const { estado, ocupado, activar } = usePush();
  const [oculto, setOculto] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(OCULTO) === "1");
  if (estado !== "inactivo" || oculto) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border/70 bg-primary/5 px-4 py-2.5 text-[13px]">
      <BellRing className="size-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <b>Recibí los avisos en este dispositivo</b>
        <span className="text-muted-foreground"> · tickets asignados, guardias y recordatorios, aunque Nodara esté cerrado.</span>
      </span>
      <Button size="sm" className="h-7" onClick={() => void activar()} disabled={ocupado}>
        {ocupado ? <Loader2 className="animate-spin" /> : <BellRing />} Activar
      </Button>
      <button
        type="button"
        aria-label="No mostrar más"
        className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"
        onClick={() => {
          localStorage.setItem(OCULTO, "1");
          setOculto(true);
        }}
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

const MENSAJE: Record<EstadoPush, string> = {
  activo: "Activas en este dispositivo.",
  inactivo: "Todavía no están activas en este dispositivo.",
  bloqueado: "Están bloqueadas para este sitio: habilitalas desde el candado de la barra de direcciones y volvé a intentar.",
  "sin-https": "Necesitan que Nodara se abra con https://. Pedile al administrador que lo active (deploy/https.sh).",
  "no-soportado": "Este navegador no las permite. Probá con Chrome o Edge, o instalá Nodara como app.",
};

type Dispositivo = { id: string; dispositivo: string | null; created_at: string; ultimo_ok: string | null };

/** Mi perfil: notificaciones push y los dispositivos donde están activas. */
export function AvisosDispositivo() {
  const { estado, ocupado, activar, desactivar } = usePush();
  const qc = useQueryClient();
  const { data: dispositivos = [] } = useQuery({
    queryKey: ["push_dispositivos"],
    queryFn: async () => ((await api.rpc("push_dispositivos")).data ?? []) as Dispositivo[],
  });
  const probar = async () => {
    const { error } = await api.rpc("push_probar");
    if (error) return toast.error(error.message);
    toast.success("Prueba enviada: llega en unos segundos");
  };
  const quitar = async (id: string) => {
    await api.rpc("push_quitar_dispositivo", { _id: id });
    void qc.invalidateQueries({ queryKey: ["push_dispositivos"] });
  };

  return (
    <Card className="panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BellRing className="size-4 text-primary" /> Notificaciones en el celular y la compu
        </CardTitle>
        <CardDescription>
          Te llegan como las de WhatsApp, aunque Nodara esté cerrado: tickets asignados, recordatorios, tu guardia y el resumen del día.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className={cn("text-sm", estado === "activo" ? "text-ok" : "text-muted-foreground")}>{estado ? MENSAJE[estado] : "Revisando…"}</p>
        <div className="flex flex-wrap gap-2">
          {estado === "activo" ? (
            <>
              <Button size="sm" variant="outline" onClick={() => void probar()}>
                <BellRing /> Mandar una prueba
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void desactivar()} disabled={ocupado}>
                Desactivar acá
              </Button>
            </>
          ) : (
            (estado === "inactivo" || estado === "bloqueado") && (
              <Button size="sm" onClick={() => void activar()} disabled={ocupado}>
                {ocupado ? <Loader2 className="animate-spin" /> : <BellRing />} Activar en este dispositivo
              </Button>
            )
          )}
        </div>
        {dispositivos.length > 0 && (
          <ul className="divide-y divide-border/70 rounded-lg border border-border/70">
            {dispositivos.map((d) => (
              <li key={d.id} className="flex items-center gap-2.5 px-3 py-2 text-[13px]">
                <Smartphone className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{d.dispositivo ?? "Dispositivo"}</span>
                  <span className="text-xs text-muted-foreground">
                    Activado el {new Date(d.created_at).toLocaleDateString("es-AR")}
                    {d.ultimo_ok ? ` · último aviso ${new Date(d.ultimo_ok).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label="Quitar dispositivo"
                  className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-crit"
                  onClick={() => void quitar(d.id)}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
