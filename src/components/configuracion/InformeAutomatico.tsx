import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CalendarClock, Eye, Loader2, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pedirSistema } from "./Respaldos";

type Config = {
  activo: boolean;
  telegram: boolean;
  correo: boolean;
  destinatarios: string;
  ultimo?: string | null;
  smtp: {
    host: string;
    puerto: number;
    usuario: string;
    clave: string;
    remitente: string;
    tieneClave?: boolean;
  };
};
type Envio = {
  telegram: { ok: boolean; error?: string } | null;
  correo: { ok: boolean; error?: string } | null;
  nombreMes: string;
};

/**
 * Informe mensual automático: el día 1 se manda el resumen del mes anterior por Telegram (texto + archivo)
 * y por mail (HTML). Acá se configura, se ve una vista previa y se puede mandar a mano.
 */
export function InformeAutomatico() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["informe-mensual"],
    queryFn: () => pedirSistema<{ config: Config; mesAnterior: string }>("/api/system/informe"),
  });
  const [f, setF] = useState<Config | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  useEffect(() => {
    if (data) setF(data.config);
  }, [data]);
  if (!f || !data) return <div className="skeleton h-40" />;

  const set = (cambios: Partial<Config>) => setF({ ...f, ...cambios });
  const setSmtp = (cambios: Partial<Config["smtp"]>) =>
    setF({ ...f, smtp: { ...f.smtp, ...cambios } });
  const guardar = async () => {
    setOcupado("guardar");
    try {
      await pedirSistema("/api/system/informe", { method: "PUT", body: JSON.stringify(f) });
      toast.success("Informe mensual guardado");
      await qc.invalidateQueries({ queryKey: ["informe-mensual"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setOcupado(null);
    }
  };
  const enviar = async (canal: "telegram" | "correo" | "ambos") => {
    setOcupado(canal);
    try {
      const r = await pedirSistema<Envio>("/api/system/informe/enviar", {
        method: "POST",
        body: JSON.stringify({ canal }),
      });
      const partes = [
        r.telegram && (r.telegram.ok ? "Telegram ✓" : `Telegram: ${r.telegram.error}`),
        r.correo && (r.correo.ok ? "Mail ✓" : `Mail: ${r.correo.error}`),
      ].filter(Boolean);
      const fallo = (r.telegram && !r.telegram.ok) || (r.correo && !r.correo.ok);
      (fallo ? toast.error : toast.success)(`Informe de ${r.nombreMes}: ${partes.join(" · ")}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo enviar");
    } finally {
      setOcupado(null);
    }
  };
  const probar = async () => {
    setOcupado("probar");
    try {
      await pedirSistema("/api/system/informe", { method: "PUT", body: JSON.stringify(f) });
      await pedirSistema("/api/system/informe/probar-correo", { method: "POST", body: "{}" });
      toast.success("Mail de prueba enviado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo enviar la prueba");
    } finally {
      setOcupado(null);
    }
  };

  return (
    <Card className="panel">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <CalendarClock className="size-4 text-primary" /> Informe mensual automático
        </CardTitle>
        <Button asChild size="sm" variant="outline" className="h-8">
          <a
            href={`/api/system/informe/vista?mes=${data.mesAnterior}`}
            target="_blank"
            rel="noreferrer"
          >
            <Eye className="size-3.5" /> Ver el del mes pasado
          </a>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <label className="flex items-start gap-2.5">
          <Checkbox
            checked={f.activo}
            onCheckedChange={(v) => set({ activo: v === true })}
            className="mt-0.5"
          />
          <span>
            <b>Mandarlo solo el día 1 de cada mes</b> (desde las 9)
            <span className="block text-xs text-muted-foreground">
              Resumen del mes anterior: tickets, pedidos por QR, tóners, equipos y guardias.
              {f.ultimo ? ` Último enviado: ${f.ultimo}.` : ""}
            </span>
          </span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 rounded-lg border border-border p-3">
            <Checkbox checked={f.telegram} onCheckedChange={(v) => set({ telegram: v === true })} />
            <Send className="size-4 text-muted-foreground" /> Por Telegram (grupo del bot)
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border p-3">
            <Checkbox checked={f.correo} onCheckedChange={(v) => set({ correo: v === true })} />
            <Mail className="size-4 text-muted-foreground" /> Por mail
          </label>
        </div>
        {f.correo && (
          <div className="space-y-3 rounded-xl border border-border p-3">
            <div className="space-y-1.5">
              <Label>Destinatarios</Label>
              <Input
                value={f.destinatarios}
                onChange={(e) => set({ destinatarios: e.target.value })}
                placeholder="direccion@empresa.com, jefe@empresa.com"
              />
            </div>
            <p className="text-xs font-medium text-muted-foreground">Servidor de correo (SMTP)</p>
            <div className="grid gap-2 sm:grid-cols-[1fr_6rem]">
              <Input
                value={f.smtp.host}
                onChange={(e) => setSmtp({ host: e.target.value })}
                placeholder="smtp.empresa.com"
                aria-label="Servidor SMTP"
              />
              <Input
                type="number"
                value={f.smtp.puerto}
                onChange={(e) => setSmtp({ puerto: Number(e.target.value) })}
                aria-label="Puerto"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                value={f.smtp.usuario}
                onChange={(e) => setSmtp({ usuario: e.target.value })}
                placeholder="Usuario"
                autoComplete="off"
                aria-label="Usuario SMTP"
              />
              <Input
                type="password"
                value={f.smtp.clave}
                onChange={(e) => setSmtp({ clave: e.target.value })}
                placeholder={f.smtp.tieneClave ? "•••••• (guardada)" : "Contraseña"}
                autoComplete="new-password"
                aria-label="Contraseña SMTP"
              />
            </div>
            <Input
              value={f.smtp.remitente}
              onChange={(e) => setSmtp({ remitente: e.target.value })}
              placeholder="Remitente: Sistemas <sistemas@empresa.com>"
              aria-label="Remitente"
            />
            <p className="text-[11px] text-muted-foreground">
              Puerto 587 (STARTTLS) o 465 (SSL). La contraseña se guarda cifrada.
            </p>
            <Button size="sm" variant="outline" onClick={() => void probar()} disabled={!!ocupado}>
              {ocupado === "probar" ? <Loader2 className="animate-spin" /> : <Mail />} Enviar mail
              de prueba
            </Button>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
          <Button
            variant="outline"
            onClick={() => void enviar("ambos")}
            disabled={!!ocupado || (!f.telegram && !f.correo)}
          >
            {ocupado === "ambos" ? <Loader2 className="animate-spin" /> : <Send />} Enviar el del
            mes pasado ahora
          </Button>
          <Button onClick={() => void guardar()} disabled={!!ocupado}>
            {ocupado === "guardar" && <Loader2 className="animate-spin" />} Guardar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
