import { useState, useCallback, useRef } from "react";

interface RoutePoint {
  lat: number;
  lng: number;
}

interface RouteInfo {
  distance: number; // in meters
  duration: number; // in seconds
  /** km on national/state highways & expressways (NH/SH refs, "Expressway", "Highway") */
  highwayKm?: number;
  /** km on roads that are usually tolled (toll-class roads, expressways, NICE, toll plazas) */
  tollKm?: number;
  /** main roads, e.g. "Bellary Road, Nandi Hill Road" */
  via?: string;
  geometry: [number, number][];
  steps: Array<{
    instruction: string;
    distance: number;
    duration: number;
    maneuver: {
      type: string;
      modifier?: string;
      location: [number, number];
    };
  }>;
}

export interface RouteOptions {
  /** ask for up to 3 different roads (only possible without stops in between) */
  alternatives?: boolean;
  avoidTolls?: boolean;
  avoidHighways?: boolean;
}

export function useRouting() {
  const [routes, setRoutes] = useState<RouteInfo[]>([]);
  const [selected, setSelected] = useState(0);
  const route: RouteInfo | null = routes[selected] ?? routes[0] ?? null;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const calculateRoute = useCallback(async (
    start: RoutePoint,
    end: RoutePoint,
    waypoints: RoutePoint[] = [],
    opts: RouteOptions = {}
  ): Promise<RouteInfo | null> => {
    const reqId = ++requestRef.current;
    setLoading(true);
    setError(null);

    try {
      // Build coordinates string: start;waypoint1;waypoint2;...;end
      const coords = [
        `${start.lng},${start.lat}`,
        ...waypoints.map(wp => `${wp.lng},${wp.lat}`),
        `${end.lng},${end.lat}`
      ].join(';');

      // Free OSRM servers (no API key). If the first is down or rate-limited, try the next.
      // The free routing servers can't exclude roads, so "avoid tolls/highways" is done by
      // asking for alternatives and picking the one that uses the least of them.
      const wantAlt = (opts.alternatives || opts.avoidTolls || opts.avoidHighways) && waypoints.length === 0;
      const query = `${coords}?overview=full&geometries=geojson&steps=true${wantAlt ? "&alternatives=3" : ""}`;
      const servers = [
        `https://router.project-osrm.org/route/v1/driving/${query}`,
        `https://routing.openstreetmap.de/routed-car/route/v1/driving/${query}`,
      ];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let data: any = null;
      let lastError: unknown = null;
      for (const url of servers) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        try {
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok) throw new Error(`Routing server error ${response.status}`);
          const json = await response.json();
          if (json.code === 'NoRoute') throw new Error('No road route between these points');
          if (json.code !== 'Ok' || !json.routes?.length) throw new Error('No route found');
          data = json;
          break;
        } catch (e) {
          lastError = e;
          if (e instanceof Error && e.message.startsWith('No road route')) break; // don't retry impossible routes
        } finally {
          clearTimeout(timer);
        }
      }
      if (!data) throw lastError instanceof Error ? lastError : new Error('Routing unavailable');

      const roadStats = (osrmRoute: any) => {
        let hw = 0, toll = 0;
        for (const leg of osrmRoute.legs) for (const st of leg.steps) {
          const ref = String(st.ref || ""), name = String(st.name || "");
          const classes = (st.intersections || []).flatMap((x: any) => x.classes || []);
          if (/\b(NH|SH|AH)\s?\d/i.test(ref) || /expressway|highway/i.test(name) || classes.includes("motorway")) hw += st.distance;
          if (classes.includes("toll") || /toll|expressway|\bNICE\b|peripheral ring/i.test(name)) toll += st.distance;
        }
        const main = osrmRoute.legs.flatMap((l: any) => l.summary ? [l.summary] : []).join(", ");
        return { highwayKm: Math.round(hw / 100) / 10, tollKm: Math.round(toll / 100) / 10, via: main || undefined };
      };
      const toInfo = (osrmRoute: any): RouteInfo => ({
        ...roadStats(osrmRoute),
        distance: osrmRoute.distance,
        duration: osrmRoute.duration,
        geometry: osrmRoute.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]),
        steps: osrmRoute.legs.flatMap((leg: { steps: OsrmStep[] }) => 
          leg.steps.map((step: OsrmStep) => ({
            instruction: buildInstruction(step),
            distance: step.distance,
            duration: step.duration,
            maneuver: {
              type: step.maneuver.type,
              modifier: step.maneuver.modifier,
              location: [step.maneuver.location[1], step.maneuver.location[0]]
            }
          }))
        )
      });
      const all: RouteInfo[] = data.routes.map(toInfo);
      // with "avoid", choose the route using the least tolls / highways (then the fastest)
      let best = 0;
      if (opts.avoidTolls || opts.avoidHighways) {
        const cost = (r: RouteInfo) => (opts.avoidTolls ? (r.tollKm || 0) * 1000 : 0) + (opts.avoidHighways ? (r.highwayKm || 0) * 1000 : 0) + r.duration / 60;
        all.forEach((r, i) => { if (cost(r) < cost(all[best])) best = i; });
      }
      const routeInfo = all[best];

      if (reqId !== requestRef.current) return routeInfo; // a newer request superseded this one
      setRoutes(all);
      setSelected(best);
      setLoading(false);
      return routeInfo;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      setLoading(false);
      return null;
    }
  }, []);

  const clearRoute = useCallback(() => {
    requestRef.current++;
    setRoutes([]);
    setSelected(0);
    setError(null);
  }, []);

  /** keep only the chosen road (after re-routing we don't want to offer stale alternatives) */
  const selectRoute = useCallback((i: number) => setSelected(i), []);

  return {
    route,
    routes,
    selected,
    selectRoute,
    loading,
    error,
    calculateRoute,
    clearRoute
  };
}

type OsrmStep = Parameters<typeof buildInstruction>[0];

// OSRM gives no text, only manoeuvre type/modifier + road name — build a Google-style sentence
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildInstruction(step: any): string {
  const { type, modifier, exit } = step.maneuver;
  const road: string = step.name || step.ref || '';
  const onto = road ? ` onto ${road}` : '';
  const dir = modifier ? modifier.replace('uturn', 'U-turn') : '';
  switch (type) {
    case 'depart':
      return road ? `Head ${bearingWord(step.maneuver.bearing_after)} on ${road}` : `Head ${bearingWord(step.maneuver.bearing_after)}`;
    case 'arrive':
      return 'Destination ahead';
    case 'turn':
    case 'end of road':
      if (modifier === 'uturn') return `Make a U-turn${onto}`;
      if (modifier === 'straight') return `Continue straight${onto}`;
      return `Turn ${dir}${onto}`;
    case 'new name':
    case 'continue':
      return modifier && modifier !== 'straight' ? `Keep ${dir}${onto}` : `Continue${onto}`;
    case 'fork':
      return `Keep ${dir || 'straight'} at the fork${onto}`;
    case 'merge':
      return `Merge${dir ? ' ' + dir : ''}${onto}`;
    case 'on ramp':
      return `Take the ramp${dir ? ' on the ' + dir : ''}${onto}`;
    case 'off ramp':
      return `Take the exit${dir ? ' on the ' + dir : ''}${onto}`;
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn':
      return exit ? `At the roundabout, take the ${ordinal(exit)} exit${onto}` : `Enter the roundabout${onto}`;
    case 'exit roundabout':
    case 'exit rotary':
      return `Exit the roundabout${onto}`;
    default:
      return formatManeuver(type, modifier) + onto;
  }
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function bearingWord(b?: number) {
  if (b == null) return 'out';
  return ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(b / 45) % 8];
}

function formatManeuver(type: string, modifier?: string): string {
  const modifierText = modifier ? ` ${modifier}` : '';
  
  switch (type) {
    case 'turn':
      return `Turn${modifierText}`;
    case 'new name':
      return 'Continue straight';
    case 'depart':
      return 'Start';
    case 'arrive':
      return 'Arrive at destination';
    case 'merge':
      return `Merge${modifierText}`;
    case 'ramp':
      return `Take the ramp${modifierText}`;
    case 'on ramp':
      return 'Enter the highway';
    case 'off ramp':
      return 'Exit the highway';
    case 'fork':
      return `At the fork, go${modifierText}`;
    case 'end of road':
      return `Turn${modifierText}`;
    case 'continue':
      return 'Continue';
    case 'roundabout':
      return 'Enter the roundabout';
    case 'rotary':
      return 'Enter the rotary';
    case 'roundabout turn':
      return `Take the${modifierText} exit`;
    case 'notification':
      return 'Note';
    case 'exit roundabout':
      return 'Exit the roundabout';
    case 'exit rotary':
      return 'Exit the rotary';
    default:
      return type.charAt(0).toUpperCase() + type.slice(1);
  }
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function formatDuration(seconds: number): string {
  if (seconds >= 3600) {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.round((seconds % 3600) / 60);
    return `${hours}h ${mins}m`;
  }
  return `${Math.round(seconds / 60)} min`;
}
