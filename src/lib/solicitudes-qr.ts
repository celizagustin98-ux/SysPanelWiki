import QRCode from "qrcode";
import { getMarca } from "@/lib/brand";
import { escHtml, imprimirHtml } from "@/lib/imprimir";

export type LugarQr = { nombre: string; sector: string; planta: string | null; codigo: string };

/** Dirección que codifica el QR de un lugar (usa la dirección configurada para los QR, si hay). */
export function urlSolicitud(codigo: string, base?: string | null) {
  const origen = base || (typeof window === "undefined" ? "" : window.location.origin);
  return `${origen}/s/${encodeURIComponent(codigo)}`;
}

/**
 * Carteles para pegar en cada lugar: «¿Necesitás algo de Sistemas? Escaneá y pedilo».
 * "a4": un cartel grande por hoja · "chico": cuatro por hoja (para escritorios).
 */
export async function imprimirCartelesSolicitud(
  lugares: LugarQr[],
  base: string | null,
  formato: "a4" | "chico" = "a4",
) {
  const marca = getMarca();
  const items = await Promise.all(
    lugares.map(async (l) => ({
      ...l,
      url: urlSolicitud(l.codigo, base),
      svg: await QRCode.toString(urlSolicitud(l.codigo, base), {
        type: "svg",
        margin: 0,
        errorCorrectionLevel: "M",
      }),
    })),
  );
  const cartel = (l: (typeof items)[number]) => `<section class="cartel">
    <p class="marca">${escHtml(marca.nombre)} · ${escHtml(marca.area)}</p>
    <h1>¿Necesitás algo de Sistemas?</h1>
    <p class="sub">Escaneá el código con la cámara del celular y hacé tu pedido.</p>
    <div class="qr">${l.svg}</div>
    <p class="lugar">${escHtml(l.nombre)}</p>
    <p class="sector">${escHtml(l.sector)}${l.planta ? ` · ${escHtml(l.planta)}` : ""}</p>
    <p class="url">${escHtml(l.url)}</p>
  </section>`;
  const css =
    formato === "a4"
      ? `@page{size:A4;margin:14mm}body{margin:0;font-family:system-ui,Segoe UI,sans-serif;color:#111}
         .cartel{height:265mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;page-break-after:always;border:2px solid ${marca.color};border-radius:8mm;padding:10mm;box-sizing:border-box}
         .marca{font-size:11pt;letter-spacing:2px;text-transform:uppercase;color:${marca.color};font-weight:700;margin:0}
         h1{font-size:30pt;margin:8mm 0 3mm}.sub{font-size:14pt;color:#444;margin:0 0 10mm}
         .qr{width:110mm;height:110mm}.qr svg{width:100%;height:100%}
         .lugar{font-size:24pt;font-weight:700;margin:10mm 0 1mm}.sector{font-size:14pt;color:#444;margin:0}
         .url{font:10pt ui-monospace,monospace;color:#777;margin-top:6mm}`
      : `@page{size:A4;margin:8mm}body{margin:0;font-family:system-ui,Segoe UI,sans-serif;color:#111}
         .grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
         .cartel{height:135mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border:1.5px solid ${marca.color};border-radius:5mm;padding:5mm;box-sizing:border-box;break-inside:avoid}
         .marca{font-size:7pt;letter-spacing:1.5px;text-transform:uppercase;color:${marca.color};font-weight:700;margin:0}
         h1{font-size:15pt;margin:3mm 0 1mm}.sub{font-size:8.5pt;color:#444;margin:0 0 4mm}
         .qr{width:58mm;height:58mm}.qr svg{width:100%;height:100%}
         .lugar{font-size:13pt;font-weight:700;margin:4mm 0 0}.sector{font-size:9pt;color:#444;margin:0}
         .url{font:7pt ui-monospace,monospace;color:#777;margin-top:2mm}`;
  const cuerpo =
    formato === "a4"
      ? items.map(cartel).join("")
      : `<div class="grid">${items.map(cartel).join("")}</div>`;
  imprimirHtml(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Carteles de pedidos a Sistemas</title><style>${css}</style></head><body>${cuerpo}</body></html>`,
    "Carteles QR de pedidos",
  );
}
