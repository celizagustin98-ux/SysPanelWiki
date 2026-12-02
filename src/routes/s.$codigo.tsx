import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  CircleAlert,
  Clock,
  Copy,
  Loader2,
  MapPin,
  Search,
  Send,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand/BrandMark";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useMarca } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * Página pública del QR de un lugar: cualquiera (sin cuenta) le pide una tarea a Sistemas.
 * La solicitud llega a Tickets → Solicitudes. Con el código de seguimiento se ve en qué está.
 */
export const Route = createFileRoute("/s/$codigo")({
  ssr: false,
  head: () => ({ meta: [{ title: "Pedido a Sistemas" }, { name: "robots", content: "noindex" }] }),
  component: SolicitudPage,
});

type InfoLugar = {
  existe: boolean;
  activo: boolean;
  lugar: { nombre: string; sector: string; planta: string | null } | null;
  organizacion: string | null;
  area: string | null;
};

type Estado = {
  numero: number;
  estado: "nueva" | "aceptada" | "rechazada";
  motivo: string | null;
  lugar: string | null;
  creada: string;
  ticket: { numero: number; estado: string; resolucion: string | null } | null;
};

const GUARDADAS = "nodara-mis-solicitudes";
type Guardada = { seg: string; numero: number; fecha: string };

function leerGuardadas(): Guardada[] {
  try {
    return JSON.parse(localStorage.getItem(GUARDADAS) || "[]").slice(0, 5);
  } catch {
    return [];
  }
}
function guardar(g: Guardada) {
  try {
    localStorage.setItem(
      GUARDADAS,
      JSON.stringify([g, ...leerGuardadas().filter((x) => x.seg !== g.seg)].slice(0, 5)),
    );
  } catch {
    /* sin almacenamiento: igual se muestra el código en pantalla */
  }
}

/** Lo que ve quien pidió, en palabras simples. */
function explicar(e: Estado): {
  texto: string;
  tono: "info" | "ok" | "crit" | "warn";
  detalle?: string;
} {
  if (e.estado === "nueva") return { texto: "Recibido: Sistemas lo va a revisar", tono: "info" };
  if (e.estado === "rechazada")
    return { texto: "No se va a realizar", tono: "crit", detalle: e.motivo ?? undefined };
  const t = e.ticket?.estado;
  if (t === "resuelto" || t === "cerrado")
    return { texto: "Resuelto", tono: "ok", detalle: e.ticket?.resolucion ?? undefined };
  if (t === "en_curso") return { texto: "Están trabajando en tu pedido", tono: "warn" };
  if (t === "en_espera")
    return { texto: "En espera (falta un repuesto o una respuesta)", tono: "warn" };
  if (t === "cancelado") return { texto: "Cancelado", tono: "crit" };
  return { texto: "Aceptado: está en la cola de trabajo", tono: "info" };
}

async function consultar(seg: string) {
  const r = await fetch(`/api/solicitud/estado/${encodeURIComponent(seg.trim().toUpperCase())}`);
  const p = await r.json().catch(() => null);
  if (!r.ok) throw new Error(p?.error ?? "No se pudo consultar");
  return p as Estado;
}

function SolicitudPage() {
  const { codigo } = Route.useParams();
  const marca = useMarca();
  const info = useQuery({
    queryKey: ["solicitud-lugar", codigo],
    queryFn: async () => {
      const r = await fetch(`/api/solicitud/lugar/${encodeURIComponent(codigo)}`);
      if (!r.ok)
        throw new Error((await r.json().catch(() => null))?.error ?? "No se pudo leer el código");
      return (await r.json()) as InfoLugar;
    },
    retry: 1,
  });

  return (
    <div className="min-h-[var(--av)] bg-background">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-lg items-center gap-3 px-4">
          <BrandMark className="size-8" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-semibold">
              {info.data?.organizacion || marca.nombre}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {info.data?.area || marca.area}
            </p>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg space-y-4 px-4 pb-10 pt-4">
        {info.isLoading ? (
          <>
            <div className="skeleton h-20" />
            <div className="skeleton h-72" />
          </>
        ) : info.isError || !info.data?.existe ? (
          <Aviso
            titulo="Este QR no está registrado"
            texto="Avisá al área de Sistemas por teléfono."
          />
        ) : !info.data.activo ? (
          <Aviso
            titulo="Este QR ya no está habilitado"
            texto="Avisá al área de Sistemas por teléfono."
          />
        ) : (
          <Formulario codigo={codigo} lugar={info.data.lugar!} />
        )}
        <MisSolicitudes />
      </main>
    </div>
  );
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="panel p-6 text-center">
      <CircleAlert className="mx-auto size-10 text-warn" />
      <h1 className="mt-3 text-lg font-semibold">{titulo}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{texto}</p>
    </div>
  );
}

function Formulario({ codigo, lugar }: { codigo: string; lugar: NonNullable<InfoLugar["lugar"]> }) {
  const [busy, setBusy] = useState(false);
  const [urgente, setUrgente] = useState(false);
  const [enviada, setEnviada] = useState<{ numero: number; seguimiento: string } | null>(null);

  const enviar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const r = await fetch(`/api/solicitud/enviar/${encodeURIComponent(codigo)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(fd.entries()), urgente }),
      });
      const p = await r.json().catch(() => null);
      if (!r.ok) throw new Error(p?.error ?? "No se pudo enviar el pedido");
      if (p?.seguimiento)
        guardar({ seg: p.seguimiento, numero: p.numero, fecha: new Date().toISOString() });
      setEnviada({ numero: p?.numero ?? 0, seguimiento: p?.seguimiento ?? "" });
      window.dispatchEvent(new Event("solicitudes-guardadas"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo enviar el pedido");
    } finally {
      setBusy(false);
    }
  };

  if (enviada)
    return (
      <div className="panel p-6 text-center rise-in">
        <CheckCircle2 className="mx-auto size-12 text-ok" />
        <h1 className="mt-3 text-lg font-semibold">¡Pedido #{enviada.numero} enviado!</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Sistemas ya lo recibió y lo va a revisar.
        </p>
        {enviada.seguimiento && (
          <div className="mx-auto mt-4 max-w-xs rounded-xl border border-border bg-muted/30 p-3">
            <p className="text-xs text-muted-foreground">Tu código de seguimiento</p>
            <p className="mt-1 flex items-center justify-center gap-2 font-mono text-2xl font-semibold tracking-widest">
              {enviada.seguimiento}
              <button
                type="button"
                aria-label="Copiar código"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => {
                  void navigator.clipboard?.writeText(enviada.seguimiento);
                  toast.success("Código copiado");
                }}
              >
                <Copy className="size-4" />
              </button>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Volvé a escanear este QR para ver cómo va (queda guardado en este celular).
            </p>
          </div>
        )}
        <Button variant="outline" className="mt-4" onClick={() => setEnviada(null)}>
          Hacer otro pedido
        </Button>
      </div>
    );

  return (
    <form onSubmit={enviar} className="panel space-y-3.5 p-4 rise-in">
      <div>
        <h1 className="text-lg font-semibold">Pedido a Sistemas</h1>
        <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="size-3.5" /> {lugar.nombre} · {lugar.sector}
          {lugar.planta ? ` · ${lugar.planta}` : ""}
        </p>
      </div>
      {/* Campo trampa para bots: las personas no lo ven. */}
      <input
        type="text"
        name="sitio"
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />
      <div className="space-y-1.5">
        <Label htmlFor="descripcion">¿Qué necesitás?</Label>
        <Textarea
          id="descripcion"
          name="descripcion"
          required
          minLength={5}
          rows={4}
          placeholder="Ej.: no anda la impresora, necesito un usuario nuevo, se cortó internet en el consultorio…"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="nombre">Tu nombre</Label>
          <Input id="nombre" name="nombre" required minLength={2} autoComplete="name" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="interno">Interno o teléfono</Label>
          <Input id="interno" name="interno" inputMode="tel" placeholder="Opcional" />
        </div>
      </div>
      <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-sm">
        <Checkbox
          checked={urgente}
          onCheckedChange={(v) => setUrgente(v === true)}
          className="mt-0.5"
        />
        <span>
          <b>Es urgente</b>
          <span className="block text-xs text-muted-foreground">
            No puedo seguir trabajando sin esto.
          </span>
        </span>
      </label>
      <Button type="submit" className="h-11 w-full" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Send />} Enviar pedido
      </Button>
    </form>
  );
}

/** Pedidos hechos desde este celular, y consulta por código. */
function MisSolicitudes() {
  const [guardadas, setGuardadas] = useState<Guardada[]>([]);
  const [codigo, setCodigo] = useState("");
  const [consultado, setConsultado] = useState<Estado | null>(null);
  const [buscando, setBuscando] = useState(false);
  useEffect(() => {
    const leer = () => setGuardadas(leerGuardadas());
    leer();
    window.addEventListener("solicitudes-guardadas", leer);
    return () => window.removeEventListener("solicitudes-guardadas", leer);
  }, []);

  const buscar = async (e: FormEvent) => {
    e.preventDefault();
    if (codigo.trim().length < 4) return;
    setBuscando(true);
    try {
      setConsultado(await consultar(codigo));
    } catch (err) {
      setConsultado(null);
      toast.error(err instanceof Error ? err.message : "No se pudo consultar");
    } finally {
      setBuscando(false);
    }
  };

  return (
    <section className="space-y-2.5">
      {guardadas.length > 0 && (
        <div className="panel space-y-2 p-4">
          <h2 className="text-sm font-semibold">Tus pedidos recientes</h2>
          {guardadas.map((g) => (
            <EstadoGuardada key={g.seg} g={g} />
          ))}
        </div>
      )}
      <form onSubmit={buscar} className="panel space-y-2 p-4">
        <h2 className="text-sm font-semibold">¿Tenés un código de seguimiento?</h2>
        <div className="flex gap-2">
          <Input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            placeholder="Ej.: 4F7A2C9B"
            className="font-mono uppercase"
            maxLength={12}
          />
          <Button type="submit" variant="outline" disabled={buscando}>
            {buscando ? <Loader2 className="animate-spin" /> : <Search />} Ver
          </Button>
        </div>
        {consultado && <TarjetaEstado e={consultado} />}
      </form>
    </section>
  );
}

function EstadoGuardada({ g }: { g: Guardada }) {
  const q = useQuery({
    queryKey: ["solicitud-estado", g.seg],
    queryFn: () => consultar(g.seg),
    retry: 0,
  });
  if (q.isLoading) return <div className="skeleton h-14" />;
  if (!q.data) return null;
  return <TarjetaEstado e={q.data} />;
}

function TarjetaEstado({ e }: { e: Estado }) {
  const x = explicar(e);
  const Icono = x.tono === "ok" ? CheckCircle2 : x.tono === "crit" ? XCircle : Clock;
  return (
    <div
      className={cn(
        "flex gap-3 rounded-lg border p-3 text-sm",
        x.tono === "ok" && "border-ok/30 bg-ok/8",
        x.tono === "crit" && "border-crit/30 bg-crit/8",
        x.tono === "warn" && "border-warn/30 bg-warn/8",
        x.tono === "info" && "border-info/30 bg-info/8",
      )}
    >
      <Icono
        className={cn(
          "mt-0.5 size-4 shrink-0",
          x.tono === "ok" && "text-ok",
          x.tono === "crit" && "text-crit",
          x.tono === "warn" && "text-warn",
          x.tono === "info" && "text-info",
        )}
      />
      <div className="min-w-0">
        <p className="font-medium">
          Pedido #{e.numero} · {x.texto}
        </p>
        <p className="text-xs text-muted-foreground">
          {new Date(e.creada).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
          {e.lugar ? ` · ${e.lugar}` : ""}
        </p>
        {x.detalle && <p className="mt-1 text-[13px]">{x.detalle}</p>}
      </div>
    </div>
  );
}
