import { useEffect, useRef, useState, useCallback } from "react";
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import { cn } from "@/lib/utils";
import { MapControls } from "@/components/MapControls";
import { CompassWidget } from "@/components/CompassWidget";
import type { Rider, Waypoint } from "@/types";

interface LiveMapProps {
  riders: Rider[];
  currentUserId: string;
  followMode: boolean;
  onToggleFollow: () => void;
  heading?: number;
  destination?: { lat: number; lng: number; address: string } | null;
  waypoints?: Waypoint[];
  className?: string;
  isLoadingLocation?: boolean;
  /** Road-following route from the routing service ([lat, lng] pairs). Falls back to straight lines. */
  routeGeometry?: [number, number][] | null;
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

// Create custom icons
function createRiderIcon(rider: Rider, isCurrentUser: boolean): L.DivIcon {
  const { speed, heading } = rider.location;
  const { isOnline } = rider.stats;

  const pulseRings = isCurrentUser ? `
    <div style="position: absolute; width: 56px; height: 56px; left: -8px; top: -8px; border-radius: 50%; background: rgba(245, 158, 11, 0.2); animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
    <div style="position: absolute; width: 48px; height: 48px; left: -4px; top: -4px; border-radius: 50%; background: rgba(245, 158, 11, 0.3);"></div>
  ` : '';

  const markerStyle = isCurrentUser 
    ? 'background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); color: #1a1a2e; box-shadow: 0 0 20px rgba(245, 158, 11, 0.4);' 
    : isOnline 
      ? 'background: #1e1e2e; border: 2px solid #f59e0b; color: #fafaf9;'
      : 'background: #262630; border: 2px solid #4a4a5a; color: #6b6b7b;';

  const onlineIndicatorStyle = isOnline 
    ? 'background: #22c55e; box-shadow: 0 0 10px rgba(34, 197, 94, 0.5);' 
    : 'background: #6b7280;';

  const iconHtml = `
    <div style="position: relative; width: 40px; height: 60px;">
      ${pulseRings}
      <div style="position: absolute; top: -20px; left: 50%; transform: translateX(-50%) rotate(${heading}deg); transform-origin: center bottom;">
        <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 10px solid #f59e0b;"></div>
      </div>
      <div style="width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 14px; position: relative; ${markerStyle}">
        ${rider.name.charAt(0)}
        <div style="position: absolute; bottom: -2px; right: -2px; width: 12px; height: 12px; border-radius: 50%; border: 2px solid #1e1e2e; ${onlineIndicatorStyle}"></div>
      </div>
      <div style="position: absolute; top: 44px; left: 50%; transform: translateX(-50%); white-space: nowrap; padding: 2px 8px; background: rgba(30, 30, 46, 0.95); font-size: 11px; border-radius: 6px; font-weight: 500; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); color: #fafaf9;">
        ${Math.round(speed)} km/h
      </div>
    </div>
  `;

  return L.divIcon({
    className: 'custom-rider-marker',
    html: iconHtml,
    iconSize: [40, 70],
    iconAnchor: [20, 35]
  });
}

function createDestinationIcon(address: string): L.DivIcon {
  return L.divIcon({
    className: 'destination-marker',
    html: `
      <div style="position: relative;">
        <div style="width: 40px; height: 40px; background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%); border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(245, 158, 11, 0.4);">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="3 11 22 2 13 21 11 13 3 11"/>
          </svg>
        </div>
        <div style="position: absolute; top: 44px; left: 50%; transform: translateX(-50%); white-space: nowrap; padding: 4px 8px; background: rgba(30, 30, 46, 0.95); font-size: 11px; border-radius: 6px; font-weight: 500; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); color: #fafaf9;">
          ${address}
        </div>
      </div>
    `,
    iconSize: [40, 70],
    iconAnchor: [20, 20]
  });
}

function createWaypointIcon(index: number, type: string): L.DivIcon {
  const colors: Record<string, string> = {
    fuel: '#3b82f6',
    rest: '#22c55e',
    scenic: '#a855f7',
    custom: '#6b7280'
  };
  const color = colors[type] || colors.custom;

  return L.divIcon({
    className: 'waypoint-marker',
    html: `
      <div style="width: 32px; height: 32px; background: ${color}; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); border: 2px solid white; color: white; font-size: 12px; font-weight: bold;">
        ${index + 1}
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });
}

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

export function LiveMap({
  riders,
  currentUserId,
  followMode,
  onToggleFollow,
  heading = 0,
  destination,
  waypoints = [],
  className,
  isLoadingLocation = false,
  routeGeometry = null
}: LiveMapProps) {
  const [mapType, setMapType] = useState<MapType>('standard');
  const [showRoute, setShowRoute] = useState(true);
  const [zoom, setZoom] = useState(14);
  const mapRef = useRef<L.Map | null>(null);

  const currentUser = riders.find(r => r.id === currentUserId);
  const currentUserLocation = currentUser && currentUser.location.lat !== 0 && currentUser.location.lng !== 0 
    ? { lat: currentUser.location.lat, lng: currentUser.location.lng } 
    : null;
  
  // Only use fallback when we truly have no location - center on first rider with valid coords or null island
  const defaultCenter: [number, number] = currentUserLocation 
    ? [currentUserLocation.lat, currentUserLocation.lng] 
    : [20.5937, 78.9629]; // Center of India as a more neutral default

  const handleZoomIn = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.zoomIn();
    }
  }, []);

  const handleZoomOut = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.zoomOut();
    }
  }, []);

  const handleToggleMapType = useCallback(() => {
    const types: MapType[] = ['standard', 'satellite', 'terrain'];
    const currentIndex = types.indexOf(mapType);
    setMapType(types[(currentIndex + 1) % types.length]);
  }, [mapType]);

  const handleFocusGroup = useCallback(() => {
    const located = riders.filter(r => r.location.lat !== 0 || r.location.lng !== 0);
    if (mapRef.current && located.length > 0) {
      const bounds = L.latLngBounds(located.map(r => [r.location.lat, r.location.lng]));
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

  // Riders that haven't sent a GPS fix yet sit at 0,0 — don't draw them
  const visibleRiders = riders.filter(r => r.location.lat !== 0 || r.location.lng !== 0);

  // Build route points for polyline
  const routePoints: [number, number][] = routeGeometry && routeGeometry.length >= 2 ? [...routeGeometry] : [];
  if (routePoints.length === 0 && currentUserLocation) {
    routePoints.push([currentUserLocation.lat, currentUserLocation.lng]);
  }
  if (!routeGeometry || routeGeometry.length < 2) {
    waypoints.forEach(wp => routePoints.push([wp.lat, wp.lng]));
    if (destination) {
      routePoints.push([destination.lat, destination.lng]);
    }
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
          <Polyline
            positions={routePoints}
            pathOptions={{
              color: '#f59e0b',
              weight: 4,
              opacity: 0.8,
              dashArray: routeGeometry && routeGeometry.length >= 2 ? undefined : '8 8'
            }}
          />
        )}

        {/* Rider markers */}
        {visibleRiders.map(rider => (
          <Marker
            key={rider.id}
            position={[rider.location.lat, rider.location.lng]}
            icon={createRiderIcon(rider, rider.id === currentUserId)}
            zIndexOffset={rider.id === currentUserId ? 1000 : 100}
          >
            <Popup>
              <div style={{ textAlign: 'center', minWidth: '100px' }}>
                <strong>{rider.name}</strong><br/>
                <span style={{ color: rider.stats.isOnline ? '#22c55e' : '#6b7280' }}>
                  {rider.stats.isOnline ? '● Online' : '○ Offline'}
                </span><br/>
                <span>{Math.round(rider.location.speed)} km/h</span><br/>
                <span>🔋 {rider.stats.batteryLevel}%</span>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Waypoint markers */}
        {waypoints.map((waypoint, index) => (
          <Marker
            key={waypoint.id}
            position={[waypoint.lat, waypoint.lng]}
            icon={createWaypointIcon(index, waypoint.type)}
          >
            <Popup>
              <strong>{waypoint.name}</strong><br/>
              {waypoint.type}
            </Popup>
          </Marker>
        ))}

        {/* Destination marker */}
        {destination && (
          <Marker
            position={[destination.lat, destination.lng]}
            icon={createDestinationIcon(destination.address)}
          />
        )}
      </MapContainer>

      {/* Compass widget - responsive positioning */}
      <div className="absolute top-2 left-2 sm:top-4 sm:left-4 z-[1000]">
        <CompassWidget heading={heading} />
      </div>

      {/* Map controls - responsive positioning */}
      <div className="absolute top-2 right-2 sm:top-4 sm:right-4 z-[1000]">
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

      {/* Map legend - responsive */}
      <div className="absolute bottom-2 left-2 sm:bottom-4 sm:left-4 glass-card p-2 sm:p-3 z-[1000]">
        <div className="flex items-center gap-2 sm:gap-4 text-[10px] sm:text-xs">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-primary" />
            <span className="text-muted-foreground">You</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5">
            <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-card border border-primary" />
            <span className="text-muted-foreground">Riders</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 hidden sm:flex">
            <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-accent" />
            <span className="text-muted-foreground">Dest</span>
          </div>
        </div>
      </div>

      {/* Zoom level indicator - responsive */}
      <div className="absolute bottom-2 right-2 sm:bottom-4 sm:right-4 glass-card px-1.5 py-0.5 sm:px-2 sm:py-1 z-[1000]">
        <span className="text-[10px] sm:text-xs text-muted-foreground font-mono">
          {mapType.charAt(0).toUpperCase()}{mapType.slice(1)} • {zoom}x
        </span>
      </div>
    </div>
  );
}
