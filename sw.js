// Service worker mínimo: permite instalar la app. Siempre intenta la red primero
// para que los cambios publicados lleguen enseguida.
const CACHE = "facturas-v2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    // "no-cache": pregunta siempre al servidor si hay versión nueva (si no la hay, no se descarga de nuevo)
    fetch(req, { cache: "no-cache" })
      .then((r) => { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); return r; })
      .catch(() => caches.match(req)),
  );
});
