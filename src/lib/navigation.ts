export type TurnType = 'straight' | 'left' | 'right' | 'slight-left' | 'slight-right' | 'u-turn' | 'destination';

export interface RouteStep {
  instruction: string;
  distance: number;
  duration: number;
  maneuver: { type: string; modifier?: string; location: [number, number] };
}

export interface RouteLike {
  distance: number; // m
  duration: number; // s
  /** [lat, lng] pairs following the road */
  geometry?: [number, number][];
  steps: RouteStep[];
}

type LatLng = { lat: number; lng: number };

/** Great-circle distance in metres */
export function haversine(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function maneuverToTurnType(type: string, modifier?: string): TurnType {
  if (type === 'arrive') return 'destination';
  switch (modifier) {
    case 'left':
    case 'sharp left':
      return 'left';
    case 'right':
    case 'sharp right':
      return 'right';
    case 'slight left':
      return 'slight-left';
    case 'slight right':
      return 'slight-right';
    case 'uturn':
      return 'u-turn';
    default:
      return 'straight';
  }
}

// ---------------------------------------------------------------------------
// Snapping the rider onto the route line
// ---------------------------------------------------------------------------

interface RouteIndex {
  cum: number[]; // distance along route at each geometry vertex
  total: number;
  stepAlong: number[]; // distance along route of each step's manoeuvre
}

const indexCache = new WeakMap<object, RouteIndex>();

/** Project a point onto a polyline. Returns distance along the line and how far off it the point is. */
export function projectOnLine(line: [number, number][], cum: number[], p: LatLng) {
  let best = { along: 0, off: Infinity, seg: 0 };
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180); // metres per degree lng here
  const ky = 110540; // metres per degree lat
  for (let i = 0; i < line.length - 1; i++) {
    const ax = (line[i][1] - p.lng) * kx, ay = (line[i][0] - p.lat) * ky;
    const bx = (line[i + 1][1] - p.lng) * kx, by = (line[i + 1][0] - p.lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const cx = ax + t * dx, cy = ay + t * dy;
    const off = Math.sqrt(cx * cx + cy * cy);
    if (off < best.off) {
      best = { along: cum[i] + t * (cum[i + 1] - cum[i]), off, seg: i };
    }
  }
  return best;
}

function buildIndex(route: RouteLike): RouteIndex | null {
  const line = route.geometry;
  if (!line || line.length < 2) return null;
  const cached = indexCache.get(route);
  if (cached) return cached;

  const cum = [0];
  for (let i = 1; i < line.length; i++) {
    cum.push(cum[i - 1] + haversine({ lat: line[i - 1][0], lng: line[i - 1][1] }, { lat: line[i][0], lng: line[i][1] }));
  }
  const stepAlong = route.steps.map(s =>
    projectOnLine(line, cum, { lat: s.maneuver.location[0], lng: s.maneuver.location[1] }).along
  );
  // keep manoeuvres in order even if a loop confused the projection
  for (let i = 1; i < stepAlong.length; i++) stepAlong[i] = Math.max(stepAlong[i], stepAlong[i - 1]);

  const idx = { cum, total: cum[cum.length - 1], stepAlong };
  indexCache.set(route, idx);
  return idx;
}

export interface RouteProgress {
  stepIndex: number; // index into route.steps
  step: RouteStep;
  nextStep: RouteStep | null; // the manoeuvre after this one ("Then …")
  distanceToTurn: number; // m
  remainingDistance: number; // m
  remainingDuration: number; // s
  offRoute: number; // m from the route line (0 if unknown)
  /** [lat,lng] of the rider snapped onto the road */
  snapped: [number, number] | null;
  /** distance along the route already travelled (m) */
  travelled: number;
}

/** Where the rider is along the route and which manoeuvre comes next. */
export function routeProgress(route: RouteLike, pos: LatLng): RouteProgress | null {
  if (route.steps.length === 0) return null;
  const idx = buildIndex(route);
  const avgSpeed = route.duration > 0 ? route.distance / route.duration : 10; // m/s

  if (idx && route.geometry) {
    const proj = projectOnLine(route.geometry, idx.cum, pos);
    // the first manoeuvre more than 10 m ahead of us
    let i = idx.stepAlong.findIndex((a, k) => route.steps[k].maneuver.type !== 'depart' && a > proj.along + 10);
    if (i === -1) i = route.steps.length - 1;
    const step = route.steps[i];
    const remainingDistance = Math.max(0, idx.total - proj.along);

    // snapped point for drawing
    const seg = proj.seg;
    const a = route.geometry[seg], b = route.geometry[seg + 1];
    const segLen = idx.cum[seg + 1] - idx.cum[seg];
    const t = segLen > 0 ? (proj.along - idx.cum[seg]) / segLen : 0;

    return {
      stepIndex: i,
      step,
      nextStep: route.steps[i + 1] ?? null,
      distanceToTurn: Math.max(0, idx.stepAlong[i] - proj.along),
      remainingDistance,
      remainingDuration: route.distance > 0 ? route.duration * (remainingDistance / route.distance) : remainingDistance / avgSpeed,
      offRoute: proj.off,
      snapped: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      travelled: proj.along,
    };
  }

  // Fallback without geometry: nearest manoeuvre point
  const steps = route.steps;
  let best = 0, bestDist = Infinity;
  steps.forEach((s, i) => {
    if (s.maneuver.type === 'depart') return;
    const d = haversine(pos, { lat: s.maneuver.location[0], lng: s.maneuver.location[1] });
    if (d < bestDist) { bestDist = d; best = i; }
  });
  if (bestDist < 25 && best < steps.length - 1) best += 1;
  const step = steps[best];
  const distanceToTurn = haversine(pos, { lat: step.maneuver.location[0], lng: step.maneuver.location[1] });
  let remainingDistance = distanceToTurn, remainingDuration = distanceToTurn / avgSpeed;
  for (let i = best; i < steps.length; i++) {
    remainingDistance += steps[i].distance;
    remainingDuration += steps[i].duration;
  }
  return {
    stepIndex: best, step, nextStep: steps[best + 1] ?? null, distanceToTurn,
    remainingDistance, remainingDuration, offRoute: 0, snapped: null, travelled: 0,
  };
}

/** "In 300 metres, turn right onto MG Road" */
export function spokenInstruction(step: RouteStep, distanceM: number | null): string {
  const text = step.maneuver.type === 'arrive' ? 'you will arrive at your destination' : lowerFirst(step.instruction);
  if (distanceM == null || distanceM < 40) return capitalise(text);
  const d = distanceM >= 1000
    ? `${(Math.round(distanceM / 100) / 10).toString().replace(/\.0$/, '')} kilometres`
    : `${Math.round(distanceM / 50) * 50} metres`;
  return `In ${d}, ${text}`;
}

const lowerFirst = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const capitalise = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
