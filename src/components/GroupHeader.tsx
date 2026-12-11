import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Users, MapPin, Settings, Share2, ChevronLeft, MoreVertical, Bell, UserRound } from "lucide-react";
import type { Group } from "@/types";

interface GroupHeaderProps {
  group: Group;
  onShareCode: () => void;
  onSettings: () => void;
  onBack?: () => void;
  onProfile?: () => void;
  onNotifications?: () => void;
  className?: string;
}

export function GroupHeader({ 
  group, 
  onShareCode, 
  onSettings, 
  onBack,
  onProfile,
  onNotifications,
  className 
}: GroupHeaderProps) {
  const ridersOnline = group.riders.filter(r => r.stats.isOnline).length;

  return (
    <header className={cn(
      "safe-area-top glass-card px-3 py-2 flex items-center gap-2 animate-slide-up z-50",
      className
    )}>
      {/* Back button */}
      {onProfile ? (
        <Button variant="ghost" size="icon" onClick={onProfile} className="shrink-0" aria-label="Profile and exit ride">
          <UserRound className="w-5 h-5" />
        </Button>
      ) : onBack && (
        <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label="Back to home">
          <ChevronLeft className="w-5 h-5" />
        </Button>
      )}

      {/* Group info */}
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0 shadow-lg shadow-primary/20">
          <Users className="w-4 h-4 text-primary-foreground" />
        </div>
        <div className="min-w-0">
          <h1 className="font-display font-bold text-sm text-foreground truncate">
            {group.name}
          </h1>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <button 
              onClick={onShareCode}
              className="font-mono text-primary hover:underline"
            >
              {group.code}
            </button>
            <span>•</span>
            <span className="flex items-center gap-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-success inline-block" />
              {ridersOnline}/{group.riders.length}
            </span>
          </div>
        </div>
      </div>

      {/* Destination preview */}
      {group.destination && (
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-secondary/50 rounded-lg max-w-[200px]">
          <MapPin className="w-3.5 h-3.5 text-accent shrink-0" />
          <span className="text-xs text-muted-foreground truncate">
            {group.destination.address}
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {onNotifications && (
          <Button variant="ghost" size="icon" onClick={onNotifications} className="relative" aria-label="Notifications">
            <Bell className="w-4 h-4" />
            <span className="absolute top-1 right-1 w-2 h-2 bg-destructive rounded-full" />
          </Button>
        )}
        <Button variant="ghost" size="icon" onClick={onShareCode} aria-label="Share ride code">
          <Share2 className="w-4 h-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onSettings} aria-label="Settings">
          <MoreVertical className="w-4 h-4" />
        </Button>
      </div>
    </header>
  );
}
