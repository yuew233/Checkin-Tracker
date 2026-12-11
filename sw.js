// sw.js — offline support for the clock-in PWA.
//
// Force-update release v1.8.1: a broken v1.7.6 shell got stuck in some
// home-screen PWA caches. This worker skips waiting immediately, deletes
// every older cache on activate, claims clients, and reloads open windows
// once so the stale shell is kicked out as soon as the update is seen.
//
// Navigations and app JS/CSS are network-first (cache = offline fallback),
// so a new release never mixes with stale files. Bump CACHE_NAME and the
// ?v= asset queries in index.html/ui.js on every release.

const CACHE_NAME = "clock-in-v24";
const V = "1.8.1";

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/icons/icon.svg",
  `./src/styles/base.css?v=${V}`,
  `./src/styles/app.css?v=${V}`,
  `./src/styles/components.css?v=${V}`,
  `./src/js/domain.js?v=${V}`,
  `./src/js/state.js?v=${V}`,
  `./src/js/i18n.js?v=${V}`,
  `./src/js/ui.js?v=${V}`,
];

self.addEventListener("install", (event) => {
  // Take over immediately; do not wait for old clients to close.
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
      await self.clients.claim();
      // Reload open windows once so a stuck old shell is replaced now,
      // not on some later launch. Only fires on this worker's activation.
      const windows = await self.clients.matchAll({ type: "window" });
      await Promise.all(windows.map((client) => client.navigate(client.url).catch(() => null)));
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const key = request.mode === "navigate" ? "./index.html" : request;
  try {
    const fresh = await fetch(request.url, { cache: "no-cache" });
    if (fresh && fresh.ok) {
      cache.put(key, fresh.clone());
      return fresh;
    }
    throw new Error(`HTTP ${fresh && fresh.status}`);
  } catch (err) {
    const cached = await cache.match(key, { ignoreSearch: true });
    if (cached) return cached;
    return new Response("Offline", { status: 503, statusText: "Offline" });
  }
}
