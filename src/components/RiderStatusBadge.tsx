import { cn } from "@/lib/utils";
import {
  Battery,
  BatteryLow,
  BatteryMedium,
  BatteryFull,
  BatteryCharging,
  Wifi,
  WifiOff,
  Navigation,
  Pause,
  AlertTriangle
} from "lucide-react";

interface RiderStatusBadgeProps {
  type: 'battery' | 'connection' | 'speed' | 'status';
  value: number | boolean | string;
  className?: string;
}

export function RiderStatusBadge({ type, value, className }: RiderStatusBadgeProps) {
  if (type === 'battery') {
    const level = value as number;
    const Icon = level <= 15 ? BatteryLow 
      : level <= 50 ? BatteryMedium 
      : BatteryFull;
    
    return (
      <div className={cn(
        "flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium",
        level <= 15 && "bg-destructive/20 text-destructive",
        level > 15 && level <= 50 && "bg-warning/20 text-warning",
        level > 50 && "bg-success/20 text-success",
        className
      )}>
        <Icon className="w-3 h-3" />
        <span>{level}%</span>
      </div>
    );
  }

  if (type === 'connection') {
    const isOnline = value as boolean;
    return (
      <div className={cn(
        "flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium",
        isOnline ? "bg-success/20 text-success" : "bg-muted text-muted-foreground",
        className
      )}>
        {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
        <span>{isOnline ? 'Online' : 'Offline'}</span>
      </div>
    );
  }

  if (type === 'speed') {
    const speed = value as number;
    return (
      <div className={cn(
        "flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-primary/20 text-primary",
        className
      )}>
        <Navigation className="w-3 h-3" />
        <span>{speed} km/h</span>
      </div>
    );
  }

  if (type === 'status') {
    const status = value as string;
    const configs: Record<string, { icon: React.ReactNode; bg: string; text: string }> = {
      moving: { icon: <Navigation className="w-3 h-3" />, bg: 'bg-primary/20', text: 'text-primary' },
      stopped: { icon: <Pause className="w-3 h-3" />, bg: 'bg-muted', text: 'text-muted-foreground' },
      alert: { icon: <AlertTriangle className="w-3 h-3" />, bg: 'bg-destructive/20', text: 'text-destructive' }
    };
    const config = configs[status] || configs.stopped;

    return (
      <div className={cn(
        "flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium",
        config.bg,
        config.text,
        className
      )}>
        {config.icon}
        <span className="capitalize">{status}</span>
      </div>
    );
  }

  return null;
}

// Compact battery indicator
export function BatteryIndicator({
  level,
  isCharging = false,
  showLabel = true,
  size = 'sm',
  className
}: {
  level: number;
  isCharging?: boolean;
  showLabel?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const Icon = isCharging ? BatteryCharging
    : level <= 15 ? BatteryLow
    : level <= 50 ? BatteryMedium
    : BatteryFull;

  return (
    <div className={cn(
      "flex items-center gap-1",
      level <= 15 && "text-destructive",
      level > 15 && level <= 50 && "text-warning",
      level > 50 && "text-success",
      className
    )}>
      <Icon className={cn(size === 'sm' ? "w-4 h-4" : "w-5 h-5")} />
      {showLabel && (
        <span className={cn(
          "font-medium",
          size === 'sm' ? "text-xs" : "text-sm"
        )}>
          {level}%
        </span>
      )}
    </div>
  );
}

// Signal strength indicator
export function SignalIndicator({
  strength,
  showLabel = true,
  className
}: {
  strength: 'strong' | 'medium' | 'weak' | 'none';
  showLabel?: boolean;
  className?: string;
}) {
  const bars = { strong: 4, medium: 3, weak: 2, none: 0 };
  const barCount = bars[strength];

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <div className="flex items-end gap-0.5 h-4">
        {[1, 2, 3, 4].map(bar => (
          <div
            key={bar}
            className={cn(
              "w-1 rounded-full transition-colors",
              bar <= barCount ? "bg-foreground" : "bg-muted",
              bar === 1 && "h-1",
              bar === 2 && "h-2",
              bar === 3 && "h-3",
              bar === 4 && "h-4"
            )}
          />
        ))}
      </div>
      {showLabel && (
        <span className="text-xs text-muted-foreground capitalize">
          {strength}
        </span>
      )}
    </div>
  );
}
