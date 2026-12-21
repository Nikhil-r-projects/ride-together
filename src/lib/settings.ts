import { useCallback, useSyncExternalStore } from "react";

/** Everything a rider can customise. Stored on the phone (no account needed). */
export interface RideSettings {
  hud: {
    speed: boolean;       // big speedometer
    turnCard: boolean;    // next turn / search card
    statsBar: boolean;    // ETA · distance · riders · weather strip
    weather: boolean;
    quickActions: boolean;
    groupGap: boolean;    // "gap to leader" pill
  };
  voice: boolean;          // spoken turn-by-turn
  keepScreenOn: boolean;   // wake lock while riding
  batterySaver: boolean;   // send location less often
  autoRecord: boolean;     // start recording when a ride opens
  speedAlert: number;      // km/h, 0 = off
  alertSound: boolean;
  alertVibrate: boolean;
  wrapped: boolean;        // show Ride Wrapped cards after a ride
  readAloud: boolean;      // speak incoming chat messages while riding
  crashDetect: boolean;    // ask "Are you OK?" after a hard fall, then SOS
}

export const DEFAULT_SETTINGS: RideSettings = {
  hud: { speed: true, turnCard: true, statsBar: true, weather: false, quickActions: false, groupGap: false },
  voice: true,
  keepScreenOn: true,
  batterySaver: false,
  autoRecord: true,
  speedAlert: 0,
  alertSound: true,
  alertVibrate: true,
  wrapped: true,
  readAloud: true,
  crashDetect: true,
};

const KEY = "ride-together:settings:v2";
const OLD_KEY = "ride-together:settings:v1";
const listeners = new Set<() => void>();
let cache: RideSettings | null = null;

function read(): RideSettings {
  if (cache) return cache;
  try {
    let raw = localStorage.getItem(KEY);
    let parsed = raw ? JSON.parse(raw) : null;
    if (!parsed) {
      // v1 → v2: keep personal choices, but reset the ride screen to the new clean layout
      const old = localStorage.getItem(OLD_KEY);
      parsed = old ? { ...JSON.parse(old), hud: undefined } : {};
      raw = JSON.stringify(parsed);
    }
    cache = { ...DEFAULT_SETTINGS, ...parsed, hud: { ...DEFAULT_SETTINGS.hud, ...(parsed.hud || {}) } };
  } catch {
    cache = DEFAULT_SETTINGS;
  }
  return cache!;
}

export function getSettings(): RideSettings {
  return read();
}

export function updateSettings(patch: Partial<RideSettings> | ((s: RideSettings) => RideSettings)) {
  const current = read();
  const next = typeof patch === "function" ? patch(current) : { ...current, ...patch };
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

export function resetSettings() {
  updateSettings(() => DEFAULT_SETTINGS);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) { cache = null; cb(); }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSettings() {
  const settings = useSyncExternalStore(subscribe, read, () => DEFAULT_SETTINGS);
  const set = useCallback((patch: Partial<RideSettings>) => updateSettings(patch), []);
  const setHud = useCallback((key: keyof RideSettings["hud"], value: boolean) =>
    updateSettings(s => ({ ...s, hud: { ...s.hud, [key]: value } })), []);
  return { settings, set, setHud };
}
