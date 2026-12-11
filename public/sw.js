/* Ride Together service worker — app shell offline + map tile cache.
   Live data (Supabase, routing, search, weather) is never cached. */
const VERSION = "rt-v4";
// Map areas the rider downloaded for offline use — kept across app updates, never trimmed
const OFFLINE_TILES = "rt-offline-tiles";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const TILES = `${VERSION}-tiles`;
const MAX_TILES = 1500;

const PRECACHE = ["/", "/index.html", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/favicon.ico"];

const NEVER_CACHE = [
  "supabase.co", "supabase.in", "router.project-osrm.org", "routing.openstreetmap.de",
  "nominatim.openstreetmap.org", "overpass-api.de", "api.open-meteo.com", "mapmyindia", "mappls", "mapbox.com",
];
const TILE_HOSTS = [
  "tiles.openfreemap.org", "server.arcgisonline.com", "tile.opentopomap.org",
  "fonts.googleapis.com", "fonts.gstatic.com",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION) && k !== OFFLINE_TILES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

let puts = 0;
async function trim(cacheName, max) {
  if (++puts % 50 !== 0) return; // only check now and then
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (NEVER_CACHE.some((h) => url.hostname.includes(h))) return; // live data: network only
  if (url.pathname === "/version.json") return; // update check must always hit the network

  // App pages: network first, fall back to the cached shell when offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put("/index.html", copy));
          return res;
        })
        .catch(() => caches.match("/index.html"))
    );
    return;
  }

  // Hashed build assets: cache first (they never change)
  if (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(ASSETS).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
    return;
  }

  // Map tiles, map styles & fonts: stale-while-revalidate, capped — maps you've seen work in dead zones
  if (TILE_HOSTS.some((h) => url.hostname.includes(h))) {
    event.respondWith(
      caches.open(TILES).then(async (cache) => {
        const hit = (await cache.match(req)) || (await (await caches.open(OFFLINE_TILES)).match(req));
        const network = fetch(req).then((res) => {
          if (res.ok || res.type === "opaque") {
            cache.put(req, res.clone());
            trim(TILES, MAX_TILES);
          }
          return res;
        }).catch(() => hit);
        return hit || network;
      })
    );
  }
});

// Tapping an SOS / chat notification brings the ride back on screen
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow("/");
  })());
});
