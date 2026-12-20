/* Network-only for the private pilot. Never store authenticated pages, map data, API responses or access tokens. */
self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate" ||
      new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Se Renta sin conexión</title><body style="font:18px system-ui;background:#f8f6ee;color:#15392f;padding:24px"><h1>No hay conexión</h1><p>Para proteger tu privacidad y evitar mostrar avisos desactualizados, necesitas internet para ver el mapa y contribuir.</p><a href="/">Intentar de nuevo</a></body></html>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )));
});
