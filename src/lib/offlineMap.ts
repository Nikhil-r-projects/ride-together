/**
 * Download map tiles for an area so the map keeps working with no internet.
 * Tiles go into a dedicated cache that the service worker serves when offline.
 */
export const OFFLINE_CACHE = "rt-offline-tiles";
const MAX_TILES = 4000;

export interface Bounds { west: number; south: number; east: number; north: number }

function lon2x(lon: number, z: number) { return Math.floor(((lon + 180) / 360) * 2 ** z); }
function lat2y(lat: number, z: number) {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

/** Every tile URL needed for the area at zoom levels minZ..maxZ (capped). */
export function tileUrls(templates: string[], b: Bounds, minZ = 10, maxZ = 15): string[] {
  const out: string[] = [];
  for (let z = minZ; z <= maxZ; z++) {
    const x0 = lon2x(b.west, z), x1 = lon2x(b.east, z);
    const y0 = lat2y(b.north, z), y1 = lat2y(b.south, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      for (const t of templates) {
        out.push(t.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)));
        if (out.length >= MAX_TILES) return out;
      }
    }
  }
  return out;
}

/** Grow a bounding box by `km` on every side. */
export function padBounds(b: Bounds, km: number): Bounds {
  const dLat = km / 111;
  const dLng = km / (111 * Math.cos(((b.north + b.south) / 2) * (Math.PI / 180)));
  return { west: b.west - dLng, east: b.east + dLng, south: b.south - dLat, north: b.north + dLat };
}

export async function downloadTiles(urls: string[], onProgress: (done: number, total: number) => void): Promise<number> {
  if (!("caches" in window)) throw new Error("This browser can't store maps offline");
  const cache = await caches.open(OFFLINE_CACHE);
  let done = 0, saved = 0, i = 0;
  const worker = async () => {
    while (i < urls.length) {
      const url = urls[i++];
      try {
        if (!(await cache.match(url))) {
          const res = await fetch(url, { mode: "cors" });
          if (res.ok) { await cache.put(url, res); saved++; }
        } else saved++;
      } catch { /* skip this tile */ }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return saved;
}

export async function clearOfflineMaps() {
  try { await caches.delete(OFFLINE_CACHE); } catch { /* ignore */ }
}
