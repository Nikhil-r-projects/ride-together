/** The ride this phone is in. While set, the app always opens straight into it. */
const KEY = "ride-together:current-ride";

export interface CurrentRide {
  groupId: string;
  name?: string;
  code?: string;
  joinedAt: number;
}

export function getCurrentRide(): CurrentRide | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as CurrentRide;
    // forget rides older than 2 days
    if (!r?.groupId || Date.now() - (r.joinedAt || 0) > 2 * 24 * 3600 * 1000) {
      localStorage.removeItem(KEY);
      return null;
    }
    return r;
  } catch {
    return null;
  }
}

export function setCurrentRide(r: Omit<CurrentRide, "joinedAt"> & { joinedAt?: number }) {
  try {
    const prev = getCurrentRide();
    const joinedAt = prev?.groupId === r.groupId ? prev.joinedAt : r.joinedAt ?? Date.now();
    localStorage.setItem(KEY, JSON.stringify({ ...prev, ...r, joinedAt }));
  } catch { /* ignore */ }
}

export function clearCurrentRide() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
