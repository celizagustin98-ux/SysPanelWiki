import { useQuery } from "@tanstack/react-query";
import { LogOut, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { StatTile } from "@/components/StatTile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ClaveCifrado, type EstadoClave } from "./ClaveCifrado";
import { bytes, Respaldos, type EstadoRespaldos } from "./Respaldos";

type Salud = {
  disco: { libre: number; total: number } | null;
  baseBytes: number;
  memoria: number;
  uptime: number;
  node: string;
  respaldos: EstadoRespaldos;
  clave: EstadoClave;
  sesiones: {
    user_id: string;
    full_name: string | null;
    username: string | null;
    cantidad: number;
    ultima: string;
  }[];
  yo: string;
};

function duracion(seg: number) {
  const d = Math.floor(seg / 86400);
  const h = Math.floor((seg % 86400) / 3600);
  return d ? `${d} d ${h} h` : `${h} h ${Math.floor((seg % 3600) / 60)} min`;
}

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const p = await r.json().catch(() => null);
  if (!r.ok) throw new Error(p?.error || "No se pudo completar");
  return p as T;
}

/** Disco, base, respaldos guiados, clave de cifrado y sesiones abiertas. */
export function SaludSistema() {
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["salud-sistema"],
    queryFn: () => pedir<Salud>("/api/system/salud"),
    // Mientras se hace un respaldo, se actualiza seguido para mostrar en qué paso va.
    refetchInterval: (q) => (q.state.data?.respaldos.enCurso ? 2000 : 60_000),
  });

  const cerrarSesiones = async (userId: string, nombre: string) => {
    try {
      const r = await pedir<{ cerradas: number }>("/api/system/sesiones/cerrar", {
        method: "POST",
        body: JSON.stringify({ userId }),
      });
      toast.success(
        `${r.cerradas} ${r.cerradas === 1 ? "sesión cerrada" : "sesiones cerradas"} de ${nombre}`,
      );
      await refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cerrar");
    }
  };

  if (isLoading) return <div className="skeleton h-40" />;
  if (!data)
    return <p className="text-sm text-muted-foreground">No se pudo leer el estado del servidor.</p>;

  const usoDisco = data.disco ? 1 - data.disco.libre / data.disco.total : null;
  const ultimo = data.respaldos.respaldos.find((r) => r.motivo !== "subido" && r.verificado !== false);
  const horasDesdeRespaldo = ultimo
    ? (Date.now() - new Date(ultimo.fecha).getTime()) / 3600_000
    : null;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw className={cn("size-4", isFetching && "animate-spin")} /> Actualizar
        </Button>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Disco libre"
          value={data.disco ? bytes(data.disco.libre) : "—"}
          hint={
            data.disco
              ? `de ${bytes(data.disco.total)} (${Math.round((usoDisco ?? 0) * 100)}% usado)`
              : "no disponible"
          }
          tone={
            usoDisco != null && usoDisco > 0.9
              ? "crit"
              : usoDisco != null && usoDisco > 0.8
                ? "warn"
                : "ok"
          }
        />
        <StatTile label="Base de datos" value={bytes(data.baseBytes)} hint="tamaño actual" />
        <StatTile
          label="Último respaldo"
          value={ultimo ? new Date(ultimo.fecha).toLocaleDateString("es-AR") : "Nunca"}
          hint={
            ultimo
              ? `${new Date(ultimo.fecha).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })} · ${bytes(ultimo.bytes)}`
              : "hacé uno ahora"
          }
          tone={
            horasDesdeRespaldo == null || horasDesdeRespaldo > 48
              ? "crit"
              : horasDesdeRespaldo > 26
                ? "warn"
                : "ok"
          }
        />
        <StatTile
          label="Servidor encendido"
          value={duracion(data.uptime)}
          hint={`Node ${data.node} · ${bytes(data.memoria)} de memoria`}
        />
      </div>

      <Respaldos estado={data.respaldos} onCambio={refetch} />

      <ClaveCifrado clave={data.clave} onCambio={refetch} />

      <Card className="panel">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Sesiones abiertas</CardTitle>
        </CardHeader>
        <CardContent>
          {data.sesiones.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay sesiones abiertas.</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {data.sesiones.map((s) => {
                const nombre = s.full_name || s.username || "Usuario";
                const soyYo = s.user_id === data.yo;
                return (
                  <li key={s.user_id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{nombre}</span>
                      {soyYo && <span className="ml-1 text-xs text-muted-foreground">(vos)</span>}
                      <span className="block text-[11px] text-muted-foreground">
                        {s.cantidad} {s.cantidad === 1 ? "sesión" : "sesiones"} · última entrada{" "}
                        {new Date(s.ultima).toLocaleString("es-AR")}
                      </span>
                    </span>
                    {(!soyYo || s.cantidad > 1) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => void cerrarSesiones(s.user_id, nombre)}
                      >
                        <LogOut className="size-3.5" />{" "}
                        {soyYo ? "Cerrar las otras" : "Cerrar sesiones"}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
