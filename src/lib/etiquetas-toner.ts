import QRCode from "qrcode";
import { escHtml, imprimirHtml } from "@/lib/imprimir";

/**
 * Etiquetas para pegar en cada tóner: el QR lleva solo el código (ej. "HP58 012"), así se escanea
 * al registrar el cambio en la impresora. A4 en grilla o rollo de etiquetas de 50 mm.
 */
export async function imprimirEtiquetasToner(
  etiquetas: { codigo: string; modelo: string }[],
  formato: "a4" | "rollo" = "a4",
) {
  const items = await Promise.all(
    etiquetas.map(async (e) => ({
      ...e,
      svg: await QRCode.toString(e.codigo, { type: "svg", margin: 0, errorCorrectionLevel: "M" }),
    })),
  );
  const celda = (e: (typeof items)[number]) =>
    `<div class="et"><div class="qr">${e.svg}</div><div class="tx"><b>${escHtml(e.codigo)}</b><span>${escHtml(e.modelo)}</span></div></div>`;
  const css =
    formato === "a4"
      ? `@page{size:A4;margin:8mm}body{margin:0;font-family:system-ui,sans-serif}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:3mm}
         .et{border:1px dashed #bbb;border-radius:2mm;padding:2mm;display:flex;gap:2mm;align-items:center;height:22mm;break-inside:avoid}
         .qr{width:17mm;height:17mm;flex:none}.qr svg{width:100%;height:100%}.tx{display:flex;flex-direction:column;min-width:0}
         .tx b{font:700 12pt ui-monospace,monospace}.tx span{font-size:7pt;color:#444;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}`
      : `@page{size:50mm 25mm;margin:0}body{margin:0;font-family:system-ui,sans-serif}.grid{display:block}
         .et{width:50mm;height:25mm;box-sizing:border-box;padding:2mm;display:flex;gap:2mm;align-items:center;page-break-after:always}
         .qr{width:20mm;height:20mm;flex:none}.qr svg{width:100%;height:100%}.tx{display:flex;flex-direction:column;min-width:0}
         .tx b{font:700 13pt ui-monospace,monospace}.tx span{font-size:7pt;color:#444}`;
  imprimirHtml(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiquetas de tóner</title><style>${css}</style></head><body><div class="grid">${items.map(celda).join("")}</div></body></html>`,
    "Etiquetas de tóner",
  );
}
