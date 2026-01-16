import { cn } from "@/lib/utils";
import { MapPin, Battery, Navigation, Clock, Signal, Fuel, Phone, ChevronRight } from "lucide-react";
import type { Rider } from "@/types";

interface RiderCardProps {
  rider: Rider;
  isLeader?: boolean;
  isCurrentUser?: boolean;
  onClick?: () => void;
  compact?: boolean;
}

export function RiderCard({ rider, isLeader, isCurrentUser, onClick, compact = false }: RiderCardProps) {
  const batteryColor = rider.stats.batteryLevel > 50 
    ? "text-success" 
    : rider.stats.batteryLevel > 20 
      ? "text-warning" 
      : "text-destructive";

  const getBatteryIcon = () => {
    if (rider.stats.batteryLevel > 75) return "▓▓▓▓";
    if (rider.stats.batteryLevel > 50) return "▓▓▓░";
    if (rider.stats.batteryLevel > 25) return "▓▓░░";
    return "▓░░░";
  };

  if (compact) {
    return (
      <button
        className={cn(
          "flex items-center gap-2 p-2 rounded-lg transition-all duration-200 hover:bg-secondary/50",
          isCurrentUser && "bg-primary/10",
          !rider.stats.isOnline && "opacity-50"
        )}
        onClick={onClick}
      >
        <div className="relative">
          <div className={cn(
            "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold",
            isCurrentUser 
              ? "bg-gradient-to-br from-primary to-accent text-primary-foreground"
              : "bg-secondary text-foreground"
          )}>
            {rider.name.charAt(0)}
          </div>
          <div className={cn(
            "absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-card",
            rider.stats.isOnline ? "bg-success" : "bg-muted-foreground"
          )} />
        </div>
        <span className="text-sm font-medium truncate max-w-[60px]">{rider.name}</span>
        <span className="text-xs text-muted-foreground ml-auto">{Math.round(rider.location.speed)} km/h</span>
      </button>
    );
  }

  return (
    <div 
      className={cn(
        "glass-card p-4 cursor-pointer transition-all duration-300 hover:scale-[1.01] active:scale-[0.99] animate-fade-in",
        isCurrentUser && "ring-2 ring-primary/50 bg-primary/5",
        isLeader && "border-l-4 border-l-accent",
        !rider.stats.isOnline && "opacity-60"
      )}
      onClick={onClick}
    >
      <div className="flex items-center gap-3">
        {/* Avatar */}
        <div className="relative flex-shrink-0">
          <div className={cn(
            "w-12 h-12 rounded-full flex items-center justify-center font-display font-bold text-lg",
            isCurrentUser 
              ? "bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-lg shadow-primary/30"
              : rider.stats.isOnline
                ? "bg-secondary text-foreground"
                : "bg-muted text-muted-foreground"
          )}>
            {rider.name.charAt(0).toUpperCase()}
          </div>
          <div className={cn(
            "absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-card flex items-center justify-center",
            rider.stats.isOnline ? "bg-success" : "bg-muted-foreground"
          )}>
            {rider.stats.isOnline ? (
              <Signal className="w-2 h-2 text-success-foreground" />
            ) : (
              <span className="text-[8px] text-muted-foreground">•</span>
            )}
          </div>
          
          {/* Speaking indicator */}
          {rider.isSpeaking && (
            <div className="absolute inset-0 rounded-full border-2 border-success animate-ping" />
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-display font-semibold text-foreground truncate">
              {rider.name}
            </h3>
            {isLeader && (
              <span className="px-2 py-0.5 bg-accent/20 text-accent text-[10px] rounded-full font-medium uppercase tracking-wider">
                Leader
              </span>
            )}
            {isCurrentUser && (
              <span className="px-2 py-0.5 bg-primary/20 text-primary text-[10px] rounded-full font-medium uppercase tracking-wider">
                You
              </span>
            )}
          </div>
          
          <div className="flex items-center gap-3 mt-1.5 text-sm">
            <div className="flex items-center gap-1">
              <Navigation className={cn(
                "w-3.5 h-3.5",
                rider.location.speed > 0 ? "text-primary" : "text-muted-foreground"
              )} />
              <span className={cn(
                "font-medium font-mono",
                rider.location.speed > 0 ? "text-foreground" : "text-muted-foreground"
              )}>
                {Math.round(rider.location.speed)}
              </span>
              <span className="text-muted-foreground text-xs">km/h</span>
            </div>
            <div className="w-px h-3 bg-border" />
            <div className="flex items-center gap-1 text-muted-foreground">
              <Clock className="w-3.5 h-3.5" />
              <span className="text-xs">{rider.stats.eta}</span>
            </div>
          </div>
        </div>

        {/* Stats column */}
        <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
          <div className="flex items-center gap-1">
            <Battery className={cn("w-4 h-4", batteryColor)} />
            <span className={cn("text-xs font-mono", batteryColor)}>
              {rider.stats.batteryLevel}%
            </span>
          </div>
          <div className="flex items-center gap-1 text-muted-foreground">
            <MapPin className="w-3.5 h-3.5" />
            <span className="text-xs font-mono">{rider.stats.distanceToDest.toFixed(1)}km</span>
          </div>
        </div>

        <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
      </div>
    </div>
  );
}
