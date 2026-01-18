import { useState, useCallback } from "react";

interface RoutePoint {
  lat: number;
  lng: number;
}

interface RouteInfo {
  distance: number; // in meters
  duration: number; // in seconds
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

export function useRouting() {
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calculateRoute = useCallback(async (
    start: RoutePoint,
    end: RoutePoint,
    waypoints: RoutePoint[] = []
  ): Promise<RouteInfo | null> => {
    setLoading(true);
    setError(null);

    try {
      // Build coordinates string: start;waypoint1;waypoint2;...;end
      const coords = [
        `${start.lng},${start.lat}`,
        ...waypoints.map(wp => `${wp.lng},${wp.lat}`),
        `${end.lng},${end.lat}`
      ].join(';');

      // Use OSRM demo server for routing (free, no API key needed)
      const response = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`
      );

      if (!response.ok) {
        throw new Error('Failed to fetch route');
      }

      const data = await response.json();

      if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
        throw new Error('No route found');
      }

      const osrmRoute = data.routes[0];
      
      const routeInfo: RouteInfo = {
        distance: osrmRoute.distance,
        duration: osrmRoute.duration,
        geometry: osrmRoute.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]),
        steps: osrmRoute.legs.flatMap((leg: any) => 
          leg.steps.map((step: any) => ({
            instruction: step.maneuver.instruction || formatManeuver(step.maneuver.type, step.maneuver.modifier),
            distance: step.distance,
            duration: step.duration,
            maneuver: {
              type: step.maneuver.type,
              modifier: step.maneuver.modifier,
              location: [step.maneuver.location[1], step.maneuver.location[0]]
            }
          }))
        )
      };

      setRoute(routeInfo);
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
    setRoute(null);
    setError(null);
  }, []);

  return {
    route,
    loading,
    error,
    calculateRoute,
    clearRoute
  };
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
