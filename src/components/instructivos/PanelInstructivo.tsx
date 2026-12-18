import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  BookCheck,
  CheckCircle2,
  Eye,
  History,
  Loader2,
  RotateCcw,
  Ticket,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api/client";
import { useRoles } from "@/lib/roles";
import { cn } from "@/lib/utils";

export type DetalleInstructivo = {
  version: number;
  obligatoria: boolean;
  roles: string[];
  versiones: {
    id: string;
    version: number;
    file_name: string | null;
    file_size: number | null;
    cambios: string | null;
    subido_por_nombre: string | null;
    created_at: string;
  }[];
  mia: { version: number; leido_at: string; al_dia: boolean } | null;
  leidos: number;
  total: number;
  lecturas: {
    user_id: string;
    full_name: string;
    version: number;
    leido_at: string;
    al_dia: boolean;
  }[];
  faltan: { id: string; full_name: string }[];
  faltanCantidad: number;
  tickets: { id: string; numero: number; titulo: string; estado: string; updated_at: string }[];
};

const fecha = (f: string) =>
  new Date(f).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export function useDetalleInstructivo(docId: string) {
  return useQuery({
    queryKey: ["instructivo_detalle", docId],
    queryFn: async () => {
      const { data, error } = await api.rpc("instructivo_detalle", { _id: docId });
      if (error) throw error;
      return data as DetalleInstructivo;
    },
  });
}

/**
 * Panel del instructivo: marcar como leído (y lectura obligatoria), versiones del PDF y tickets
 * donde se usó.
 */
export function PanelInstructivo({
  docId,
  canWrite,
  viendo,
  onVerVersion,
  onCambio,
}: {
  docId: string;
  canWrite: boolean;
  /** Versión que se está mirando (null = la actual). */
  viendo: string | null;
  onVerVersion: (v: { id: string; version: number; created_at: string } | null) => void;
  onCambio: () => Promise<void> | void;
}) {
  const qc = useQueryClient();
  const { data: d, isLoading } = useDetalleInstructivo(docId);
  const { data: roles = [] } = useRoles();
  const [marcando, setMarcando] = useState(false);
  const [verFaltan, setVerFaltan] = useState(false);
  const refrescar = () => void qc.invalidateQueries({ queryKey: ["instructivo_detalle", docId] });

  if (isLoading || !d) return <div className="skeleton h-32" />;

  const marcar = async () => {
    setMarcando(true);
    const { error } = await api.rpc("marcar_leido_instructivo", { _id: docId });
    setMarcando(false);
    if (error) return toast.error(error.message);
    toast.success("Marcado como leído");
    refrescar();
    void qc.invalidateQueries({ queryKey: ["instructivos_para_leer"] });
  };
  const configurar = async (obligatoria: boolean, rolesSel: string[]) => {
    const { error } = await api.rpc("configurar_lectura_instructivo", {
      _id: docId,
      _obligatoria: obligatoria,
      _roles: rolesSel,
    });
    if (error) return toast.error(error.message);
    refrescar();
  };
  const restaurar = async (id: string, version: number) => {
    const { error } = await api.rpc("instructivo_restaurar_version", { _version_id: id });
    if (error) return toast.error(error.message);
    toast.success(`Se volvió a la versión ${version} (queda como versión nueva)`);
    onVerVersion(null);
    refrescar();
    await onCambio();
  };

  return (
    <div className="space-y-4">
      {/* Lectura */}
      <section
        className={cn(
          "rounded-xl border p-3",
          d.obligatoria && !d.mia?.al_dia ? "border-warn/40 bg-warn/8" : "border-border",
        )}
      >
        <p className="eyebrow flex items-center gap-1.5">
          <BookCheck className="size-3.5" /> Lectura
          {d.obligatoria && (
            <Badge variant="warn" className="ml-1 h-4 px-1.5 text-[10px]">
              Obligatoria
            </Badge>
          )}
        </p>
        {d.mia?.al_dia ? (
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ok">
            <CheckCircle2 className="size-4" /> Lo leíste el {fecha(d.mia.leido_at)}
          </p>
        ) : (
          <>
            {d.mia && !d.mia.al_dia && (
              <p className="mt-1.5 text-xs text-warn">
                Hay una versión nueva desde que lo leíste: volvé a leerlo.
              </p>
            )}
            <Button
              size="sm"
              className="mt-2 w-full"
              onClick={() => void marcar()}
              disabled={marcando}
            >
              {marcando ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Marcar como leído
            </Button>
          </>
        )}
        {d.obligatoria && (
          <p className="mt-2 text-xs text-muted-foreground">
            Lo leyeron {d.leidos} de {d.total}
            {d.faltanCantidad > 0 && canWrite && (
              <button
                type="button"
                className="ml-1 text-primary hover:underline"
                onClick={() => setVerFaltan((v) => !v)}
              >
                · {verFaltan ? "ocultar" : `ver quién falta (${d.faltanCantidad})`}
              </button>
            )}
          </p>
        )}
        {verFaltan && d.faltan.length > 0 && (
          <ul className="mt-1.5 flex flex-wrap gap-1">
            {d.faltan.map((p) => (
              <li key={p.id} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                {p.full_name}
              </li>
            ))}
          </ul>
        )}
        {canWrite && (
          <div className="mt-3 space-y-2 border-t border-border/60 pt-2">
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={d.obligatoria}
                onCheckedChange={(v) => void configurar(v === true, d.roles)}
              />
              Lectura obligatoria
            </label>
            {d.obligatoria && (
              <div className="flex flex-wrap items-center gap-1">
                <Users className="size-3.5 text-muted-foreground" />
                {roles.map((r) => {
                  const sel = d.roles.includes(r.clave);
                  return (
                    <button
                      key={r.clave}
                      type="button"
                      onClick={() =>
                        void configurar(
                          true,
                          sel ? d.roles.filter((x) => x !== r.clave) : [...d.roles, r.clave],
                        )
                      }
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px]",
                        sel
                          ? "border-primary bg-primary/12 text-primary"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {r.nombre}
                    </button>
                  );
                })}
                <span className="w-full text-[10.5px] text-muted-foreground">
                  {d.roles.length
                    ? "Solo los roles marcados."
                    : "Sin marcar: todos los que ven Instructivos."}
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Versiones */}
      <section>
        <p className="eyebrow mb-1.5 flex items-center gap-1.5">
          <History className="size-3.5" /> Versiones · actual v{d.version}
        </p>
        {d.versiones.length <= 1 ? (
          <p className="text-xs text-muted-foreground">
            Única versión{canWrite ? ": al reemplazar el PDF, la anterior queda guardada acá." : "."}
          </p>
        ) : (
          <ul className="max-h-60 space-y-1 overflow-y-auto pr-1">
            {d.versiones.map((v) => {
              const esActual = v.version === d.version;
              return (
                <li
                  key={v.id}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-xs",
                    viendo === v.id ? "border-primary bg-primary/8" : "border-border/70",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold">v{v.version}</span>
                    <span className="text-muted-foreground">
                      {fecha(v.created_at)}
                      {v.subido_por_nombre ? ` · ${v.subido_por_nombre}` : ""}
                    </span>
                    {esActual ? (
                      <Badge variant="ok" className="ml-auto h-4 px-1.5 text-[10px]">
                        Actual
                      </Badge>
                    ) : (
                      <span className="ml-auto flex gap-0.5">
                        <button
                          type="button"
                          title="Ver esta versión"
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          onClick={() =>
                            onVerVersion(
                              viendo === v.id
                                ? null
                                : { id: v.id, version: v.version, created_at: v.created_at },
                            )
                          }
                        >
                          <Eye className="size-3.5" />
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            title="Volver a esta versión"
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            onClick={() => void restaurar(v.id, v.version)}
                          >
                            <RotateCcw className="size-3.5" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                  {v.cambios && <p className="mt-0.5 text-muted-foreground">{v.cambios}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Tickets donde se usó */}
      {d.tickets.length > 0 && (
        <section>
          <p className="eyebrow mb-1.5 flex items-center gap-1.5">
            <Ticket className="size-3.5" /> Usado en {d.tickets.length} ticket
            {d.tickets.length === 1 ? "" : "s"}
          </p>
          <ul className="space-y-0.5">
            {d.tickets.slice(0, 8).map((t) => (
              <li key={t.id}>
                <Link
                  to="/tareas"
                  search={{ ticket: t.id }}
                  className="block truncate rounded-md px-1.5 py-1 text-xs hover:bg-muted"
                  title={t.titulo}
                >
                  <span className="num font-medium text-primary">#{t.numero}</span> {t.titulo}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
