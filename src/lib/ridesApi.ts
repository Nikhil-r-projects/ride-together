import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { computeStats, simplifyTrack, formatLap, type RideStats, type TrackPoint } from "./rideTrack";
import { computeSectors, SECTOR_COUNT, type RiderInput, type RiderResult } from "./sectors";
import type { FinishedRecording } from "@/hooks/useRideRecorder";

export interface Award {
  id: string;
  emoji: string;
  title: string;
  riderId: string;
  riderName: string;
  value: string;
  blurb: string;
}

export interface RideSummaryData {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number;
  groupId: string | null;
  myId: string;
  stats: RideStats;
  track: TrackPoint[];                       // mine, simplified
  others: Record<string, [number, number][]>; // other riders' simplified lines for drawing
  results: RiderResult[];                    // everyone, including me
  events: { waits: Record<string, number>; sos: Record<string, number> };
  awards: Award[];
  saved?: "cloud" | "local";
}

export interface RideListItem {
  id: string;
  name: string;
  startedAt: number;
  distanceKm: number;
  movingTimeS: number;
  avgSpeed: number;
  maxSpeed: number;
  elevationGain: number;
  ridersCount: number;
  source: "cloud" | "local";
}

const LOCAL_KEY = "ride-together:rides:v1";
const MAX_LOCAL = 15;

// --------------------------------------------------------------- group data

/** Every member's GPS trace for the ride window (paginated past the 1000-row limit). */
export async function fetchGroupTracks(groupId: string, from: number, to: number, excludeRiderId?: string): Promise<RiderInput[]> {
  const { data: members, error } = await supabase
    .from("group_memberships")
    .select("id, rider_id, riders!group_memberships_rider_id_fkey(display_name, username)")
    .eq("group_id", groupId);
  if (error || !members) return [];

  const fromIso = new Date(from - 60_000).toISOString();
  const toIso = new Date(to + 60_000).toISOString();
  const out: RiderInput[] = [];

  for (const m of members) {
    if (m.rider_id === excludeRiderId) continue;
    const pts: TrackPoint[] = [];
    for (let page = 0; page < 20; page++) {
      const { data, error: gpsErr } = await supabase
        .from("gps_data")
        .select("lat, lng, speed, altitude, recorded_at")
        .eq("group_membership_id", m.id)
        .gte("recorded_at", fromIso)
        .lte("recorded_at", toIso)
        .order("recorded_at", { ascending: true })
        .range(page * 1000, page * 1000 + 999);
      if (gpsErr || !data) break;
      for (const g of data) {
        pts.push([g.lat, g.lng, new Date(g.recorded_at).getTime(), g.speed ?? 0, g.altitude ?? null]);
      }
      if (data.length < 1000) break;
    }
    if (pts.length < 2) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = (m as any).riders as { display_name: string | null; username: string } | null;
    out.push({ id: m.rider_id, name: r?.display_name || r?.username || "Rider", track: pts });
  }
  return out;
}

export async function fetchGroupEvents(groupId: string, from: number, to: number) {
  const waits: Record<string, number> = {};
  const sos: Record<string, number> = {};
  const { data } = await supabase
    .from("messages")
    .select("rider_id, type")
    .eq("group_id", groupId)
    .in("type", ["wait_for_me", "sos"])
    .gte("created_at", new Date(from).toISOString())
    .lte("created_at", new Date(to).toISOString());
  for (const m of data || []) {
    if (!m.rider_id) continue;
    const bucket = m.type === "sos" ? sos : waits;
    bucket[m.rider_id] = (bucket[m.rider_id] || 0) + 1;
  }
  return { waits, sos };
}

// ------------------------------------------------------------------ summary

function speedSpread(track: TrackPoint[]): number {
  const v = track.map(p => p[3]).filter(s => s > 5);
  if (v.length < 5) return Infinity;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) / mean;
}

function pick<T>(items: T[], score: (t: T) => number, best: "max" | "min"): T | null {
  let out: T | null = null;
  let s = best === "max" ? -Infinity : Infinity;
  for (const it of items) {
    const v = score(it);
    if (!Number.isFinite(v)) continue;
    if (best === "max" ? v > s : v < s) { s = v; out = it; }
  }
  return out;
}

function buildAwards(results: RiderResult[], tracks: Record<string, TrackPoint[]>, events: RideSummaryData["events"], myId: string): Award[] {
  const awards: Award[] = [];
  const group = results.length > 1;
  const add = (a: Omit<Award, "riderName">) => {
    const r = results.find(x => x.id === a.riderId);
    if (r) awards.push({ ...a, riderName: a.riderId === myId ? "You" : r.name });
  };

  const rabbit = pick(results, r => r.stats.maxSpeed, "max");
  if (rabbit && rabbit.stats.maxSpeed > 0) add({
    id: "rabbit", emoji: "🐇", title: group ? "The Rabbit" : "Top Speed", riderId: rabbit.id,
    value: `${Math.round(rabbit.stats.maxSpeed)} km/h`,
    blurb: group ? "Fastest top speed of the day. Everyone else saw tail-lights." : "Your fastest moment on this ride.",
  });

  const pole = results.find(r => r.position === 1);
  if (pole && group) add({
    id: "pole", emoji: "🏁", title: "Race Winner", riderId: pole.id,
    value: formatLap(pole.total!), blurb: "Quickest across all three sectors. P1, champagne optional.",
  });

  const purple = pick(results, r => r.colors.filter(c => c === "purple").length, "max");
  if (purple && purple.colors.includes("purple")) {
    const n = purple.colors.filter(c => c === "purple").length;
    add({
      id: "purple", emoji: "💜", title: "Purple Patch", riderId: purple.id,
      value: `${n}/${SECTOR_COUNT} sectors`, blurb: n === SECTOR_COUNT ? "Purple everywhere. Absolute masterclass." : "Fastest of the group where it mattered.",
    });
  }

  if (group) {
    const tortoise = pick(results.filter(r => r.stats.movingTimeS > 120), r => r.stats.avgSpeed, "min");
    if (tortoise && tortoise.id !== rabbit?.id) add({
      id: "tortoise", emoji: "🐢", title: "The Tortoise", riderId: tortoise.id,
      value: `${Math.round(tortoise.stats.avgSpeed)} km/h avg`, blurb: "Slow and steady. Enjoyed the view the most, apparently.",
    });
  }

  // spread awards around: smooth operator goes to someone without an award yet if possible
  const awarded = new Set(awards.map(a => a.riderId));
  const smoothPool = group && results.some(r => !awarded.has(r.id)) ? results.filter(r => !awarded.has(r.id)) : results;
  const smooth = pick(smoothPool, r => speedSpread(tracks[r.id] || []), "min");
  if (smooth && Number.isFinite(speedSpread(tracks[smooth.id] || []))) add({
    id: "smooth", emoji: "🧈", title: "Smooth Operator", riderId: smooth.id,
    value: "Steadiest pace", blurb: "Butter-smooth throttle. No drama, all flow.",
  });

  const goat = pick(results, r => r.stats.elevationGain, "max");
  if (goat && goat.stats.elevationGain >= 30) add({
    id: "goat", emoji: "🐐", title: "Mountain Goat", riderId: goat.id,
    value: `${goat.stats.elevationGain} m climbed`, blurb: "Went up more than anyone. Gravity filed a complaint.",
  });

  const waitKing = pick(Object.keys(events.waits), id => events.waits[id], "max");
  if (waitKing) add({
    id: "wait", emoji: "✋", title: "Wait-for-me King", riderId: waitKing,
    value: `${events.waits[waitKing]} wait call${events.waits[waitKing] > 1 ? "s" : ""}`, blurb: "Kept the group together. Or kept the group waiting. You decide.",
  });

  const breaks = pick(results, r => r.stats.stops, "max");
  if (breaks && breaks.stats.stops >= 2) add({
    id: "chai", emoji: "☕", title: "Chai Break Champion", riderId: breaks.id,
    value: `${breaks.stats.stops} stops`, blurb: "Never met a tea stall they didn't like.",
  });

  const byDist = [...results].sort((a, b) => b.stats.distanceKm - a.stats.distanceKm);
  const hauler = byDist[0];
  // in a group, only award it for a real margin (GPS jitter alone shouldn't win it)
  const haulerEarned = hauler && hauler.stats.distanceKm > 0 &&
    (!group || hauler.stats.distanceKm - (byDist[1]?.stats.distanceKm ?? 0) >= Math.max(0.5, hauler.stats.distanceKm * 0.05));
  if (haulerEarned) add({
    id: "distance", emoji: "📏", title: group ? "Long Hauler" : "Distance", riderId: hauler.id,
    value: `${hauler.stats.distanceKm.toFixed(1)} km`, blurb: group ? "Most kilometres on the clock today." : "Every kilometre counted.",
  });

  return awards;
}

export interface BuildOptions {
  myId: string;
  myName: string;
  others?: RiderInput[];
  events?: RideSummaryData["events"];
}

export function buildSummary(rec: FinishedRecording, opts: BuildOptions): RideSummaryData {
  const mine = rec.track;
  const simplified = simplifyTrack(mine);
  const reference = simplified.map(p => [p[0], p[1]] as [number, number]);
  const riders: RiderInput[] = [{ id: opts.myId, name: opts.myName, track: mine }, ...(opts.others || [])];
  const results = computeSectors(reference, riders);
  const events = opts.events || { waits: {}, sos: {} };
  const tracks: Record<string, TrackPoint[]> = Object.fromEntries(riders.map(r => [r.id, r.track]));
  const others: Record<string, [number, number][]> = {};
  for (const r of opts.others || []) {
    others[r.id] = simplifyTrack(r.track, 15, 400).map(p => [p[0], p[1]]);
  }

  return {
    id: newId(),
    name: rec.meta.name || defaultRideName(rec.startedAt),
    startedAt: rec.startedAt,
    endedAt: rec.endedAt,
    groupId: rec.meta.groupId,
    myId: opts.myId,
    stats: computeStats(mine),
    track: simplified,
    others,
    results,
    events,
    awards: buildAwards(results, tracks, events, opts.myId),
  };
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "r-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function defaultRideName(ts: number): string {
  const h = new Date(ts).getHours();
  const part = h < 5 ? "Night" : h < 12 ? "Morning" : h < 17 ? "Afternoon" : h < 21 ? "Evening" : "Night";
  return `${part} Ride`;
}

// --------------------------------------------------------------- persistence

function loadLocal(): RideSummaryData[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as RideSummaryData[]) : [];
  } catch {
    return [];
  }
}

function saveLocal(list: RideSummaryData[]) {
  let l = list.slice(0, MAX_LOCAL);
  while (l.length > 0) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(l)); return; }
    catch { l = l.slice(0, -1); } // storage full → drop oldest
  }
}

/** Saves on the phone always, and to the cloud when signed in. */
export async function saveRide(summary: RideSummaryData, riderId: string | null): Promise<RideSummaryData> {
  let saved: RideSummaryData = { ...summary, saved: "local" };
  if (riderId) {
    const { data, error } = await supabase
      .from("rides")
      .insert({
        rider_id: riderId,
        group_id: summary.groupId,
        name: summary.name.slice(0, 80),
        started_at: new Date(summary.startedAt).toISOString(),
        ended_at: new Date(summary.endedAt).toISOString(),
        distance_km: summary.stats.distanceKm,
        moving_time_s: summary.stats.movingTimeS,
        avg_speed: summary.stats.avgSpeed,
        max_speed: summary.stats.maxSpeed,
        elevation_gain: summary.stats.elevationGain,
        riders_count: summary.results.length,
        track: summary.track as unknown as Json,
        summary: {
          myId: summary.myId, results: summary.results, events: summary.events,
          awards: summary.awards, others: summary.others, stats: summary.stats,
        } as unknown as Json,
      })
      .select("id")
      .single();
    if (!error && data) saved = { ...saved, id: data.id, saved: "cloud" };
  }
  saveLocal([saved, ...loadLocal().filter(r => r.id !== saved.id)]);
  return saved;
}

export async function listRides(): Promise<RideListItem[]> {
  const local = loadLocal();
  const items = new Map<string, RideListItem>();
  for (const r of local) {
    items.set(r.id, {
      id: r.id, name: r.name, startedAt: r.startedAt, distanceKm: r.stats.distanceKm, movingTimeS: r.stats.movingTimeS,
      avgSpeed: r.stats.avgSpeed, maxSpeed: r.stats.maxSpeed, elevationGain: r.stats.elevationGain,
      ridersCount: r.results.length, source: r.saved === "cloud" ? "cloud" : "local",
    });
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    const { data } = await supabase
      .from("rides")
      .select("id, name, started_at, distance_km, moving_time_s, avg_speed, max_speed, elevation_gain, riders_count")
      .order("started_at", { ascending: false })
      .limit(50);
    for (const r of data || []) {
      items.set(r.id, {
        id: r.id, name: r.name, startedAt: new Date(r.started_at).getTime(), distanceKm: r.distance_km,
        movingTimeS: r.moving_time_s, avgSpeed: r.avg_speed, maxSpeed: r.max_speed, elevationGain: r.elevation_gain,
        ridersCount: r.riders_count, source: "cloud",
      });
    }
  }
  return [...items.values()].sort((a, b) => b.startedAt - a.startedAt);
}

export async function getRide(id: string): Promise<RideSummaryData | null> {
  const local = loadLocal().find(r => r.id === id);
  if (local) return local;
  const { data } = await supabase.from("rides").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = (data.summary || {}) as any;
  return {
    id: data.id, name: data.name, startedAt: new Date(data.started_at).getTime(), endedAt: new Date(data.ended_at).getTime(),
    groupId: data.group_id, myId: s.myId || data.rider_id,
    stats: s.stats || { distanceKm: data.distance_km, durationS: 0, movingTimeS: data.moving_time_s, avgSpeed: data.avg_speed, maxSpeed: data.max_speed, elevationGain: data.elevation_gain, stops: 0 },
    track: (data.track as unknown as TrackPoint[]) || [], others: s.others || {}, results: s.results || [],
    events: s.events || { waits: {}, sos: {} }, awards: s.awards || [], saved: "cloud",
  };
}

export async function deleteRide(id: string) {
  saveLocal(loadLocal().filter(r => r.id !== id));
  await supabase.from("rides").delete().eq("id", id);
}

export async function renameRide(id: string, name: string) {
  const clean = name.trim().slice(0, 80) || "Ride";
  saveLocal(loadLocal().map(r => (r.id === id ? { ...r, name: clean } : r)));
  await supabase.from("rides").update({ name: clean }).eq("id", id);
}
