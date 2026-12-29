// Service Worker con actualización automática (ya no necesitas cambiar el número de versión)
const CACHE_NAME = "templo-jireh-auto-v14";
const NETWORK_TIMEOUT_MS = 1800;

const ASSETS_TO_CACHE = [
  "./",
  "./index.html",
  "./canciones.json",
  "./icono.png",
  "./manifest.json"
];

// Al instalar: precarga los archivos frescos (evitando caché HTTP antigua) y toma control al tiro
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        ASSETS_TO_CACHE.map((url) =>
          fetch(new Request(url, { cache: "reload" }))
            .then((res) => (res && res.ok ? cache.put(url, res.clone()) : null))
            .catch(() => null)
        )
      )
    )
  );
});

// Al activar: borra cachés viejas (como templo-jireh-v13) y reclama clientes abiertos
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : null)))
      )
      .then(() => self.clients.claim())
  );
});

// Red primero con timeout corto (1.8 s) para no colgarse en Wi-Fi sin internet (ej. mesa digital)
function networkFirstWithTimeout(request, fallbackUrl) {
  return new Promise((resolve) => {
    let settled = false;

    const serveCache = () =>
      caches.match(request, { ignoreSearch: true })
        .then((hit) => hit || (fallbackUrl ? caches.match(fallbackUrl) : null))
        .then((hit) => hit || new Response("", { status: 504, statusText: "Offline" }));

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        serveCache().then(resolve);
      }
    }, NETWORK_TIMEOUT_MS);

    fetch(request, { cache: "no-cache" })
      .then((response) => {
        clearTimeout(timer);
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        if (!settled) {
          settled = true;
          resolve(response && response.ok ? response : serveCache());
        }
      })
      .catch(() => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          serveCache().then(resolve);
        }
      });
  });
}

// Caché primero + actualización en segundo plano para imágenes/manifest
function staleWhileRevalidate(request) {
  return caches.match(request).then((cached) => {
    const netFetch = fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => cached);

    return cached || netFetch;
  });
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = event.request.mode === "navigate";
  const isHtmlOrData =
    isNavigation ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith("/canciones.json");

  if (isHtmlOrData) {
    event.respondWith(
      networkFirstWithTimeout(event.request, isNavigation ? "./index.html" : null)
    );
    return;
  }

  event.respondWith(staleWhileRevalidate(event.request));
});
