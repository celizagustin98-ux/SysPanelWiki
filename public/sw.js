// Service worker de Nodara: permite instalarla como app y recibir notificaciones push.
// No guarda datos en caché: todo se pide siempre al servidor (la información tiene que estar al día).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  // Sin conexión con el servidor: aviso simple en lugar de la página de error del navegador.
  e.respondWith(
    fetch(e.request).catch(
      () =>
        new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;background:#1b1f25;color:#e5e7eb;display:grid;place-items:center;height:100vh;margin:0;text-align:center"><div><h1 style="font-size:20px">Sin conexión con Nodara</h1><p style="opacity:.7">Revisá la red y volvé a intentar.</p><button onclick="location.reload()" style="margin-top:12px;padding:8px 16px;border-radius:8px;border:0;background:#5fd6e6;color:#0b1d2a;font-weight:600">Reintentar</button></div>',
          { headers: { "content-type": "text/html; charset=utf-8" } },
        ),
    ),
  );
});

// ── Notificaciones push: llegan aunque Nodara esté cerrado ──
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { titulo: "Nodara", cuerpo: e.data ? e.data.text() : "" };
  }
  const mostrar = async () => {
    // Con Nodara abierto y a la vista, el aviso aparece adentro del sistema: acá va sin sonido.
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const aLaVista = ventanas.some((c) => c.visibilityState === "visible" && c.focused);
    if (self.navigator.setAppBadge && d.sinLeer) self.navigator.setAppBadge(d.sinLeer).catch(() => {});
    await self.registration.showNotification(d.titulo || "Nodara", {
      body: d.cuerpo || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: d.tag || undefined,
      silent: aLaVista,
      requireInteraction: d.tipo === "guardia",
      data: { link: d.link || "/dashboard" },
    });
  };
  e.waitUntil(mostrar());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || "/dashboard";
  const destino = new URL(link, self.location.origin).href;
  e.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const abierta = ventanas.find((c) => c.url.startsWith(self.location.origin));
      if (abierta) {
        await abierta.focus();
        if ("navigate" in abierta) await abierta.navigate(destino).catch(() => {});
        return;
      }
      await self.clients.openWindow(destino);
    })(),
  );
});
