import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Loader2,
  Replace,
  ScanLine,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ActivoPicker, useActivosLite } from "@/components/activos/ActivoPicker";
import { VisorQr } from "@/components/activos/EscanerQR";
import { confirmar } from "@/components/Confirmar";
import { exportarCsv } from "@/components/tabla/Tabla";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

type ModeloLite = { id: string; nombre: string; stock: number };
export type CambioToner = {
  id: string;
  fecha: string;
  sector: string;
  activo_id: string | null;
  modelo_id: string;
  codigo_entra: string | null;
  codigo_sale: string | null;
  duracion_dias: number | null;
  tecnico_nombre: string;
  observacion: string | null;
  toner_modelos?: { nombre: string } | null;
};
type InfoCodigo = {
  unidad: {
    codigo: string;
    estado: string;
    modelo: string;
    modelo_id: string;
    instalada_sector: string | null;
    instalada_at: string | null;
    created_at: string;
    generado_por_nombre: string | null;
    retirada_at: string | null;
    baja_motivo: string | null;
    activo_codigo: string | null;
    activo_nombre: string | null;
  };
  cambios: {
    fecha: string;
    sector: string;
    tecnico_nombre: string;
    codigo_entra: string | null;
    codigo_sale: string | null;
    duracion_dias: number | null;
    activo_codigo: string | null;
    activo_nombre: string | null;
  }[];
};

const ESTADO_UNIDAD: Record<string, { label: string; tono: string }> = {
  en_stock: { label: "En depósito", tono: "text-ok" },
  instalada: { label: "Instalado", tono: "text-info" },
  retirada: { label: "Retirado (descartado)", tono: "text-muted-foreground" },
  baja: { label: "Dado de baja", tono: "text-muted-foreground" },
};
const ahoraLocal = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
const mesActual = () => new Date().toLocaleDateString("sv-SE").slice(0, 7);
const moverMes = (ym: string, n: number) => {
  const [a, m] = ym.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const nombreMes = (ym: string) => {
  const [a, m] = ym.split("-").map(Number);
  const t = new Date(a, m - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const fechaHora = (f: string) =>
  new Date(f).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

async function buscarCodigo(codigo: string) {
  const { data } = await api.rpc("vida_codigo_toner", { _codigo: codigo.trim() });
  return (data ?? null) as InfoCodigo | null;
}

/** Campo de código con búsqueda en vivo (y escaneo opcional con la cámara). */
function CampoCodigo({
  etiqueta,
  valor,
  onCambio,
  ayuda,
  icono,
  sugerencias,
  deshabilitado,
}: {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  ayuda: (info: InfoCodigo | null, buscando: boolean) => ReactNode;
  icono: ReactNode;
  /** Códigos para autocompletar (los del modelo elegido que están en el depósito). */
  sugerencias?: string[];
  deshabilitado?: string;
}) {
  const listaId = useId();
  const [escanear, setEscanear] = useState(false);
  const [info, setInfo] = useState<InfoCodigo | null>(null);
  const [buscando, setBuscando] = useState(false);
  useEffect(() => {
    const c = valor.trim();
    if (c.length < 3) return setInfo(null);
    setBuscando(true);
    const t = window.setTimeout(() => {
      void buscarCodigo(c).then((r) => {
        setInfo(r);
        setBuscando(false);
      });
    }, 300);
    return () => window.clearTimeout(t);
  }, [valor]);
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5">
        {icono} {etiqueta}
      </Label>
      <div className="flex gap-1.5">
        <Input
          value={valor}
          onChange={(e) => onCambio(e.target.value.toUpperCase())}
          placeholder={deshabilitado ?? "Ej.: HP58 012"}
          className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
          autoComplete="off"
          list={sugerencias?.length ? listaId : undefined}
          disabled={!!deshabilitado}
        />
        {sugerencias?.length ? (
          <datalist id={listaId}>
            {sugerencias.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0"
          title="Escanear la etiqueta"
          onClick={() => setEscanear(true)}
          disabled={!!deshabilitado}
        >
          <ScanLine className="size-4" />
        </Button>
      </div>
      <div className="min-h-[1.25rem] text-xs">
        {valor.trim().length >= 3 ? ayuda(info, buscando) : null}
      </div>
      <Dialog open={escanear} onOpenChange={setEscanear}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Escanear etiqueta</DialogTitle>
          </DialogHeader>
          <VisorQr
            activo={escanear}
            onResult={(t) => {
              onCambio(t.trim().toUpperCase());
              setEscanear(false);
            }}
            className="aspect-square w-full overflow-hidden rounded-xl"
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Formulario de cambio de tóner: entra uno del depósito (se descuenta solo) y se retira el de la impresora. */
function FormCambio({
  modelos,
  sectores,
  onListo,
}: {
  modelos: ModeloLite[];
  sectores: string[];
  onListo: () => void;
}) {
  const { profile } = useAuth();
  const { data: activos = [] } = useActivosLite();
  const { data: perfiles = [] } = useQuery({
    queryKey: ["directorio_usuarios"],
    staleTime: 5 * 60_000,
    queryFn: async () =>
      ((await api.rpc("directorio_usuarios")).data ?? []) as { id: string; full_name: string }[],
  });
  const vacio = () => ({
    fecha: ahoraLocal(),
    tecnico: profile?.id ?? "",
    sector: "",
    activo: null as string | null,
    modelo: "",
    entra: "",
    sinEtiqueta: false,
    sale: "",
    saleSinCodigo: false,
    obs: "",
  });
  const [f, setF] = useState(vacio);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (profile?.id && !f.tecnico) setF((x) => ({ ...x, tecnico: profile.id }));
  }, [profile?.id, f.tecnico]);
  const set = <K extends keyof ReturnType<typeof vacio>>(k: K, v: ReturnType<typeof vacio>[K]) =>
    setF((x) => ({ ...x, [k]: v }));

  const modeloSel = modelos.find((m) => m.id === f.modelo);
  // Códigos del modelo elegido que están en el depósito, para autocompletar.
  const { data: codigosModelo = [] } = useQuery({
    queryKey: ["toner_unidades", "disponibles", f.modelo],
    enabled: !!f.modelo,
    queryFn: async () =>
      (
        ((
          await api
            .from("toner_unidades")
            .select("codigo")
            .eq("modelo_id", f.modelo)
            .eq("estado", "en_stock")
            .order("codigo")
        ).data ?? []) as { codigo: string }[]
      ).map((u) => u.codigo),
  });

  // Al elegir la impresora se completa el sector y el modelo que usa (si están vacíos).
  const elegirImpresora = (id: string | null) => {
    const a = activos.find((x) => x.id === id);
    setF((x) => ({
      ...x,
      activo: id,
      sector: x.sector || a?.sector || "",
      modelo: x.modelo || (a?.toner_modelo_id ?? ""),
    }));
  };

  const guardar = async () => {
    if (!f.sector.trim()) return toast.error("Indicá el sector");
    if (!modeloSel) return toast.error("Elegí el modelo del tóner que entra");
    if (modeloSel.stock < 1) return toast.error(`No hay ${modeloSel.nombre} en el depósito`);
    if (!f.sinEtiqueta && !f.entra.trim())
      return toast.error("Indicá el código del tóner que entra (o marcá «no tiene etiqueta»)");
    setGuardando(true);
    const tecnico = perfiles.find((p) => p.id === f.tecnico);
    const { data, error } = await api.rpc("registrar_cambio_toner", {
      _fecha: f.fecha,
      _sector: f.sector,
      _activo_id: f.activo,
      _tecnico_id: f.tecnico || null,
      _tecnico_nombre: tecnico?.full_name ?? profile?.full_name ?? "",
      _codigo_entra: f.sinEtiqueta ? null : f.entra,
      _modelo_id: f.modelo,
      _codigo_sale: f.saleSinCodigo ? null : f.sale || null,
      _observacion: f.obs,
    });
    setGuardando(false);
    if (error) return toast.error(error.message);
    const r = data as { modelo: string; stock: number; duracion: number | null };
    toast.success(
      `Cambio registrado · quedan ${r.stock} ${r.modelo} en el depósito${r.duracion != null ? ` · el anterior duró ${r.duracion} días` : ""}`,
    );
    setF({ ...vacio(), tecnico: f.tecnico });
    onListo();
  };

  return (
    <Card className="panel">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Replace className="size-4 text-primary" /> Registrar cambio de tóner
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          El que entra sale del depósito y se descuenta solo. El que se retira se descarta.
        </p>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-2">
        <div className="grid content-start gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Fecha y hora</Label>
            <Input
              type="datetime-local"
              value={f.fecha}
              onChange={(e) => set("fecha", e.target.value)}
              className="[color-scheme:light] dark:[color-scheme:dark]"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Quién hizo el cambio</Label>
            <Select value={f.tecnico} onValueChange={(v) => set("tecnico", v)}>
              <SelectTrigger>
                <SelectValue placeholder="Elegí" />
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
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Sector</Label>
            <Input
              value={f.sector}
              onChange={(e) => set("sector", e.target.value)}
              list="sectores-cambio"
              placeholder="Consultorio 3, Secretaría, Guardia…"
            />
            <datalist id="sectores-cambio">
              {sectores.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>
              Impresora <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <ActivoPicker value={f.activo} onChange={elegirImpresora} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>
              Observación <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <Textarea
              rows={4}
              value={f.obs}
              onChange={(e) => set("obs", e.target.value)}
              placeholder="Algo para tener en cuenta de este cambio…"
            />
          </div>
        </div>

        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label>Modelo de tóner que se pone</Label>
            <Select
              value={f.modelo}
              onValueChange={(v) => setF((x) => ({ ...x, modelo: v, entra: "" }))}
            >
              <SelectTrigger className="h-11">
                <SelectValue placeholder="Elegí el modelo del depósito" />
              </SelectTrigger>
              <SelectContent>
                {modelos.map((m) => (
                  <SelectItem key={m.id} value={m.id} disabled={m.stock < 1}>
                    {m.nombre} · {m.stock < 1 ? "sin stock" : `hay ${m.stock}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {modeloSel
                ? `Se descuenta 1 ${modeloSel.nombre} del depósito (quedan ${Math.max(modeloSel.stock - 1, 0)}).`
                : "El descuento del depósito sale de este modelo."}
            </p>
          </div>
          <div className="rounded-xl border border-ok/30 bg-ok/5 p-3">
            {f.sinEtiqueta ? (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <ArrowDownToLine className="size-4 text-ok" /> Sin etiqueta: se descuenta solo por
                el modelo.
              </p>
            ) : (
              <CampoCodigo
                etiqueta="Código del tóner que entra"
                icono={<ArrowDownToLine className="size-4 text-ok" />}
                valor={f.entra}
                onCambio={(v) => set("entra", v)}
                sugerencias={codigosModelo}
                deshabilitado={f.modelo ? undefined : "Primero elegí el modelo"}
                ayuda={(info, buscando) =>
                  buscando ? (
                    <span className="text-muted-foreground">Buscando…</span>
                  ) : !info ? (
                    <span className="text-crit">No existe ese código</span>
                  ) : info.unidad.modelo_id !== f.modelo ? (
                    <span className="text-crit">
                      Este código es de un {info.unidad.modelo}, no de un{" "}
                      {modeloSel?.nombre ?? "modelo elegido"}
                    </span>
                  ) : info.unidad.estado === "en_stock" ? (
                    <span className="text-ok">✓ {info.unidad.modelo} · en depósito</span>
                  ) : (
                    <span className="text-crit">
                      {info.unidad.modelo} ·{" "}
                      {ESTADO_UNIDAD[info.unidad.estado]?.label ?? info.unidad.estado}
                      {info.unidad.instalada_sector ? ` en ${info.unidad.instalada_sector}` : ""}
                    </span>
                  )
                }
              />
            )}
            <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={f.sinEtiqueta}
                onCheckedChange={(v) => set("sinEtiqueta", v === true)}
              />{" "}
              No tiene etiqueta (se descuenta por el modelo)
            </label>
          </div>

          <div className="rounded-xl border border-border/80 bg-muted/20 p-3">
            {f.saleSinCodigo ? (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <ArrowUpFromLine className="size-4" /> El tóner que se retira no tiene código.
              </p>
            ) : (
              <CampoCodigo
                etiqueta="Código del tóner que se retira (se descarta)"
                icono={<ArrowUpFromLine className="size-4 text-muted-foreground" />}
                valor={f.sale}
                onCambio={(v) => set("sale", v)}
                ayuda={(info, buscando) =>
                  buscando ? (
                    <span className="text-muted-foreground">Buscando…</span>
                  ) : !info ? (
                    <span className="text-warn">
                      Código desconocido: se guarda igual como texto
                    </span>
                  ) : (
                    <span
                      className={
                        f.modelo && info.unidad.modelo_id !== f.modelo
                          ? "text-warn"
                          : "text-muted-foreground"
                      }
                    >
                      {info.unidad.modelo}
                      {f.modelo && info.unidad.modelo_id !== f.modelo
                        ? " (distinto del que entra)"
                        : ""}
                      {info.unidad.instalada_at
                        ? ` · instalado el ${new Date(info.unidad.instalada_at).toLocaleDateString("es-AR")}${info.unidad.instalada_sector ? ` en ${info.unidad.instalada_sector}` : ""}`
                        : ""}
                    </span>
                  )
                }
              />
            )}
            <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={f.saleSinCodigo}
                onCheckedChange={(v) => set("saleSinCodigo", v === true)}
              />{" "}
              No tiene código (puesto antes del sistema)
            </label>
          </div>

          <Button className="h-11" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? <Loader2 className="animate-spin" /> : <Replace />} Registrar cambio
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Historia de un código: generado, en depósito, instalado dónde, retirado y cuánto duró. */
function VidaCodigo() {
  const [q, setQ] = useState("");
  const [info, setInfo] = useState<InfoCodigo | null | undefined>(undefined);
  const [buscando, setBuscando] = useState(false);
  const buscar = async () => {
    if (q.trim().length < 3) return;
    setBuscando(true);
    setInfo(await buscarCodigo(q));
    setBuscando(false);
  };
  const u = info?.unidad;
  return (
    <Card className="panel">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <History className="size-4 text-primary" /> Vida de un código
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar();
          }}
        >
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value.toUpperCase())}
            placeholder="Código (ej. HP58 012)"
            className="h-9 font-mono"
          />
          <Button type="submit" size="sm" variant="outline" className="h-9" disabled={buscando}>
            {buscando ? <Loader2 className="animate-spin" /> : <Search className="size-4" />}
          </Button>
        </form>
        {info === null && <p className="text-sm text-muted-foreground">No existe ese código.</p>}
        {u && (
          <div className="space-y-2">
            <p className="text-sm">
              <span className="font-mono font-semibold">{u.codigo}</span> · {u.modelo} ·{" "}
              <span className={ESTADO_UNIDAD[u.estado]?.tono}>
                {ESTADO_UNIDAD[u.estado]?.label ?? u.estado}
              </span>
            </p>
            <ol className="linea-tiempo relative space-y-2.5 border-l border-border pl-4 text-2sm">
              <li>
                <p>Código generado{u.generado_por_nombre ? ` por ${u.generado_por_nombre}` : ""}</p>
                <p className="text-2xs text-muted-foreground">
                  {new Date(u.created_at).toLocaleDateString("es-AR")}
                </p>
              </li>
              {info!.cambios.map((c, i) => (
                <li key={i}>
                  <p>
                    {c.codigo_entra?.toUpperCase() === u.codigo.toUpperCase()
                      ? "Instalado"
                      : "Retirado"}{" "}
                    en <b>{c.sector}</b>
                    {c.activo_codigo ? ` · ${c.activo_codigo}` : ""}
                    {c.codigo_sale?.toUpperCase() === u.codigo.toUpperCase() &&
                    c.duracion_dias != null
                      ? ` · duró ${c.duracion_dias} días`
                      : ""}
                  </p>
                  <p className="text-2xs text-muted-foreground">
                    {fechaHora(c.fecha)} · {c.tecnico_nombre}
                  </p>
                </li>
              ))}
              {u.estado === "baja" && (
                <li>
                  <p>Dado de baja{u.baja_motivo ? ` (${u.baja_motivo})` : ""}</p>
                  {u.retirada_at && (
                    <p className="text-2xs text-muted-foreground">
                      {new Date(u.retirada_at).toLocaleDateString("es-AR")}
                    </p>
                  )}
                </li>
              )}
            </ol>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Solapa «Cambios de tóner»: carga del cambio, historial por mes con filtros y vida de cada código. */
export function CambiosToner({
  modelos,
  canWrite,
  canDelete,
  onRefresh,
}: {
  modelos: ModeloLite[];
  canWrite: boolean;
  canDelete: boolean;
  onRefresh: () => void;
}) {
  const qc = useQueryClient();
  const { data: activos = [] } = useActivosLite();
  const [mes, setMes] = useState(mesActual);
  const [sector, setSector] = useState("todos");
  const [tecnico, setTecnico] = useState("todos");
  const [modelo, setModelo] = useState("todos");
  const [q, setQ] = useState("");
  const { data: cambios = [], isLoading } = useQuery({
    queryKey: ["toner_cambios", mes],
    queryFn: async () => {
      const [a, m] = mes.split("-").map(Number);
      const desde = new Date(a, m - 1, 1).toISOString();
      const hasta = new Date(a, m, 1).toISOString();
      const { data, error } = await api
        .from("toner_cambios")
        .select("*")
        .gte("fecha", desde)
        .lte("fecha", hasta)
        .order("fecha", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as CambioToner[]).filter(
        (c) => new Date(c.fecha).getTime() < new Date(hasta).getTime(),
      );
    },
  });
  // Sectores conocidos (de los cambios y de Activos IT) para autocompletar.
  const { data: sectoresUsados = [] } = useQuery({
    queryKey: ["toner_cambios", "sectores"],
    staleTime: 5 * 60_000,
    queryFn: async () => [
      ...new Set(
        (
          ((
            await api
              .from("toner_cambios")
              .select("sector")
              .order("fecha", { ascending: false })
              .limit(500)
          ).data ?? []) as { sector: string }[]
        ).map((x) => x.sector),
      ),
    ],
  });
  const sectores = useMemo(
    () =>
      [
        ...new Set([
          ...sectoresUsados,
          ...activos.map((a) => a.sector).filter((s): s is string => !!s),
        ]),
      ].sort((x, y) => x.localeCompare(y, "es")),
    [sectoresUsados, activos],
  );
  const nombreModelo = (id: string) => modelos.find((m) => m.id === id)?.nombre ?? "—";
  const activo = (id: string | null) => activos.find((a) => a.id === id);

  const texto = q.trim().toLowerCase();
  const visibles = cambios.filter(
    (c) =>
      (sector === "todos" || c.sector === sector) &&
      (tecnico === "todos" || c.tecnico_nombre === tecnico) &&
      (modelo === "todos" || c.modelo_id === modelo) &&
      (!texto ||
        [c.codigo_entra, c.codigo_sale, c.sector, c.observacion, activo(c.activo_id)?.codigo].some(
          (v) =>
            String(v ?? "")
              .toLowerCase()
              .includes(texto),
        )),
  );
  const tecnicos = [...new Set(cambios.map((c) => c.tecnico_nombre))];
  const sectoresMes = [...new Set(cambios.map((c) => c.sector))];
  const conDuracion = visibles.filter((c) => (c.duracion_dias ?? 0) > 0);
  const duracionProm = conDuracion.length
    ? Math.round(conDuracion.reduce((s, c) => s + (c.duracion_dias ?? 0), 0) / conDuracion.length)
    : null;

  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ["toner_cambios"] });
    void qc.invalidateQueries({ queryKey: ["toner_estadisticas"] });
    onRefresh();
  };
  const anular = async (c: CambioToner) => {
    if (
      !(await confirmar(`¿Anular el cambio en ${c.sector}?`, {
        detalle: "El tóner que entró vuelve al depósito y se suma al stock.",
        accion: "Anular",
        peligro: true,
      }))
    )
      return;
    const { error } = await api.rpc("anular_cambio_toner", { _id: c.id });
    if (error) return toast.error(error.message);
    toast.success("Cambio anulado");
    refrescar();
  };
  const exportar = () =>
    exportarCsv(
      `cambios-toner-${mes}`,
      [
        { titulo: "Fecha", valor: (c: CambioToner) => new Date(c.fecha).toLocaleString("es-AR") },
        { titulo: "Sector", valor: (c) => c.sector },
        {
          titulo: "Impresora",
          valor: (c) =>
            activo(c.activo_id)
              ? `${activo(c.activo_id)!.codigo} ${activo(c.activo_id)!.descripcion || activo(c.activo_id)!.nombre}`
              : "",
        },
        { titulo: "Modelo", valor: (c) => nombreModelo(c.modelo_id) },
        { titulo: "Entra", valor: (c) => c.codigo_entra ?? "sin etiqueta" },
        { titulo: "Sale", valor: (c) => c.codigo_sale ?? "sin código" },
        { titulo: "Duró (días)", valor: (c) => c.duracion_dias ?? "" },
        { titulo: "Técnico", valor: (c) => c.tecnico_nombre },
        { titulo: "Observación", valor: (c) => c.observacion ?? "" },
      ],
      visibles,
    );

  return (
    <div className="space-y-4">
      {canWrite && <FormCambio modelos={modelos} sectores={sectores} onListo={refrescar} />}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
        <Card className="panel overflow-hidden">
          <CardHeader className="space-y-3 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base">Historial de cambios</CardTitle>
              <div className="ml-auto flex items-center rounded-lg border border-border bg-card shadow-xs">
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label="Mes anterior"
                  onClick={() => setMes((m) => moverMes(m, -1))}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="min-w-[8.5rem] text-center text-2sm font-semibold">
                  {nombreMes(mes)}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label="Mes siguiente"
                  onClick={() => setMes((m) => moverMes(m, 1))}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                onClick={exportar}
                disabled={!visibles.length}
              >
                <Download className="size-3.5" /> Excel
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[10rem] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Código, sector, impresora…"
                  className="h-8 pl-8"
                />
              </div>
              {[
                ["Sector", sector, setSector, sectoresMes],
                ["Técnico", tecnico, setTecnico, tecnicos],
              ].map(([l, v, setV, ops]) => (
                <Select
                  key={l as string}
                  value={v as string}
                  onValueChange={setV as (x: string) => void}
                >
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">{`Todo ${String(l).toLowerCase()}`}</SelectItem>
                    {(ops as string[]).map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ))}
              <Select value={modelo} onValueChange={setModelo}>
                <SelectTrigger className="h-8 w-44 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los modelos</SelectItem>
                  {[...new Set(cambios.map((c) => c.modelo_id))].map((id) => (
                    <SelectItem key={id} value={id}>
                      {nombreModelo(id)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">
              <b className="num text-foreground">{visibles.length}</b> cambios en{" "}
              {nombreMes(mes).toLowerCase()}
              {duracionProm != null && (
                <>
                  {" "}
                  · cada tóner duró <b className="num text-foreground">{duracionProm} días</b> en
                  promedio
                </>
              )}
            </p>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="skeleton m-4 h-24" />
            ) : visibles.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                {cambios.length
                  ? "Ningún cambio coincide con el filtro."
                  : "No hay cambios registrados este mes."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-muted/40 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left">Fecha</th>
                      <th className="px-3 py-2 text-left">Sector / impresora</th>
                      <th className="px-3 py-2 text-left">Modelo</th>
                      <th className="px-3 py-2 text-left">Entra</th>
                      <th className="px-3 py-2 text-left">Sale</th>
                      <th className="px-3 py-2 text-right">Duró</th>
                      <th className="px-3 py-2 text-left">Técnico</th>
                      {canDelete && <th className="w-10" />}
                    </tr>
                  </thead>
                  <tbody className="stagger">
                    {visibles.map((c) => {
                      const a = activo(c.activo_id);
                      return (
                        <tr
                          key={c.id}
                          className="border-t border-border/50 transition-colors hover:bg-muted/30"
                        >
                          <td className="num whitespace-nowrap px-4 py-2.5 text-xs">
                            {fechaHora(c.fecha)}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium">{c.sector}</p>
                            {a && (
                              <p className="text-2xs text-muted-foreground">
                                {a.codigo} · {a.descripcion || a.nombre}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-xs">{nombreModelo(c.modelo_id)}</td>
                          <td className="px-3 py-2.5">
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 font-mono text-xs",
                                c.codigo_entra ? "bg-ok/12 text-ok" : "text-muted-foreground",
                              )}
                            >
                              {c.codigo_entra ?? "sin etiqueta"}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 font-mono text-xs",
                                c.codigo_sale ? "bg-muted" : "text-muted-foreground",
                              )}
                            >
                              {c.codigo_sale ?? "sin código"}
                            </span>
                          </td>
                          <td className="num px-3 py-2.5 text-right text-xs">
                            {c.duracion_dias != null ? `${c.duracion_dias} d` : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {c.tecnico_nombre}
                            {c.observacion && (
                              <p
                                className="max-w-[12rem] truncate text-2xs text-muted-foreground"
                                title={c.observacion}
                              >
                                {c.observacion}
                              </p>
                            )}
                          </td>
                          {canDelete && (
                            <td className="px-2">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-7 text-muted-foreground hover:text-destructive"
                                aria-label="Anular cambio"
                                onClick={() => void anular(c)}
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
        <VidaCodigo />
      </div>
    </div>
  );
}
