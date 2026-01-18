import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";

interface RoutePolylineProps {
  points: [number, number][];
  color?: string;
  weight?: number;
}

export function RoutePolyline({ 
  points, 
  color = 'hsl(25, 95%, 53%)', 
  weight = 4 
}: RoutePolylineProps) {
  const map = useMap();
  const polylineRef = useRef<L.Polyline | null>(null);

  useEffect(() => {
    if (polylineRef.current) {
      map.removeLayer(polylineRef.current);
    }

    if (points.length >= 2) {
      polylineRef.current = L.polyline(points, {
        color,
        weight,
        opacity: 0.8,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: undefined,
        className: 'route-line'
      }).addTo(map);

      // Add start and end markers
      const startIcon = L.divIcon({
        className: 'route-start-marker',
        html: `<div class="w-4 h-4 rounded-full bg-success border-2 border-white shadow-lg"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      });

      const endIcon = L.divIcon({
        className: 'route-end-marker',
        html: `<div class="w-4 h-4 rounded-full bg-accent border-2 border-white shadow-lg"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      });

      const startMarker = L.marker(points[0], { icon: startIcon }).addTo(map);
      const endMarker = L.marker(points[points.length - 1], { icon: endIcon }).addTo(map);

      return () => {
        if (polylineRef.current) map.removeLayer(polylineRef.current);
        map.removeLayer(startMarker);
        map.removeLayer(endMarker);
      };
    }

    return () => {
      if (polylineRef.current) {
        map.removeLayer(polylineRef.current);
      }
    };
  }, [map, points, color, weight]);

  return null;
}
