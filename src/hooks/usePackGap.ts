import { useEffect, useMemo, useRef } from "react";
import { haversine } from "@/lib/navigation";

interface RiderLike {
  id: string;
  name: string;
  location: { lat: number; lng: number; timestamp: number };
}

export type GapLevel = "ok" | "warn" | "far";
export interface PackGap {
  /** metres I am behind the front of the pack (0 if I'm at the front) */
  myGap: number;
  myLevel: GapLevel;
  /** I'm the front rider */
  iAmFront: boolean;
  frontName: string | null;
  /** biggest gap in the group, and who */
  spread: number;
  lastRider: { id: string; name: string; gap: number } | null;
  /** fresh riders counted */
  counted: number;
}

const FRESH_MS = 120_000;       // older positions = no signal, not "behind"
export const BEHIND_M = 1500;   // alert when someone is this far back
const BACK_M = 700;             // ... and "caught up" once they're this close again
export const levelFor = (m: number): GapLevel => (m >= BEHIND_M ? "far" : m >= 500 ? "warn" : "ok");

/** Pure: each fresh rider's distance behind the front, smallest first (null if < 2 riders). */
export function computePackGaps(
  riders: RiderLike[], meId: string, leaderId: string | null | undefined,
  destination: { lat: number; lng: number } | null | undefined, now: number,
): { r: RiderLike; gap: number }[] | null {
  const fresh = riders.filter(r => (r.location.lat || r.location.lng) && (r.id === meId || now - r.location.timestamp < FRESH_MS));
  if (fresh.length < 2) return null;
  let list: { r: RiderLike; gap: number }[];
  if (destination) {
    const toGo = fresh.map(r => ({ r, d: haversine(r.location, destination) }));
    const best = Math.min(...toGo.map(x => x.d));
    list = toGo.map(x => ({ r: x.r, gap: x.d - best }));
  } else {
    const head = fresh.find(r => r.id === leaderId);
    if (!head) return null;
    list = fresh.map(r => ({ r, gap: r.id === head.id ? 0 : haversine(r.location, head.location) }));
  }
  return list.sort((a, b) => a.gap - b.gap);
}

/**
 * "One red light and the pack is gone": how far each rider is behind the front of the group.
 * With a destination: measured as progress towards it. Without one: distance from the leader.
 * Fires onDropped / onCaughtUp once per crossing (with hysteresis so it never nags).
 */
export function usePackGap(opts: {
  riders: RiderLike[];
  meId: string;
  leaderId?: string | null;
  destination?: { lat: number; lng: number } | null;
  enabled: boolean;
  onDropped?: (r: { id: string; name: string; gap: number; isMe: boolean }) => void;
  onCaughtUp?: (r: { id: string; name: string; isMe: boolean }) => void;
}): PackGap | null {
  const { riders, meId, leaderId, destination, enabled } = opts;
  const now = Date.now();
  const key = riders.map(r => `${r.id}:${r.location.lat.toFixed(4)},${r.location.lng.toFixed(4)}:${Math.floor(r.location.timestamp / 30000)}`).join("|");

  const gaps = useMemo(() => (enabled ? computePackGaps(riders, meId, leaderId, destination, now) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, key, meId, leaderId, destination?.lat, destination?.lng]);

  // crossing alerts
  const state = useRef(new Map<string, { dropped: boolean; at: number }>());
  const cb = useRef(opts);
  cb.current = opts;
  useEffect(() => {
    if (!gaps) return;
    for (const { r, gap } of gaps) {
      const s = state.current.get(r.id) ?? { dropped: false, at: 0 };
      if (!s.dropped && gap >= BEHIND_M && Date.now() - s.at > 60_000) {
        state.current.set(r.id, { dropped: true, at: Date.now() });
        cb.current.onDropped?.({ id: r.id, name: r.name, gap, isMe: r.id === meId });
      } else if (s.dropped && gap <= BACK_M) {
        state.current.set(r.id, { dropped: false, at: Date.now() });
        cb.current.onCaughtUp?.({ id: r.id, name: r.name, isMe: r.id === meId });
      }
    }
  }, [gaps, meId]);

  if (!gaps) return null;
  const mine = gaps.find(g => g.r.id === meId);
  const last = gaps[gaps.length - 1];
  const myGap = mine?.gap ?? 0;
  return {
    myGap,
    myLevel: levelFor(myGap),
    iAmFront: gaps[0].r.id === meId,
    frontName: gaps[0].r.name,
    spread: last.gap,
    lastRider: last ? { id: last.r.id, name: last.r.name, gap: last.gap } : null,
    counted: gaps.length,
  };
}
