// Service worker de NoteFast: guarda los archivos de la app para abrirla al instante y sin conexión.
// Las notas NO pasan por aquí: las guarda la caché propia de Firestore.
//
// Estrategia: responde con lo guardado y, en paralelo, busca la versión nueva para la próxima vez.
// Al cambiar archivos de la app, sube VERSION para que el celular descarte la caché vieja.

const VERSION = "notefast-v1";

const ARCHIVOS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "datos.js",
  "notas.js",
  "firebase-config.js",
  "manifest.webmanifest",
  "favicon.svg",
  "iconos/icono-192.png",
  "iconos/icono-512.png",
  "iconos/icono-maskable-512.png",
  "iconos/icono-180.png"
];

// Fuera del propio sitio, solo se guardan los módulos de Firebase y las fuentes.
const EXTERNOS = ["https://www.gstatic.com/firebasejs/", "https://fonts.googleapis.com/", "https://fonts.gstatic.com/"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

// Solo se descartan cachés de versiones anteriores de la app (copias de sus archivos, no notas).
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves.filter(k => k.startsWith("notefast-") && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const propio = url.origin === self.location.origin;
  if (!propio && !EXTERNOS.some(p => req.url.startsWith(p))) return; // Firestore y login: siempre a la red
  if (propio && url.pathname.includes("/__/")) return;

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    // Navegación (con o sin ?nueva=1): siempre la misma página
    const clave = req.mode === "navigate" ? new Request(new URL("./", self.location).href) : req;
    const guardada = await cache.match(clave);
    const red = fetch(req).then(r => {
      if (r && (r.ok || r.type === "opaque")) cache.put(clave, r.clone());
      return r;
    }).catch(() => null);
    if (guardada) { e.waitUntil(red); return guardada; }
    return (await red) ?? new Response("Sin conexión", { status: 503, statusText: "Sin conexión" });
  })());
});
