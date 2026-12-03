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
  steps: RouteStep[];
}

/** Great-circle distance in metres */
export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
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

export interface RouteProgress {
  stepIndex: number;
  step: RouteStep;
  distanceToTurn: number; // m
  remainingDistance: number; // m
  remainingDuration: number; // s
}

/**
 * Works out which manoeuvre comes next for a rider at `pos`.
 * Picks the step whose manoeuvre point is closest, and if the rider is already
 * on top of it (< 25 m) moves on to the one after.
 */
export function routeProgress(route: RouteLike, pos: { lat: number; lng: number }): RouteProgress | null {
  const steps = route.steps.filter(s => s.maneuver.type !== 'depart');
  if (steps.length === 0) return null;

  let best = 0;
  let bestDist = Infinity;
  steps.forEach((s, i) => {
    const d = haversine(pos, { lat: s.maneuver.location[0], lng: s.maneuver.location[1] });
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  if (bestDist < 25 && best < steps.length - 1) best += 1;

  const step = steps[best];
  const distanceToTurn = haversine(pos, { lat: step.maneuver.location[0], lng: step.maneuver.location[1] });

  // Steps carry the distance *after* their manoeuvre, so the remainder is
  // "to the next manoeuvre" + everything from there on.
  let remainingDistance = distanceToTurn;
  let remainingDuration = 0;
  for (let i = best; i < steps.length; i++) {
    remainingDistance += steps[i].distance;
    remainingDuration += steps[i].duration;
  }
  const avgSpeed = route.duration > 0 ? route.distance / route.duration : 10; // m/s
  remainingDuration += distanceToTurn / avgSpeed;

  return { stepIndex: best, step, distanceToTurn, remainingDistance, remainingDuration };
}
