import { cn } from "@/lib/utils";
import { Map, Navigation2, Users, Locate } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Rider } from "@/types";

interface MapPlaceholderProps {
  riders: Rider[];
  currentUserId: string;
  followMode: boolean;
  onToggleFollow: () => void;
  className?: string;
}

export function MapPlaceholder({ 
  riders, 
  currentUserId, 
  followMode, 
  onToggleFollow,
  className 
}: MapPlaceholderProps) {
  return (
    <div className={cn(
      "relative w-full h-full bg-secondary/50 rounded-xl overflow-hidden",
      className
    )}>
      {/* Simulated map background */}
      <div className="absolute inset-0 opacity-20">
        <div className="absolute inset-0" style={{
          backgroundImage: `
            linear-gradient(to right, hsl(var(--border)) 1px, transparent 1px),
            linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px)
          `,
          backgroundSize: '40px 40px'
        }} />
      </div>

      {/* Route line simulation */}
      <svg className="absolute inset-0 w-full h-full">
        <path
          d="M 50,400 Q 150,350 200,280 T 350,180 T 500,120"
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth="4"
          strokeDasharray="10,5"
          className="opacity-60"
        />
      </svg>

      {/* Simulated rider markers */}
      {riders.map((rider, index) => {
        const x = 100 + index * 120 + Math.sin(index) * 50;
        const y = 350 - index * 80 + Math.cos(index) * 30;
        const isCurrentUser = rider.id === currentUserId;
        
        return (
          <div
            key={rider.id}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 animate-scale-in"
            style={{ 
              left: `${x}px`, 
              top: `${y}px`,
              animationDelay: `${index * 100}ms`
            }}
          >
            {/* Pulsing ring for current user */}
            {isCurrentUser && (
              <div className="absolute inset-0 w-12 h-12 -m-1 rounded-full bg-primary/30 animate-ping-slow" />
            )}
            
            {/* Marker */}
            <div className={cn(
              "rider-marker",
              isCurrentUser ? "bg-primary border-white" : "bg-secondary border-primary"
            )}>
              <span className="text-sm font-bold">
                {rider.name.charAt(0)}
              </span>
            </div>
            
            {/* Speed label */}
            <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap">
              <span className="px-2 py-0.5 bg-card/90 backdrop-blur text-xs rounded-full font-medium">
                {Math.round(rider.location.speed)} km/h
              </span>
            </div>
          </div>
        );
      })}

      {/* Destination marker */}
      <div className="absolute right-20 top-20 animate-bounce">
        <div className="w-8 h-8 bg-accent rounded-full flex items-center justify-center shadow-lg">
          <Navigation2 className="w-4 h-4 text-accent-foreground" />
        </div>
        <div className="absolute top-full left-1/2 -translate-x-1/2 w-2 h-4 bg-accent/60" 
          style={{ clipPath: 'polygon(50% 100%, 0 0, 100% 0)' }} 
        />
      </div>

      {/* Map controls */}
      <div className="absolute top-4 right-4 flex flex-col gap-2">
        <Button
          variant={followMode ? "glow" : "secondary"}
          size="icon"
          onClick={onToggleFollow}
          className="shadow-lg"
        >
          <Locate className="w-5 h-5" />
        </Button>
      </div>

      {/* Map legend */}
      <div className="absolute bottom-4 left-4 glass-card p-3">
        <div className="flex items-center gap-3 text-sm">
          <div className="flex items-center gap-1.5">
            <Users className="w-4 h-4 text-primary" />
            <span className="text-muted-foreground">{riders.length} riders</span>
          </div>
          <div className="w-px h-4 bg-border" />
          <div className="flex items-center gap-1.5">
            <Map className="w-4 h-4 text-accent" />
            <span className="text-muted-foreground">12.5 km to go</span>
          </div>
        </div>
      </div>

      {/* Center message */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="glass-card p-4 text-center opacity-80">
          <Map className="w-8 h-8 text-primary mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            Connect to Lovable Cloud for live map
          </p>
        </div>
      </div>
    </div>
  );
}
