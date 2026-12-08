import { useCallback, useEffect, useRef, useState } from "react";
import { acceptPoint, type TrackPoint } from "@/lib/rideTrack";
import { haversine } from "@/lib/navigation";

export type RecorderStatus = "idle" | "recording" | "paused";

export interface RecordingMeta {
  name: string;
  groupId: string | null;
}

export interface FinishedRecording {
  meta: RecordingMeta;
  startedAt: number;
  endedAt: number;
  track: TrackPoint[];
}

interface Persisted {
  v: 1;
  meta: RecordingMeta;
  startedAt: number;
  paused: boolean;
  track: TrackPoint[];
}

const KEY = "ride-together:active-ride";
const PENDING_KEY = "ride-together:pending-summary";

/** A ride that was stopped but whose summary was never saved (app closed / crashed). */
export function loadPendingRide(): FinishedRecording | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as FinishedRecording) : null;
  } catch {
    return null;
  }
}

export function clearPendingRide() {
  try { localStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
}

function load(): Persisted | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Persisted;
    if (p.v !== 1 || !Array.isArray(p.track)) return null;
    // abandon rides older than 24 h
    if (Date.now() - p.startedAt > 24 * 3600 * 1000) { localStorage.removeItem(KEY); return null; }
    return p;
  } catch {
    return null;
  }
}

export interface LiveStats {
  distanceKm: number;
  elapsedS: number;
  maxSpeed: number;
  avgSpeed: number;
  points: number;
}

/**
 * Records the rider's own GPS track. Saved to the phone after every few points,
 * so closing the tab, a crash or a dead battery never loses the ride —
 * reopening the app resumes it.
 */
export function useRideRecorder() {
  const initial = useRef(load());
  const [status, setStatus] = useState<RecorderStatus>(
    initial.current ? (initial.current.paused ? "paused" : "recording") : "idle"
  );
  const [resumed] = useState(!!initial.current);
  const trackRef = useRef<TrackPoint[]>(initial.current?.track ?? []);
  const metaRef = useRef<RecordingMeta | null>(initial.current?.meta ?? null);
  const startedRef = useRef<number | null>(initial.current?.startedAt ?? null);
  const pausedRef = useRef(initial.current?.paused ?? false);
  const distRef = useRef(0);
  const maxRef = useRef(0);
  const unsaved = useRef(0);
  const [live, setLive] = useState<LiveStats>({ distanceKm: 0, elapsedS: 0, maxSpeed: 0, avgSpeed: 0, points: 0 });

  // rebuild running totals for a resumed ride
  useEffect(() => {
    const t = trackRef.current;
    for (let i = 1; i < t.length; i++) {
      distRef.current += haversine({ lat: t[i - 1][0], lng: t[i - 1][1] }, { lat: t[i][0], lng: t[i][1] });
      maxRef.current = Math.max(maxRef.current, t[i][3]);
    }
  }, []);

  const persist = useCallback(() => {
    if (!metaRef.current || startedRef.current == null) return;
    const data: Persisted = { v: 1, meta: metaRef.current, startedAt: startedRef.current, paused: pausedRef.current, track: trackRef.current };
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      // storage full: keep every other point of the older half and retry once
      const t = trackRef.current;
      const half = Math.floor(t.length / 2);
      trackRef.current = [...t.slice(0, half).filter((_, i) => i % 2 === 0), ...t.slice(half)];
      try { localStorage.setItem(KEY, JSON.stringify({ ...data, track: trackRef.current })); } catch { /* give up, memory only */ }
    }
    unsaved.current = 0;
  }, []);

  const refreshLive = useCallback(() => {
    const started = startedRef.current;
    const t = trackRef.current;
    const elapsed = started ? (Date.now() - started) / 1000 : 0;
    const movingSpan = t.length > 1 ? (t[t.length - 1][2] - t[0][2]) / 1000 : 0;
    setLive({
      distanceKm: Math.round(distRef.current / 10) / 100,
      elapsedS: Math.round(elapsed),
      maxSpeed: Math.round(maxRef.current),
      avgSpeed: movingSpan > 0 ? Math.round((distRef.current / movingSpan) * 3.6) : 0,
      points: t.length,
    });
  }, []);

  // tick the clock
  useEffect(() => {
    if (status === "idle") return;
    refreshLive();
    const timer = setInterval(refreshLive, 1000);
    return () => clearInterval(timer);
  }, [status, refreshLive]);

  // save on tab hide / close
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") persist(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", persist);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", persist);
    };
  }, [persist]);

  const start = useCallback((meta: RecordingMeta) => {
    trackRef.current = [];
    distRef.current = 0;
    maxRef.current = 0;
    metaRef.current = meta;
    startedRef.current = Date.now();
    pausedRef.current = false;
    setStatus("recording");
    persist();
  }, [persist]);

  const pause = useCallback(() => {
    pausedRef.current = true;
    setStatus("paused");
    persist();
  }, [persist]);

  const resume = useCallback(() => {
    pausedRef.current = false;
    setStatus("recording");
    persist();
  }, [persist]);

  /** Feed every GPS update in; filtering happens here. */
  const addFix = useCallback((lat: number, lng: number, accuracy: number | null, speedKmh: number, altitude: number | null, ts?: number) => {
    if (pausedRef.current || startedRef.current == null) return;
    const point: TrackPoint = [
      Math.round(lat * 1e6) / 1e6,
      Math.round(lng * 1e6) / 1e6,
      ts ?? Date.now(),
      Math.round(speedKmh * 10) / 10,
      altitude == null ? null : Math.round(altitude),
    ];
    const t = trackRef.current;
    const prev = t[t.length - 1];
    if (!acceptPoint(prev, point, accuracy)) return;
    if (prev) distRef.current += haversine({ lat: prev[0], lng: prev[1] }, { lat, lng });
    if (speedKmh < 300) maxRef.current = Math.max(maxRef.current, speedKmh);
    t.push(point);
    if (++unsaved.current >= 5) persist();
  }, [persist]);

  const stop = useCallback((): FinishedRecording | null => {
    const meta = metaRef.current;
    const startedAt = startedRef.current;
    const track = trackRef.current;
    if (!meta || startedAt == null) return null;
    const finished: FinishedRecording = { meta, startedAt, endedAt: Date.now(), track };
    // keep a copy until the summary is saved, so nothing is lost if the app closes now
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(finished));
      localStorage.removeItem(KEY);
    } catch { /* ignore */ }
    trackRef.current = [];
    metaRef.current = null;
    startedRef.current = null;
    distRef.current = 0;
    maxRef.current = 0;
    setStatus("idle");
    return finished;
  }, [persist]);

  /** Discard the ride in progress. */
  const clear = useCallback(() => {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    trackRef.current = [];
    metaRef.current = null;
    startedRef.current = null;
    distRef.current = 0;
    maxRef.current = 0;
    setStatus("idle");
    setLive({ distanceKm: 0, elapsedS: 0, maxSpeed: 0, avgSpeed: 0, points: 0 });
  }, []);

  return { status, live, start, pause, resume, stop, clear, addFix, resumed, meta: metaRef.current };
}
