/**
 * Pure functions for recorded rides: filtering GPS noise, stats, simplification.
 * No React / browser APIs here so it can be unit-tested.
 */
import { haversine } from "./navigation";

/** One recorded fix: [lat, lng, unix ms, speed km/h, altitude m | null] */
export type TrackPoint = [number, number, number, number, number | null];

export interface RideStats {
  distanceKm: number;
  durationS: number;     // wall-clock start → end
  movingTimeS: number;   // time actually moving (> 3 km/h)
  avgSpeed: number;      // km/h over moving time
  maxSpeed: number;      // km/h, spike-filtered
  elevationGain: number; // m
  stops: number;         // stops longer than 60 s
}

const MAX_ACCURACY_M = 50;
const MIN_STEP_M = 4;

/**
 * Decide whether a new fix should be added to the track.
 * Rejects poor-accuracy fixes, jitter while standing still and impossible jumps.
 */
export function acceptPoint(prev: TrackPoint | undefined, next: TrackPoint, accuracy: number | null): boolean {
  if (accuracy != null && accuracy > MAX_ACCURACY_M) return false;
  if (!prev) return true;
  const d = haversine({ lat: prev[0], lng: prev[1] }, { lat: next[0], lng: next[1] });
  const dt = (next[2] - prev[2]) / 1000;
  if (dt <= 0) return false;
  if (d / dt > 85) return false; // > 300 km/h → GPS jump
  if (d < MIN_STEP_M && dt < 30) return false; // standing still
  return true;
}

export function computeStats(track: TrackPoint[]): RideStats {
  const empty: RideStats = { distanceKm: 0, durationS: 0, movingTimeS: 0, avgSpeed: 0, maxSpeed: 0, elevationGain: 0, stops: 0 };
  if (track.length < 2) return empty;

  let dist = 0;
  let moving = 0;
  let stops = 0;
  let stillSince: number | null = null;
  const segSpeeds: number[] = [];

  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    const d = haversine({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] });
    const dt = (b[2] - a[2]) / 1000;
    if (dt <= 0) continue;
    dist += d;
    const v = (d / dt) * 3.6;
    segSpeeds.push(v);
    if (v > 3 && dt < 120) {
      moving += dt;
      if (stillSince != null && b[2] - stillSince > 60000) stops++;
      stillSince = null;
    } else if (stillSince == null) {
      stillSince = a[2];
    }
  }

  // Max speed: max of a 3-sample median so a single bad fix can't claim 180 km/h
  let maxSpeed = 0;
  const reported = track.map(p => p[3]);
  for (let i = 1; i < track.length - 1; i++) {
    const m = median3(reported[i - 1], reported[i], reported[i + 1]);
    const s = median3(segSpeeds[i - 1] ?? 0, segSpeeds[i] ?? 0, segSpeeds[i + 1] ?? segSpeeds[i] ?? 0);
    // prefer the device-reported speed; fall back to speed from positions
    maxSpeed = Math.max(maxSpeed, m > 0 ? m : s);
  }
  if (track.length === 2) maxSpeed = Math.max(track[0][3], track[1][3], segSpeeds[0] ?? 0);

  // Elevation gain with a 3 m dead-band (GPS altitude is noisy)
  let gain = 0;
  let ref: number | null = null;
  for (const p of track) {
    const alt = p[4];
    if (alt == null) continue;
    if (ref == null) { ref = alt; continue; }
    if (alt - ref >= 3) { gain += alt - ref; ref = alt; }
    else if (ref - alt >= 3) { ref = alt; }
  }

  const durationS = (track[track.length - 1][2] - track[0][2]) / 1000;
  return {
    distanceKm: round(dist / 1000, 2),
    durationS: Math.round(durationS),
    movingTimeS: Math.round(moving),
    avgSpeed: moving > 0 ? round((dist / moving) * 3.6, 1) : 0,
    maxSpeed: round(maxSpeed, 1),
    elevationGain: Math.round(gain),
    stops,
  };
}

const median3 = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Douglas–Peucker simplification keeping time/speed of kept points. */
export function simplifyTrack(track: TrackPoint[], toleranceM = 6, maxPoints = 1500): TrackPoint[] {
  if (track.length <= 2) return track;
  let tol = toleranceM;
  let out = dp(track, tol);
  while (out.length > maxPoints) {
    tol *= 1.6;
    out = dp(track, tol);
  }
  return out;
}

function dp(pts: TrackPoint[], tol: number): TrackPoint[] {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  const lat0 = pts[0][0];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0, idx = -1;
    const ax = pts[s][1] * kx, ay = pts[s][0] * ky, bx = pts[e][1] * kx, by = pts[e][0] * ky;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (let i = s + 1; i < e; i++) {
      const px = pts[i][1] * kx, py = pts[i][0] * ky;
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

export function formatDuration(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h > 0 ? `${h}h ${m.toString().padStart(2, "0")}m` : `${m}m ${sec.toString().padStart(2, "0")}s`;
}

/** Lap-timer style 1:23.4 */
export function formatLap(s: number): string {
  const m = Math.floor(s / 60), sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
}
