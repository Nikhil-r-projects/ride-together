import { useState, useCallback } from 'react';

interface NominatimItem {
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  type?: string;
  class?: string;
}

interface OverpassElement {
  lat: number;
  lon: number;
  tags?: { name?: string };
}

interface GeocodingResult {
  lat: number;
  lng: number;
  name: string;
  displayName: string;
  type: string;
}

interface ReverseGeocodingResult {
  address: string;
  city?: string;
  state?: string;
  country?: string;
}

/** Short names riders use that map search doesn't know. */
const ALIASES: Record<string, string> = {
  'dd hills': 'Devarayanadurga',
  'devarayana durga': 'Devarayanadurga',
  'nandi': 'Nandi Hills',
  'skandagiri': 'Skandagiri Hills',
  'mysore': 'Mysuru',
  'bangalore': 'Bengaluru',
  'chikmagalur': 'Chikkamagaluru',
};
function expandAlias(q: string): string {
  const k = q.toLowerCase().replace(/\s+/g, ' ').trim();
  return ALIASES[k] ?? q;
}

export function useGeocoding() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forward geocoding: place name -> coordinates.
  // Uses two free OpenStreetMap search engines at once: Photon (typo-tolerant,
  // search-as-you-type, biased to where you are) and Nominatim (exact addresses),
  // then merges them, nearest-first. Riders' short names ("DD hills") are expanded.
  const searchPlaces = useCallback(async (query: string, userLocation?: { lat: number; lng: number }): Promise<GeocodingResult[]> => {
    const q = expandAlias(query.trim());
    if (q.length < 2) return [];

    setLoading(true);
    setError(null);

    const photon = async (): Promise<GeocodingResult[]> => {
      const params = new URLSearchParams({ q, limit: '10', lang: 'en' });
      params.set('lat', String(userLocation?.lat ?? 15.3));
      params.set('lon', String(userLocation?.lng ?? 77.0));
      params.set('location_bias_scale', userLocation ? '0.3' : '0.1');
      const res = await fetch(`https://photon.komoot.io/api/?${params}`);
      if (!res.ok) throw new Error('photon');
      const data = await res.json() as { features: { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }[] };
      return data.features.map(f => {
        const p = f.properties;
        const name = p.name || p.street || p.city || p.county || 'Place';
        const parts = [p.name !== p.city ? p.city : undefined, p.county, p.state, p.country].filter((x, i, a) => x && x !== name && a.indexOf(x) === i);
        return {
          lat: f.geometry.coordinates[1],
          lng: f.geometry.coordinates[0],
          name,
          displayName: [name, ...parts].join(', '),
          type: p.osm_value || p.type || 'place',
        };
      });
    };

    // Without GPS, lean towards India (where the crew rides) instead of the whole world
    const bias = userLocation
      ? `${userLocation.lng - 1},${userLocation.lat + 1},${userLocation.lng + 1},${userLocation.lat - 1}`
      : '68,37,97,6';
    const nominatim = async (text: string = q, bounded = false): Promise<GeocodingResult[]> => {
      const params = new URLSearchParams({ q: text, format: 'json', addressdetails: '1', limit: '8', viewbox: bias, bounded: bounded ? '1' : '0' });
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('nominatim');
      return (await res.json() as NominatimItem[]).map(item => ({
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        name: item.name || item.display_name.split(',')[0],
        displayName: item.display_name,
        type: item.type || item.class || 'place',
      }));
    };

    const settled = await Promise.allSettled([photon(), nominatim()]);
    const all: GeocodingResult[] = [];
    for (const r of settled) if (r.status === 'fulfilled') all.push(...r.value);

    // Nothing found (often a typo like "nandi hils"): retry with the longest word alone
    if (all.length === 0) {
      const longest = q.split(/\s+/).filter(w => w.length >= 4).sort((a, b) => b.length - a.length)[0];
      if (longest && longest.toLowerCase() !== q.toLowerCase()) {
        // only places in your area (or India) — a lone word matches too much worldwide
        try { all.push(...await nominatim(longest, true)); } catch { /* ignore */ }
      }
    }

    // de-duplicate the same-named place listed twice nearby (e.g. a village and its hill)
    const unique: GeocodingResult[] = [];
    for (const r of all) {
      if (!isFinite(r.lat) || !isFinite(r.lng)) continue;
      const dup = unique.find(u => Math.abs(u.lat - r.lat) < 0.02 && Math.abs(u.lng - r.lng) < 0.02 && u.name.toLowerCase() === r.name.toLowerCase());
      if (!dup) unique.push(r);
    }

    // rank: name match first, then nearby (within 300 km) before far away
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const score = (r: GeocodingResult) => {
      const n = r.name.toLowerCase();
      // a word counts if it appears, or if a name word starts like it ("hils" ~ "hills")
      const tokens = n.split(/[^a-z0-9]+/);
      const hit = (w: string) => n.includes(w) || tokens.some(t => t.length >= 3 && w.length >= 3 && t.startsWith(w.slice(0, 3)));
      const hits = words.filter(hit).length;
      let sc = hits === words.length ? 0 : hits > 0 ? 1 - hits / words.length / 2 : 2;
      if (userLocation) {
        const km = calculateDistance(userLocation.lat, userLocation.lng, r.lat, r.lng);
        sc += km < 300 ? km / 1000 : 3 + km / 100000;
      }
      return sc;
    };
    unique.sort((a, b) => score(a) - score(b));

    setLoading(false);
    if (settled.every(r => r.status === 'rejected')) {
      setError('Search is unreachable — check your internet');
      return [];
    }
    return unique.slice(0, 10);
  }, []);

  // Reverse geocoding: coordinates -> address
  const getAddressFromCoords = useCallback(async (lat: number, lng: number): Promise<ReverseGeocodingResult | null> => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        lat: lat.toString(),
        lon: lng.toString(),
        format: 'json',
        addressdetails: '1',
      });

      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
        {
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'RiderGroupApp/1.0'
          }
        }
      );

      if (!response.ok) {
        throw new Error('Reverse geocoding failed');
      }

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error);
      }

      const address = data.address || {};
      
      const result: ReverseGeocodingResult = {
        address: data.display_name || 'Unknown location',
        city: address.city || address.town || address.village || address.suburb,
        state: address.state,
        country: address.country
      };

      setLoading(false);
      return result;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Reverse geocoding failed';
      setError(errorMessage);
      setLoading(false);
      return null;
    }
  }, []);

  // Search for nearby places of a specific type
  const searchNearbyPlaces = useCallback(async (
    type: 'fuel' | 'restaurant' | 'cafe' | 'parking' | 'hospital',
    userLocation: { lat: number; lng: number },
    radiusKm: number = 10
  ): Promise<GeocodingResult[]> => {
    setLoading(true);
    setError(null);

    // Map our types to Nominatim amenity types
    const amenityMap: Record<string, string> = {
      fuel: 'fuel',
      restaurant: 'restaurant',
      cafe: 'cafe',
      parking: 'parking',
      hospital: 'hospital'
    };

    try {
      // Use Overpass API for POI search (more reliable for nearby places)
      const overpassQuery = `
        [out:json][timeout:10];
        (
          node["amenity"="${amenityMap[type]}"](around:${radiusKm * 1000},${userLocation.lat},${userLocation.lng});
        );
        out body 8;
      `;

      const response = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: `data=${encodeURIComponent(overpassQuery)}`
      });

      if (!response.ok) {
        throw new Error('Nearby search failed');
      }

      const data = await response.json();

      const results: GeocodingResult[] = (data.elements as OverpassElement[]).map((item) => {
        const distance = calculateDistance(
          userLocation.lat,
          userLocation.lng,
          item.lat,
          item.lon
        );
        
        return {
          lat: item.lat,
          lng: item.lon,
          name: item.tags?.name || `${type.charAt(0).toUpperCase() + type.slice(1)} Station`,
          displayName: item.tags?.name || `${distance.toFixed(1)} km away`,
          type: type
        };
      });

      // Sort by distance
      results.sort((a, b) => {
        const distA = calculateDistance(userLocation.lat, userLocation.lng, a.lat, a.lng);
        const distB = calculateDistance(userLocation.lat, userLocation.lng, b.lat, b.lng);
        return distA - distB;
      });

      setLoading(false);
      return results;
    } catch (err) {
      // Fallback to Nominatim if Overpass fails
      console.warn('Overpass API failed, falling back to Nominatim');
      return searchPlaces(`${type} near me`, userLocation);
    }
  }, [searchPlaces]);

  return {
    searchPlaces,
    getAddressFromCoords,
    searchNearbyPlaces,
    loading,
    error
  };
}

// Haversine formula to calculate distance between two points
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth's radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}

export { calculateDistance };
