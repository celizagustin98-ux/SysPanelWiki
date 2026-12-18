import { api } from "@/lib/api/client";

/**
 * Notificaciones push: llegan al navegador o al celular aunque Nodara esté cerrado.
 * Necesitan HTTPS (o localhost), el service worker y que la persona acepte una vez.
 */
const MARCA = "nodara-push-activo";

export type EstadoPush = "no-soportado" | "sin-https" | "bloqueado" | "inactivo" | "activo";

export function pushActivo() {
  try {
    return typeof window !== "undefined" && localStorage.getItem(MARCA) === "1" && Notification.permission === "granted";
  } catch {
    return false;
  }
}

function soportado() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function estadoPush(): Promise<EstadoPush> {
  if (typeof window === "undefined") return "no-soportado";
  if (!window.isSecureContext) return "sin-https";
  if (!soportado()) return "no-soportado";
  if (Notification.permission === "denied") return "bloqueado";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub && Notification.permission === "granted") {
    localStorage.setItem(MARCA, "1");
    return "activo";
  }
  localStorage.removeItem(MARCA);
  return "inactivo";
}

function claveBytes(base64: string) {
  const relleno = "=".repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function nombreDispositivo() {
  const ua = navigator.userAgent;
  const so = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone" : /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "";
  const nav = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return so ? `${nav} en ${so}` : nav;
}

/** Pide permiso, suscribe este dispositivo y lo registra en el servidor. Devuelve un mensaje de error o null. */
export async function activarPush(): Promise<string | null> {
  const estado = await estadoPush();
  if (estado === "sin-https") return "Las notificaciones necesitan que Nodara se abra con https://. Pedile al administrador que lo active.";
  if (estado === "no-soportado") return "Este navegador no permite notificaciones push. Probá con Chrome o Edge, o instalá Nodara como app.";
  if (estado === "bloqueado") return "Las notificaciones están bloqueadas para este sitio. Habilitalas desde el candado de la barra de direcciones.";
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return "No se dio permiso para mostrar notificaciones.";
  const { data, error } = (await api.rpc("push_clave")) as { data: { clave: string } | null; error: Error | null };
  if (error || !data?.clave) return error?.message ?? "El servidor todavía no tiene las notificaciones push listas.";
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(data.clave) });
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  const r = await api.rpc("push_suscribir", {
    _endpoint: json.endpoint,
    _p256dh: json.keys?.p256dh,
    _auth: json.keys?.auth,
    _dispositivo: nombreDispositivo(),
  });
  if (r.error) return r.error.message;
  localStorage.setItem(MARCA, "1");
  return null;
}

export async function desactivarPush() {
  localStorage.removeItem(MARCA);
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.rpc("push_desuscribir", { _endpoint: sub.endpoint }).catch(() => null);
  await sub.unsubscribe().catch(() => false);
}
