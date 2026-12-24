/**
 * Your places, like Google Maps: Home, Work and starred places.
 * Kept on this phone only (localStorage) — nothing is uploaded.
 */

export type PlaceLabel = "home" | "work";

export interface SavedPlace {
  lat: number;
  lng: number;
  name: string;
  address?: string;
  /** Home / Work shortcut; at most one place has each label */
  label?: PlaceLabel;
  savedAt: number;
}

const KEY = "mapz:saved-places";
const MAX = 200;

/** Two pins closer than ~30 m are the same place. */
export const samePlace = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.abs(a.lat - b.lat) < 0.0003 && Math.abs(a.lng - b.lng) < 0.0003;

const valid = (p: unknown): p is SavedPlace => {
  const x = p as SavedPlace;
  return !!x && typeof x.name === "string" && Number.isFinite(x.lat) && Number.isFinite(x.lng)
    && Math.abs(x.lat) <= 90 && Math.abs(x.lng) <= 180;
};

export function loadSaved(): SavedPlace[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(raw) ? raw.filter(valid).map(p => ({
      lat: p.lat, lng: p.lng, name: String(p.name).slice(0, 120),
      address: p.address ? String(p.address).slice(0, 200) : undefined,
      label: p.label === "home" || p.label === "work" ? p.label : undefined,
      savedAt: Number(p.savedAt) || 0,
    })) : [];
  } catch {
    return [];
  }
}

function store(list: SavedPlace[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch { /* storage full or blocked */ }
  return list.slice(0, MAX);
}

export const isSaved = (list: SavedPlace[], p: { lat: number; lng: number }) => list.some(s => samePlace(s, p));

/** Star / un-star a place. Un-starring Home or Work keeps it as Home/Work (use clearLabel for that). */
export function toggleSaved(list: SavedPlace[], p: Omit<SavedPlace, "savedAt" | "label">): SavedPlace[] {
  const hit = list.find(s => samePlace(s, p));
  if (hit && !hit.label) return store(list.filter(s => s !== hit));
  if (hit) return list;
  return store([{ lat: p.lat, lng: p.lng, name: p.name, address: p.address, savedAt: Date.now() }, ...list]);
}

/** Make this place your Home or Work (replacing the old one). */
export function setLabel(list: SavedPlace[], p: Omit<SavedPlace, "savedAt" | "label">, label: PlaceLabel): SavedPlace[] {
  const rest = list
    .map(s => (s.label === label ? { ...s, label: undefined } : s))
    .filter(s => !samePlace(s, p));
  return store([{ lat: p.lat, lng: p.lng, name: p.name, address: p.address, label, savedAt: Date.now() }, ...rest]);
}

export function clearLabel(list: SavedPlace[], label: PlaceLabel): SavedPlace[] {
  return store(list.filter(s => s.label !== label));
}

export function removeSaved(list: SavedPlace[], p: { lat: number; lng: number }): SavedPlace[] {
  return store(list.filter(s => !samePlace(s, p)));
}

export const labelled = (list: SavedPlace[], label: PlaceLabel) => list.find(s => s.label === label) ?? null;
