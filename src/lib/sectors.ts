/**
 * F1-style sector timing for a group ride.
 * The reference line (planned route or the recorder's own track) is cut into
 * three equal-distance sectors. Each rider's GPS trace is projected onto it,
 * and sector times come from when they cross each boundary.
 */
import { haversine } from "./navigation";
import { computeStats, type RideStats, type TrackPoint } from "./rideTrack";

export type SectorColor = "purple" | "green" | "yellow" | "none";

export interface RiderInput {
  id: string;
  name: string;
  track: TrackPoint[];
}

export interface RiderResult {
  id: string;
  name: string;
  stats: RideStats;
  sectors: (number | null)[]; // seconds
  colors: SectorColor[];
  total: number | null;       // seconds start→finish line, null if not completed
  position: number | null;    // 1 = fastest overall
}

export const SECTOR_COUNT = 3;
const MAX_OFF_LINE_M = 150;
const EDGE_M = 20;

interface Line { pts: [number, number][]; cum: number[]; total: number }

function buildLine(pts: [number, number][]): Line {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + haversine({ lat: pts[i - 1][0], lng: pts[i - 1][1] }, { lat: pts[i][0], lng: pts[i][1] }));
  }
  return { pts, cum, total: cum[cum.length - 1] };
}

/** Project onto segments [from, to) only — keeps out-and-back rides from jumping to the return leg */
function projectWindow(line: Line, lat: number, lng: number, from: number, to: number, minAlong = -Infinity) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110540;
  let best = { along: -1, off: Infinity, seg: from };
  for (let i = Math.max(0, from); i < Math.min(line.pts.length - 1, to); i++) {
    if (line.cum[i + 1] < minAlong) continue; // never snap behind the rider
    const a = line.pts[i], b = line.pts[i + 1];
    const ax = (a[1] - lng) * kx, ay = (a[0] - lat) * ky, bx = (b[1] - lng) * kx, by = (b[0] - lat) * ky;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    // only the part of the line ahead of minAlong counts
    const segLen = line.cum[i + 1] - line.cum[i];
    if (segLen > 0 && line.cum[i] + t * segLen < minAlong) t = Math.min(1, (minAlong - line.cum[i]) / segLen);
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.off) best = { along: line.cum[i] + t * (line.cum[i + 1] - line.cum[i]), off, seg: i };
  }
  return best;
}

/** Times (ms) at which a track crosses each boundary distance, or null */
function crossingTimes(line: Line, track: TrackPoint[], boundaries: number[]): (number | null)[] {
  const times: (number | null)[] = boundaries.map(() => null);
  let seg = 0;
  let prevAlong: number | null = null;
  let prevT = 0;
  let next = 0;

  for (const p of track) {
    // search a little behind and well ahead of where we were
    // segments ending more than 5 m behind us are ignored, so U-turns and
    // out-and-back rides never snap onto the outbound leg
    const minAlong = prevAlong != null ? prevAlong - 5 : -Infinity;
    let proj = projectWindow(line, p[0], p[1], seg - 3, seg + 400, minAlong);
    // lost the line (GPS gap / detour)? re-acquire anywhere further ahead
    if (proj.off > MAX_OFF_LINE_M) proj = projectWindow(line, p[0], p[1], seg, line.pts.length, minAlong);
    if (proj.off > MAX_OFF_LINE_M) { prevAlong = null; continue; }
    if (prevAlong != null && proj.along < prevAlong - 50) continue; // going backwards = noise / U-turn
    seg = proj.seg;

    while (next < boundaries.length && proj.along >= boundaries[next]) {
      if (prevAlong != null && proj.along > prevAlong) {
        const f = (boundaries[next] - prevAlong) / (proj.along - prevAlong);
        times[next] = prevT + Math.max(0, Math.min(1, f)) * (p[2] - prevT);
      } else {
        times[next] = p[2];
      }
      next++;
    }
    prevAlong = proj.along;
    prevT = p[2];
    if (next >= boundaries.length) break;
  }
  return times;
}

export function computeSectors(reference: [number, number][], riders: RiderInput[]): RiderResult[] {
  const results: RiderResult[] = riders.map(r => ({
    id: r.id, name: r.name, stats: computeStats(r.track),
    sectors: Array(SECTOR_COUNT).fill(null), colors: Array(SECTOR_COUNT).fill("none"), total: null, position: null,
  }));
  if (reference.length < 2) return results;
  const line = buildLine(reference);
  if (line.total < 300) return results; // too short to be meaningful

  const len = line.total - 2 * EDGE_M;
  const boundaries = Array.from({ length: SECTOR_COUNT + 1 }, (_, i) => EDGE_M + (len * i) / SECTOR_COUNT);

  riders.forEach((r, idx) => {
    const t = crossingTimes(line, r.track, boundaries);
    const res = results[idx];
    for (let s = 0; s < SECTOR_COUNT; s++) {
      const a = t[s], b = t[s + 1];
      res.sectors[s] = a != null && b != null && b > a ? (b - a) / 1000 : null;
    }
    res.total = res.sectors.every(x => x != null) ? res.sectors.reduce((x, y) => x! + y!, 0)! : null;
  });

  // purple = fastest of the group in that sector
  for (let s = 0; s < SECTOR_COUNT; s++) {
    const times = results.map(r => r.sectors[s]).filter((x): x is number => x != null);
    if (times.length === 0) continue;
    const best = Math.min(...times);
    const median = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
    results.forEach(r => {
      const v = r.sectors[s];
      if (v == null) return;
      r.colors[s] = v === best ? "purple" : v <= median ? "green" : "yellow";
    });
  }

  // finishing order
  const finished = results.filter(r => r.total != null).sort((a, b) => a.total! - b.total!);
  finished.forEach((r, i) => { r.position = i + 1; });
  return results;
}

export const SECTOR_HEX: Record<SectorColor, string> = {
  purple: "#a855f7",
  green: "#22c55e",
  yellow: "#eab308",
  none: "#52525b",
};
