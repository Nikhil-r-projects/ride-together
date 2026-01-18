import { useEffect, useRef, useState, useCallback } from "react";
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import { cn } from "@/lib/utils";
import { MapControls } from "@/components/MapControls";
import { CompassWidget } from "@/components/CompassWidget";
import { RiderMarker } from "@/components/RiderMarker";
import { RoutePolyline } from "@/components/RoutePolyline";
import type { Rider, Waypoint } from "@/types";
import "leaflet/dist/leaflet.css";

// Fix for default marker icons in Leaflet with Vite
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

interface LiveMapProps {
  riders: Rider[];
  currentUserId: string;
  followMode: boolean;
  onToggleFollow: () => void;
  heading?: number;
  destination?: { lat: number; lng: number; address: string } | null;
  waypoints?: Waypoint[];
  className?: string;
}

type MapType = 'standard' | 'satellite' | 'terrain';

const tileLayerConfigs: Record<MapType, { url: string; attribution: string }> = {
  standard: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri'
  },
  terrain: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap'
  }
};

// Component to capture map instance and handle controls
function MapController({ 
  followMode, 
  currentUserLocation, 
  onUserInteraction,
  onMapReady,
  onZoomChange
}: { 
  followMode: boolean; 
  currentUserLocation: { lat: number; lng: number } | null;
  onUserInteraction: () => void;
  onMapReady: (map: L.Map) => void;
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMap();
  
  useEffect(() => {
    onMapReady(map);
  }, [map, onMapReady]);

  useMapEvents({
    dragstart: onUserInteraction,
    zoomstart: onUserInteraction,
    zoomend: () => onZoomChange(map.getZoom())
  });

  useEffect(() => {
    if (followMode && currentUserLocation) {
      map.setView([currentUserLocation.lat, currentUserLocation.lng], map.getZoom(), {
        animate: true,
        duration: 0.5
      });
    }
  }, [followMode, currentUserLocation, map]);

  return null;
}

function DestinationMarker({ position, address }: { position: { lat: number; lng: number }; address: string }) {
  const map = useMap();
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    const icon = L.divIcon({
      className: 'destination-marker',
      html: `
        <div class="relative animate-bounce">
          <div class="w-10 h-10 bg-gradient-to-br from-amber-500 to-orange-500 rounded-full flex items-center justify-center shadow-lg">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-white">
              <polygon points="3 11 22 2 13 21 11 13 3 11"/>
            </svg>
          </div>
          <div class="absolute top-10 left-1/2 -translate-x-1/2 whitespace-nowrap">
            <span class="px-2 py-1 bg-card/95 backdrop-blur text-xs rounded-lg font-medium shadow-lg text-foreground">
              ${address}
            </span>
          </div>
        </div>
      `,
      iconSize: [40, 60],
      iconAnchor: [20, 40]
    });

    markerRef.current = L.marker([position.lat, position.lng], { icon }).addTo(map);

    return () => {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
      }
    };
  }, [map, position, address]);

  return null;
}

function WaypointMarkers({ waypoints }: { waypoints: Waypoint[] }) {
  const map = useMap();
  const markersRef = useRef<L.Marker[]>([]);

  useEffect(() => {
    markersRef.current.forEach(marker => map.removeLayer(marker));
    markersRef.current = [];

    waypoints.forEach((waypoint, index) => {
      const typeColors: Record<string, string> = {
        fuel: 'from-blue-500 to-blue-600',
        rest: 'from-green-500 to-green-600',
        scenic: 'from-purple-500 to-purple-600',
        custom: 'from-gray-500 to-gray-600'
      };

      const icon = L.divIcon({
        className: 'waypoint-marker',
        html: `
          <div class="w-8 h-8 bg-gradient-to-br ${typeColors[waypoint.type] || typeColors.custom} rounded-full flex items-center justify-center shadow-lg border-2 border-white">
            <span class="text-white text-xs font-bold">${index + 1}</span>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      const marker = L.marker([waypoint.lat, waypoint.lng], { icon }).addTo(map);
      marker.bindPopup(`<b>${waypoint.name}</b><br/>${waypoint.type}`);
      markersRef.current.push(marker);
    });

    return () => {
      markersRef.current.forEach(marker => map.removeLayer(marker));
    };
  }, [map, waypoints]);

  return null;
}

export function LiveMap({
  riders,
  currentUserId,
  followMode,
  onToggleFollow,
  heading = 0,
  destination,
  waypoints = [],
  className
}: LiveMapProps) {
  const [mapType, setMapType] = useState<MapType>('standard');
  const [showRoute, setShowRoute] = useState(true);
  const [zoom, setZoom] = useState(14);
  const mapRef = useRef<L.Map | null>(null);

  const currentUser = riders.find(r => r.id === currentUserId);
  const currentUserLocation = currentUser ? { lat: currentUser.location.lat, lng: currentUser.location.lng } : null;
  
  const defaultCenter: [number, number] = currentUserLocation 
    ? [currentUserLocation.lat, currentUserLocation.lng] 
    : [34.05, -118.24];

  const handleZoomIn = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.zoomIn();
      setZoom(mapRef.current.getZoom());
    }
  }, []);

  const handleZoomOut = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.zoomOut();
      setZoom(mapRef.current.getZoom());
    }
  }, []);

  const handleToggleMapType = useCallback(() => {
    const types: MapType[] = ['standard', 'satellite', 'terrain'];
    const currentIndex = types.indexOf(mapType);
    setMapType(types[(currentIndex + 1) % types.length]);
  }, [mapType]);

  const handleFocusGroup = useCallback(() => {
    if (mapRef.current && riders.length > 0) {
      const bounds = L.latLngBounds(riders.map(r => [r.location.lat, r.location.lng]));
      mapRef.current.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [riders]);

  const handleUserInteraction = useCallback(() => {
    if (followMode) {
      onToggleFollow();
    }
  }, [followMode, onToggleFollow]);

  const handleMapReady = useCallback((map: L.Map) => {
    mapRef.current = map;
  }, []);

  const handleZoomChange = useCallback((newZoom: number) => {
    setZoom(newZoom);
  }, []);

  const tileConfig = tileLayerConfigs[mapType];

  // Build route points for polyline
  const routePoints: [number, number][] = [];
  if (currentUserLocation) {
    routePoints.push([currentUserLocation.lat, currentUserLocation.lng]);
  }
  waypoints.forEach(wp => routePoints.push([wp.lat, wp.lng]));
  if (destination) {
    routePoints.push([destination.lat, destination.lng]);
  }

  return (
    <div className={cn("relative w-full h-full", className)}>
      <MapContainer
        center={defaultCenter}
        zoom={zoom}
        className="w-full h-full z-0"
        zoomControl={false}
        style={{ background: 'hsl(220, 20%, 8%)' }}
      >
        <TileLayer
          url={tileConfig.url}
          attribution={tileConfig.attribution}
        />
        
        <MapController 
          followMode={followMode} 
          currentUserLocation={currentUserLocation}
          onUserInteraction={handleUserInteraction}
          onMapReady={handleMapReady}
          onZoomChange={handleZoomChange}
        />

        {/* Route polyline */}
        {showRoute && routePoints.length >= 2 && (
          <RoutePolyline points={routePoints} />
        )}

        {/* Rider markers */}
        {riders.map(rider => (
          <RiderMarker
            key={rider.id}
            rider={rider}
            isCurrentUser={rider.id === currentUserId}
          />
        ))}

        {/* Waypoint markers */}
        <WaypointMarkers waypoints={waypoints} />

        {/* Destination marker */}
        {destination && (
          <DestinationMarker 
            position={{ lat: destination.lat, lng: destination.lng }} 
            address={destination.address}
          />
        )}
      </MapContainer>

      {/* Compass widget */}
      <div className="absolute top-4 left-4 z-[1000]">
        <CompassWidget heading={heading} />
      </div>

      {/* Map controls */}
      <div className="absolute top-4 right-4 z-[1000]">
        <MapControls
          followMode={followMode}
          onToggleFollow={onToggleFollow}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onToggleMapType={handleToggleMapType}
          onToggleRoute={() => setShowRoute(!showRoute)}
          onFocusGroup={handleFocusGroup}
          showRoute={showRoute}
        />
      </div>

      {/* Map legend */}
      <div className="absolute bottom-4 left-4 glass-card p-3 z-[1000]">
        <div className="flex items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-primary" />
            <span className="text-muted-foreground">You</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-card border border-primary" />
            <span className="text-muted-foreground">Riders</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-accent" />
            <span className="text-muted-foreground">Dest</span>
          </div>
        </div>
      </div>

      {/* Zoom level indicator */}
      <div className="absolute bottom-4 right-4 glass-card px-2 py-1 z-[1000]">
        <span className="text-xs text-muted-foreground font-mono">
          {mapType.charAt(0).toUpperCase()}{mapType.slice(1)} • {zoom}x
        </span>
      </div>
    </div>
  );
}
