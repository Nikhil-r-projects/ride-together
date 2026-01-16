import { cn } from "@/lib/utils";
import { Clock, MapPin, Route, Users, Fuel, Thermometer } from "lucide-react";
import type { WeatherData } from "@/types";

interface StatsBarProps {
  eta: string;
  distance: number;
  ridersOnline: number;
  totalRiders: number;
  weather?: WeatherData;
  fuelWarning?: boolean;
  className?: string;
}

export function StatsBar({ 
  eta, 
  distance, 
  ridersOnline, 
  totalRiders, 
  weather,
  fuelWarning,
  className 
}: StatsBarProps) {
  return (
    <div className={cn(
      "glass-card px-2 py-3 animate-fade-in",
      className
    )}>
      <div className="flex items-center justify-around">
        <StatItem 
          icon={<Clock className="w-4 h-4" />}
          label="ETA"
          value={eta}
        />
        <Divider />
        <StatItem 
          icon={<Route className="w-4 h-4" />}
          label="Distance"
          value={`${distance.toFixed(1)} km`}
        />
        <Divider />
        <StatItem 
          icon={<Users className="w-4 h-4" />}
          label="Online"
          value={`${ridersOnline}/${totalRiders}`}
          highlight={ridersOnline < totalRiders}
        />
        {weather && (
          <>
            <Divider />
            <StatItem 
              icon={<Thermometer className="w-4 h-4" />}
              label="Temp"
              value={`${weather.temp}°C`}
            />
          </>
        )}
        {fuelWarning && (
          <>
            <Divider />
            <StatItem 
              icon={<Fuel className="w-4 h-4" />}
              label="Fuel"
              value="Low"
              highlight
            />
          </>
        )}
      </div>
    </div>
  );
}

function Divider() {
  return <div className="w-px h-8 bg-border/50" />;
}

interface StatItemProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  highlight?: boolean;
}

function StatItem({ icon, label, value, highlight }: StatItemProps) {
  return (
    <div className="text-center px-2">
      <div className="flex items-center justify-center gap-1 text-muted-foreground mb-0.5">
        {icon}
        <span className="text-[10px] uppercase tracking-wider hidden sm:inline">{label}</span>
      </div>
      <span className={cn(
        "text-base sm:text-lg font-display font-semibold",
        highlight ? "text-warning" : "text-foreground"
      )}>
        {value}
      </span>
    </div>
  );
}
