import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { Rider } from "@/types";

interface RiderMarkerProps {
  rider: Rider;
  isCurrentUser: boolean;
}

export function RiderMarker({ rider, isCurrentUser }: RiderMarkerProps) {
  const map = useMap();
  const markerRef = useRef<L.Marker | null>(null);
  const prevPositionRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    const { lat, lng, speed, heading } = rider.location;
    const { isOnline } = rider.stats;

    // Create custom icon HTML
    const iconHtml = `
      <div class="rider-marker-container ${isCurrentUser ? 'current-user' : ''}" style="position: relative;">
        ${isCurrentUser ? `
          <div class="absolute inset-0 w-14 h-14 -m-2 rounded-full bg-primary/20 animate-ping-slow" style="left: -7px; top: -7px;"></div>
          <div class="absolute inset-0 w-12 h-12 -m-1 rounded-full bg-primary/30" style="left: -4px; top: -4px;"></div>
        ` : ''}
        
        <!-- Direction indicator -->
        <div style="position: absolute; top: -24px; left: 50%; transform: translateX(-50%) rotate(${heading}deg);">
          <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 10px solid hsl(25, 95%, 53%);"></div>
        </div>
        
        <!-- Main marker -->
        <div class="rider-icon ${isCurrentUser ? 'rider-icon-current' : isOnline ? 'rider-icon-online' : 'rider-icon-offline'}">
          ${rider.name.charAt(0)}
          <div class="online-indicator ${isOnline ? 'online' : 'offline'}"></div>
        </div>
        
        <!-- Speed label -->
        <div class="speed-label">
          ${Math.round(speed)} km/h
        </div>
      </div>
    `;

    const icon = L.divIcon({
      className: 'custom-rider-marker',
      html: iconHtml,
      iconSize: [40, 60],
      iconAnchor: [20, 20]
    });

    if (markerRef.current) {
      // Animate position change
      const currentPos = markerRef.current.getLatLng();
      if (prevPositionRef.current && 
          (prevPositionRef.current.lat !== lat || prevPositionRef.current.lng !== lng)) {
        // Smooth transition - Leaflet doesn't have built-in animation, so we just set the position
        markerRef.current.setLatLng([lat, lng]);
        markerRef.current.setIcon(icon);
      } else {
        markerRef.current.setLatLng([lat, lng]);
        markerRef.current.setIcon(icon);
      }
    } else {
      markerRef.current = L.marker([lat, lng], { icon, zIndexOffset: isCurrentUser ? 1000 : 100 }).addTo(map);
      
      // Add popup with rider info
      markerRef.current.bindPopup(`
        <div style="text-align: center; min-width: 100px;">
          <strong>${rider.name}</strong><br/>
          <span style="color: ${isOnline ? '#22c55e' : '#6b7280'}">
            ${isOnline ? '● Online' : '○ Offline'}
          </span><br/>
          <span>${Math.round(speed)} km/h</span><br/>
          <span>🔋 ${rider.stats.batteryLevel}%</span>
        </div>
      `);
    }

    prevPositionRef.current = { lat, lng };

    return () => {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
    };
  }, [map, rider, isCurrentUser]);

  return null;
}
