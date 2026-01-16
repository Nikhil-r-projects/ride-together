import { cn } from "@/lib/utils";
import { Clock, MapPin, Route, Users } from "lucide-react";

interface StatsBarProps {
  eta: string;
  distance: number;
  ridersOnline: number;
  totalRiders: number;
  className?: string;
}

export function StatsBar({ eta, distance, ridersOnline, totalRiders, className }: StatsBarProps) {
  return (
    <div className={cn(
      "glass-card px-4 py-3 flex items-center justify-around animate-fade-in",
      className
    )}>
      <StatItem 
        icon={<Clock className="w-4 h-4" />}
        label="ETA"
        value={eta}
      />
      <div className="w-px h-8 bg-border" />
      <StatItem 
        icon={<Route className="w-4 h-4" />}
        label="Distance"
        value={`${distance.toFixed(1)} km`}
      />
      <div className="w-px h-8 bg-border" />
      <StatItem 
        icon={<Users className="w-4 h-4" />}
        label="Online"
        value={`${ridersOnline}/${totalRiders}`}
        highlight={ridersOnline < totalRiders}
      />
    </div>
  );
}

interface StatItemProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  highlight?: boolean;
}

function StatItem({ icon, label, value, highlight }: StatItemProps) {
  return (
    <div className="text-center">
      <div className="flex items-center justify-center gap-1.5 text-muted-foreground mb-1">
        {icon}
        <span className="text-xs uppercase tracking-wider">{label}</span>
      </div>
      <span className={cn(
        "stat-value",
        highlight ? "text-warning" : "text-foreground"
      )}>
        {value}
      </span>
    </div>
  );
}
