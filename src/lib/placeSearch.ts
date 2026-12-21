/**
 * Place search for the map, using free OpenStreetMap services only:
 *  - Photon (typo-tolerant, search-as-you-type, biased to where you are)
 *  - Nominatim (exact addresses)
 *  - Overpass (real "nearby" lists for categories like petrol, ATMs, hospitals)
 * Results are cached so the same search never runs twice in a row.
 */

export interface PlaceResult {
  lat: number;
  lng: number;
  name: string;
  /** "Market", "Petrol pump", "Hospital"… */
  kind?: string;
  /** street · area · city */
  address?: string;
}

export interface Category {
  id: string;
  label: string;
  emoji: string;
  title: string;
  /** Overpass selectors (without the "nwr") */
  osm: string[];
  /** Photon osm_tag fallbacks */
  photon: string[];
}

export const CATEGORIES: Category[] = [
  { id: "fuel", label: "Petrol", emoji: "⛽", title: "Petrol pumps", osm: ['["amenity"="fuel"]'], photon: ["amenity:fuel"] },
  { id: "food", label: "Food", emoji: "🍽️", title: "Restaurants", osm: ['["amenity"="restaurant"]', '["amenity"="fast_food"]'], photon: ["amenity:restaurant", "amenity:fast_food"] },
  { id: "cafe", label: "Cafés", emoji: "☕", title: "Cafés", osm: ['["amenity"="cafe"]'], photon: ["amenity:cafe"] },
  { id: "hospital", label: "Hospitals", emoji: "🏥", title: "Hospitals & clinics", osm: ['["amenity"="hospital"]', '["amenity"="clinic"]'], photon: ["amenity:hospital", "amenity:clinic"] },
  { id: "atm", label: "ATMs", emoji: "🏧", title: "ATMs & banks", osm: ['["amenity"="atm"]', '["amenity"="bank"]'], photon: ["amenity:atm", "amenity:bank"] },
  { id: "hotel", label: "Hotels", emoji: "🏨", title: "Hotels & stays", osm: ['["tourism"="hotel"]', '["tourism"="guest_house"]', '["tourism"="hostel"]'], photon: ["tourism:hotel", "tourism:guest_house"] },
  { id: "bike", label: "Bike repair", emoji: "🔧", title: "Bike shops & repair", osm: ['["shop"="motorcycle"]', '["shop"="motorcycle_repair"]', '["craft"="motorcycle_repair"]'], photon: ["shop:motorcycle", "shop:motorcycle_repair"] },
  { id: "parking", label: "Parking", emoji: "🅿️", title: "Parking", osm: ['["amenity"="parking"]'], photon: ["amenity:parking"] },
];

/** Short names riders use that map search doesn't know. */
const ALIASES: Record<string, string> = {
  "dd hills": "Devarayanadurga",
  "devarayana durga": "Devarayanadurga",
  "nandi": "Nandi Hills",
  "skandagiri": "Skandagiri Hills",
  "mysore": "Mysuru",
  "bangalore": "Bengaluru",
  "chikmagalur": "Chikkamagaluru",
};

const KINDS: Record<string, string> = {
  marketplace: "Market", fuel: "Petrol pump", restaurant: "Restaurant", fast_food: "Fast food", cafe: "Café",
  hospital: "Hospital", clinic: "Clinic", atm: "ATM", bank: "Bank", hotel: "Hotel", guest_house: "Guest house",
  hostel: "Hostel", parking: "Parking", motorcycle: "Bike shop", motorcycle_repair: "Bike repair",
  peak: "Hill / peak", hill: "Hill", viewpoint: "Viewpoint", attraction: "Attraction", lake: "Lake", water: "Lake",
  city: "City", town: "Town", village: "Village", suburb: "Area", neighbourhood: "Area", hamlet: "Village",
  locality: "Area", district: "District", state: "State", county: "District", station: "Station",
  bus_station: "Bus station", railway_station: "Railway station", aerodrome: "Airport", college: "College",
  university: "University", school: "School", place_of_worship: "Temple / place of worship", temple: "Temple",
  park: "Park", mall: "Mall", supermarket: "Supermarket", police: "Police", pharmacy: "Pharmacy",
  primary: "Road", secondary: "Road", tertiary: "Road", residential: "Road", trunk: "Highway", motorway: "Highway",
  house: "Address", building: "Building", fort: "Fort", waterfall: "Waterfall", dam: "Dam",
};
const kindOf = (v?: string) => {
  if (!v || v === "yes") return undefined;
  return KINDS[v] ?? v.replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());
};

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatKm(km: number) {
  if (km < 1) return `${Math.max(10, Math.round(km * 100) * 10)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

// ---------------------------------------------------------------- cache
const cache = new Map<string, { at: number; data: PlaceResult[] }>();
const CACHE_MS = 10 * 60 * 1000;
const cacheKey = (k: string, loc?: { lat: number; lng: number } | null) =>
  `${k}|${loc ? `${loc.lat.toFixed(2)},${loc.lng.toFixed(2)}` : "-"}`; // ~1 km grid: moving a little doesn't re-search
function fromCache(key: string) {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < CACHE_MS ? hit.data : null;
}
function toCache(key: string, data: PlaceResult[]) {
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 80) cache.delete(cache.keys().next().value as string);
}

// ---------------------------------------------------------------- text search
type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };

function fromPhoton(f: PhotonFeature): PlaceResult {
  const p = f.properties;
  const name = p.name || [p.housenumber, p.street].filter(Boolean).join(" ") || p.city || p.county || "Place";
  const street = p.name && p.street ? [p.housenumber, p.street].filter(Boolean).join(" ") : undefined;
  const area = p.district || p.locality;
  const address = [street, area, p.city, p.city ? undefined : p.county, p.state]
    .filter((x, i, a) => x && x !== name && a.indexOf(x) === i).slice(0, 3).join(", ");
  return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], name, kind: kindOf(p.osm_value), address: address || undefined };
}

interface NominatimItem { lat: string; lon: string; name?: string; display_name: string; type?: string; class?: string }

/** Search for any place, address or area by name. Never throws; returns [] when offline. */
export async function searchText(query: string, loc: { lat: number; lng: number } | null, signal?: AbortSignal): Promise<PlaceResult[]> {
  const raw = query.trim().replace(/\s+/g, " ");
  const q = ALIASES[raw.toLowerCase()] ?? raw;
  if (q.length < 2) return [];
  const key = cacheKey(`t:${q.toLowerCase()}`, loc);
  const hit = fromCache(key);
  if (hit) return hit;

  const photon = async (): Promise<PlaceResult[]> => {
    const ps = new URLSearchParams({ q, limit: "12", lang: "en" });
    ps.set("lat", String(loc?.lat ?? 15.3));
    ps.set("lon", String(loc?.lng ?? 77.0));
    ps.set("location_bias_scale", loc ? "0.2" : "0.1");
    const res = await fetch(`https://photon.komoot.io/api/?${ps}`, { signal });
    if (!res.ok) throw new Error("photon");
    return ((await res.json()) as { features: PhotonFeature[] }).features.map(fromPhoton);
  };
  const bias = loc ? `${loc.lng - 1},${loc.lat + 1},${loc.lng + 1},${loc.lat - 1}` : "68,37,97,6"; // India when no GPS
  const nominatim = async (text = q, bounded = false): Promise<PlaceResult[]> => {
    const ps = new URLSearchParams({ q: text, format: "json", limit: "8", viewbox: bias, bounded: bounded ? "1" : "0" });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${ps}`, { signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("nominatim");
    return ((await res.json()) as NominatimItem[]).map(it => {
      const parts = it.display_name.split(",").map(s => s.trim());
      const name = it.name || parts[0];
      return { lat: +it.lat, lng: +it.lon, name, kind: kindOf(it.type), address: parts.filter(s => s !== name && !/^\d{6}$/.test(s) && s !== "India").slice(0, 3).join(", ") || undefined };
    });
  };

  const settled = await Promise.allSettled([photon(), nominatim()]);
  if (signal?.aborted) return [];
  const all: PlaceResult[] = [];
  for (const r of settled) if (r.status === "fulfilled") all.push(...r.value);

  // Nothing (often a typo like "nandi hils"): try the longest word alone, nearby only
  if (all.length === 0 && settled.some(r => r.status === "fulfilled")) {
    const longest = q.split(" ").filter(w => w.length >= 4).sort((a, b) => b.length - a.length)[0];
    if (longest && longest.toLowerCase() !== q.toLowerCase()) {
      try { all.push(...(await nominatim(longest, true))); } catch { /* ignore */ }
    }
  }
  if (settled.every(r => r.status === "rejected")) throw new Error("offline");

  // de-duplicate (same name very close together, from both engines)
  const unique: PlaceResult[] = [];
  for (const r of all) {
    if (!isFinite(r.lat) || !isFinite(r.lng)) continue;
    const same = unique.find(u => distanceKm(u, r) < 1.5 && norm(u.name) === norm(r.name));
    if (!same) unique.push(r);
    else if (!same.kind && r.kind) same.kind = r.kind;
  }

  // rank: how well the name matches, then how close it is (local first, like Google)
  const words = norm(q).split(" ").filter(Boolean);
  const score = (r: PlaceResult) => {
    const n = norm(r.name);
    const tokens = n.split(" ");
    const hit = (w: string) => n.includes(w) || tokens.some(t => t.length >= 3 && w.length >= 3 && t.startsWith(w.slice(0, 3)));
    const hits = words.filter(hit).length;
    let s = hits === words.length ? 0 : hits ? 1 - hits / words.length / 2 : 2;
    if (n.startsWith(words.join(" "))) s -= 0.2;
    if (loc) {
      const km = distanceKm(loc, r);
      s += km < 50 ? km / 200 : km < 400 ? 0.25 + km / 1000 : 3 + km / 100000;
    }
    return s;
  };
  unique.sort((a, b) => score(a) - score(b));
  const out = unique.slice(0, 12);
  toCache(key, out);
  return out;
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u0dff]+/g, " ").trim();

// ---------------------------------------------------------------- nearby category
interface OverpassEl { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }

/** Real nearby places for a category (petrol, ATMs…), nearest first. */
export async function searchCategory(cat: Category, loc: { lat: number; lng: number }, signal?: AbortSignal): Promise<PlaceResult[]> {
  const key = cacheKey(`c:${cat.id}`, loc);
  const hit = fromCache(key);
  if (hit) return hit;

  const overpass = async (radiusM: number) => {
    const body = `[out:json][timeout:15];(${cat.osm.map(s => `nwr${s}(around:${radiusM},${loc.lat},${loc.lng});`).join("")});out center tags 60;`;
    // main free server, then a mirror when it's busy
    let res: Response | null = null;
    for (const host of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]) {
      try {
        const r = await fetch(host, {
          method: "POST", signal,
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: `data=${encodeURIComponent(body)}`,
        });
        if (r.ok) { res = r; break; }
      } catch (e) { if (signal?.aborted) throw e; }
    }
    if (!res) throw new Error("overpass");
    const els = ((await res.json()) as { elements: OverpassEl[] }).elements;
    return els.map((e): PlaceResult | null => {
      const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
      if (lat == null || lng == null) return null;
      const t = e.tags || {};
      const kindTag = t.amenity || t.tourism || t.shop || t.craft;
      return {
        lat, lng,
        name: t.name || t["name:en"] || t.brand || t.operator || kindOf(kindTag) || cat.title,
        kind: kindOf(kindTag),
        address: [t["addr:street"], t["addr:suburb"] || t["addr:city"]].filter(Boolean).join(", ") || undefined,
      };
    }).filter((x): x is PlaceResult => !!x);
  };
  const photon = async () => {
    const ps = new URLSearchParams({ q: cat.title.split(" ")[0], limit: "25", lang: "en", lat: String(loc.lat), lon: String(loc.lng), location_bias_scale: "0.1" });
    cat.photon.forEach(t => ps.append("osm_tag", t));
    const res = await fetch(`https://photon.komoot.io/api/?${ps}`, { signal });
    if (!res.ok) throw new Error("photon");
    return ((await res.json()) as { features: PhotonFeature[] }).features.map(fromPhoton).filter(p => distanceKm(loc, p) < 60);
  };

  let list: PlaceResult[] = [];
  try {
    list = await overpass(5000);
    if (list.length < 5) list = await overpass(20000);
  } catch {
    if (signal?.aborted) return [];
    list = await photon(); // throws when offline
  }
  const seen = new Set<string>();
  const out = list
    .filter(p => { const k = `${norm(p.name)}|${p.lat.toFixed(3)},${p.lng.toFixed(3)}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => distanceKm(loc, a) - distanceKm(loc, b))
    .slice(0, 25);
  toCache(key, out);
  return out;
}
