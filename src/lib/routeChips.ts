import { haversine } from "@/lib/navigation";

interface R { geometry: [number, number][]; duration: number; distance: number }

export const fmtRouteTime = (sec: number) => {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
};

/** Time labels for each route option, placed where that road is furthest from the others (Google-style). */
export function routeChipsFor(routes: R[], selected: number) {
  if (routes.length < 2) return undefined;
  const sample = (g: [number, number][]) => g.filter((_, i) => i % Math.max(1, Math.floor(g.length / 60)) === 0);
  const samples = routes.map(r => sample(r.geometry));
  return routes.map((r, i) => {
    let best = samples[i][Math.floor(samples[i].length / 2)] ?? r.geometry[0];
    let bestD = -1;
    for (const p of samples[i].slice(Math.floor(samples[i].length * 0.15), Math.ceil(samples[i].length * 0.85))) {
      let d = Infinity;
      samples.forEach((o, j) => { if (j !== i) for (const q of o) d = Math.min(d, haversine({ lat: p[0], lng: p[1] }, { lat: q[0], lng: q[1] })); });
      if (d > bestD) { bestD = d; best = p; }
    }
    return { index: i, lat: best[0], lng: best[1], label: fmtRouteTime(r.duration), sub: `${(r.distance / 1000).toFixed(r.distance < 10000 ? 1 : 0)} km`, selected: i === selected };
  });
}
