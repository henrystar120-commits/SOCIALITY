/* SOCIALITY PWA · Unified Beta
 * Only public static assets are cached. Authenticated API responses, private
 * media, messages, posts and HTML documents are never stored by this worker.
 */
const CACHE_NAME = "sociality-unified-beta-v83-static-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/sociality-pwa-192.png",
  "/sociality-pwa-512.png",
  "/sociality-pwa-maskable-512.png",
  "/backgrounds/sociality-fond-1.jpg",
  "/backgrounds/sociality-fond-2.jpg",
  "/backgrounds/sociality-fond-3.jpg",
  "/backgrounds/sociality-fond-4.jpg",
  "/backgrounds/sociality-fond-5.jpg",
  "/backgrounds/sociality-fond-6.jpg",
  "/backgrounds/sociality-fond-7.jpg",
  "/backgrounds/sociality-fond-8.jpg",
  "/backgrounds/sociality-fond-9.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(PRECACHE);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => (key.startsWith("sociality-beta1-") || key.startsWith("sociality-unified-beta-")) && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache account APIs or private/dynamic social content.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/connexion") || url.pathname.startsWith("/inscription")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const offline = await caches.match(OFFLINE_URL);
      return offline || new Response("SOCIALITY est temporairement hors ligne.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }));
    return;
  }

  const isStaticAsset = url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/sociality-pwa-") || url.pathname.startsWith("/backgrounds/") || url.pathname === "/manifest.webmanifest" || url.pathname === OFFLINE_URL;
  if (!isStaticAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === "basic") await cache.put(request, response.clone());
    return response;
  })());
});
