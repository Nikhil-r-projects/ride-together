import { cn } from "@/lib/utils";
import { MapPin, Battery, Navigation, Clock } from "lucide-react";
import type { Rider } from "@/types";

interface RiderCardProps {
  rider: Rider;
  isLeader?: boolean;
  isCurrentUser?: boolean;
  onClick?: () => void;
}

export function RiderCard({ rider, isLeader, isCurrentUser, onClick }: RiderCardProps) {
  const batteryColor = rider.stats.batteryLevel > 50 
    ? "text-success" 
    : rider.stats.batteryLevel > 20 
      ? "text-warning" 
      : "text-destructive";

  return (
    <div 
      className={cn(
        "glass-card p-4 cursor-pointer transition-all duration-300 hover:scale-[1.02] animate-fade-in",
        isCurrentUser && "ring-2 ring-primary",
        isLeader && "border-l-4 border-l-accent"
      )}
      onClick={onClick}
    >
      <div className="flex items-center gap-3">
        {/* Avatar */}
        <div className="relative">
          <div className={cn(
            "w-12 h-12 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center text-primary-foreground font-display font-bold text-lg",
            !rider.stats.isOnline && "opacity-50"
          )}>
            {rider.name.charAt(0).toUpperCase()}
          </div>
          <div className={cn(
            "absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-card",
            rider.stats.isOnline ? "status-online" : "status-offline"
          )} />
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-display font-semibold text-foreground truncate">
              {rider.name}
            </h3>
            {isLeader && (
              <span className="px-2 py-0.5 bg-accent/20 text-accent text-xs rounded-full font-medium">
                LEADER
              </span>
            )}
            {isCurrentUser && (
              <span className="px-2 py-0.5 bg-primary/20 text-primary text-xs rounded-full font-medium">
                YOU
              </span>
            )}
          </div>
          
          <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <Navigation className="w-3 h-3 text-primary" />
              <span className="font-medium text-foreground">{Math.round(rider.location.speed)}</span>
              <span>km/h</span>
            </div>
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>{rider.stats.eta}</span>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            <Battery className={cn("w-4 h-4", batteryColor)} />
            <span className={cn("text-sm font-medium", batteryColor)}>
              {rider.stats.batteryLevel}%
            </span>
          </div>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="w-3 h-3" />
            <span>{rider.stats.distanceToDest.toFixed(1)} km</span>
          </div>
        </div>
      </div>
    </div>
  );
}
