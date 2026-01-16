import { cn } from "@/lib/utils";
import { Map, Navigation2, Users, Locate, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MapControls } from "@/components/MapControls";
import { CompassWidget } from "@/components/CompassWidget";
import type { Rider } from "@/types";
import { useState } from "react";

interface MapPlaceholderProps {
  riders: Rider[];
  currentUserId: string;
  followMode: boolean;
  onToggleFollow: () => void;
  heading?: number;
  className?: string;
}

export function MapPlaceholder({ 
  riders, 
  currentUserId, 
  followMode, 
  onToggleFollow,
  heading = 45,
  className 
}: MapPlaceholderProps) {
  const [zoom, setZoom] = useState(14);
  const [showRoute, setShowRoute] = useState(true);
  const [mapType, setMapType] = useState<'standard' | 'satellite' | 'terrain'>('standard');

  const handleZoomIn = () => setZoom(Math.min(zoom + 1, 20));
  const handleZoomOut = () => setZoom(Math.max(zoom - 1, 10));
  const handleToggleMapType = () => {
    const types: ('standard' | 'satellite' | 'terrain')[] = ['standard', 'satellite', 'terrain'];
    const currentIndex = types.indexOf(mapType);
    setMapType(types[(currentIndex + 1) % types.length]);
  };

  const mapBackgrounds = {
    standard: 'from-secondary/50 to-secondary',
    satellite: 'from-green-900/30 to-green-950/50',
    terrain: 'from-amber-900/20 to-secondary',
  };

  return (
    <div className={cn(
      "relative w-full h-full rounded-xl overflow-hidden",
      className
    )}>
      {/* Map background with gradient based on type */}
      <div className={cn(
        "absolute inset-0 bg-gradient-to-b transition-colors duration-500",
        mapBackgrounds[mapType]
      )}>
        {/* Grid lines */}
        <div className="absolute inset-0 opacity-10">
          <div className="absolute inset-0" style={{
            backgroundImage: `
              linear-gradient(to right, hsl(var(--border)) 1px, transparent 1px),
              linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px)
            `,
            backgroundSize: `${40 * (zoom / 14)}px ${40 * (zoom / 14)}px`
          }} />
        </div>

        {/* Terrain indicators for terrain mode */}
        {mapType === 'terrain' && (
          <div className="absolute inset-0">
            <div className="absolute top-1/4 left-1/4 w-32 h-32 rounded-full bg-amber-800/10 blur-xl" />
            <div className="absolute bottom-1/3 right-1/3 w-48 h-48 rounded-full bg-green-800/10 blur-xl" />
          </div>
        )}
      </div>

      {/* Route polyline */}
      {showRoute && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none">
          <defs>
            <linearGradient id="routeGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="hsl(var(--primary))" />
              <stop offset="100%" stopColor="hsl(var(--accent))" />
            </linearGradient>
          </defs>
          <path
            d="M 30,450 Q 80,400 120,350 T 200,280 T 300,200 T 400,150 T 500,100"
            fill="none"
            stroke="url(#routeGradient)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="0"
            className="animate-pulse-slow"
          />
          {/* Route dots */}
          <circle cx="30" cy="450" r="6" fill="hsl(var(--success))" />
          <circle cx="500" cy="100" r="6" fill="hsl(var(--accent))" />
        </svg>
      )}

      {/* Rider markers */}
      {riders.map((rider, index) => {
        const baseX = 80 + index * 120;
        const baseY = 400 - index * 80;
        const x = Math.max(50, Math.min(baseX + Math.sin(index * 1.5) * 40, 350));
        const y = Math.max(100, Math.min(baseY + Math.cos(index * 1.5) * 30, 450));
        const isCurrentUser = rider.id === currentUserId;
        
        return (
          <div
            key={rider.id}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 animate-scale-in"
            style={{ 
              left: `${x}px`, 
              top: `${y}px`,
              animationDelay: `${index * 100}ms`,
              zIndex: isCurrentUser ? 10 : 5
            }}
          >
            {/* Pulsing ring for current user */}
            {isCurrentUser && (
              <>
                <div className="absolute inset-0 w-14 h-14 -m-2 rounded-full bg-primary/20 animate-ping-slow" />
                <div className="absolute inset-0 w-12 h-12 -m-1 rounded-full bg-primary/30" />
              </>
            )}
            
            {/* Direction indicator */}
            <div 
              className="absolute -top-6 left-1/2 -translate-x-1/2"
              style={{ transform: `rotate(${rider.location.heading}deg) translateX(-50%)` }}
            >
              <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-b-[10px] border-l-transparent border-r-transparent border-b-primary" />
            </div>
            
            {/* Marker */}
            <div className={cn(
              "relative w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300",
              isCurrentUser 
                ? "bg-gradient-to-br from-primary to-accent text-primary-foreground scale-110 shadow-lg shadow-primary/40" 
                : rider.stats.isOnline
                  ? "bg-card border-2 border-primary text-foreground"
                  : "bg-muted border-2 border-muted-foreground/30 text-muted-foreground"
            )}>
              {rider.name.charAt(0)}
              
              {/* Online indicator */}
              <div className={cn(
                "absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-card",
                rider.stats.isOnline ? "bg-success" : "bg-muted-foreground"
              )} />
            </div>
            
            {/* Info label */}
            <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap">
              <div className="px-2 py-1 bg-card/95 backdrop-blur text-xs rounded-lg font-medium flex items-center gap-1 shadow-lg">
                <span className={cn(
                  rider.location.speed > 0 ? "text-foreground" : "text-muted-foreground"
                )}>
                  {Math.round(rider.location.speed)} km/h
                </span>
              </div>
            </div>
          </div>
        );
      })}

      {/* Destination marker */}
      <div className="absolute right-16 top-16 animate-bounce">
        <div className="relative">
          <div className="w-10 h-10 bg-gradient-to-br from-accent to-warning rounded-full flex items-center justify-center shadow-lg shadow-accent/30">
            <Navigation2 className="w-5 h-5 text-accent-foreground" />
          </div>
          <div className="absolute top-full left-1/2 -translate-x-1/2 w-2 h-5 bg-accent/80" 
            style={{ clipPath: 'polygon(50% 100%, 0 0, 100% 0)' }} 
          />
          <div className="absolute top-12 left-1/2 -translate-x-1/2 whitespace-nowrap">
            <span className="px-2 py-1 bg-card/95 backdrop-blur text-xs rounded-lg font-medium shadow-lg">
              Destination
            </span>
          </div>
        </div>
      </div>

      {/* Compass widget */}
      <div className="absolute top-4 left-4">
        <CompassWidget heading={heading} />
      </div>

      {/* Map controls */}
      <div className="absolute top-4 right-4">
        <MapControls
          followMode={followMode}
          onToggleFollow={onToggleFollow}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onToggleMapType={handleToggleMapType}
          onToggleRoute={() => setShowRoute(!showRoute)}
          onFocusGroup={() => {}}
          showRoute={showRoute}
        />
      </div>

      {/* Map legend */}
      <div className="absolute bottom-4 left-4 glass-card p-3">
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
      <div className="absolute bottom-4 right-4 glass-card px-2 py-1">
        <span className="text-xs text-muted-foreground font-mono">
          {mapType.charAt(0).toUpperCase()}{mapType.slice(1)} • {zoom}x
        </span>
      </div>

      {/* Center overlay message */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="glass-card p-4 text-center opacity-60">
          <Map className="w-8 h-8 text-primary mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            Google Maps integration ready
          </p>
          <p className="text-xs text-muted-foreground/60 mt-1">
            Enable Cloud for live tracking
          </p>
        </div>
      </div>
    </div>
  );
}
