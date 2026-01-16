import { cn } from "@/lib/utils";
import { 
  Sun, 
  Cloud, 
  CloudRain, 
  CloudLightning, 
  Snowflake, 
  CloudFog,
  Wind,
  Droplets
} from "lucide-react";
import type { WeatherData } from "@/types";

interface WeatherWidgetProps {
  weather: WeatherData;
  className?: string;
}

const weatherIcons = {
  clear: Sun,
  cloudy: Cloud,
  rain: CloudRain,
  storm: CloudLightning,
  snow: Snowflake,
  fog: CloudFog,
};

const weatherColors = {
  clear: "text-accent",
  cloudy: "text-muted-foreground",
  rain: "text-blue-400",
  storm: "text-warning",
  snow: "text-blue-200",
  fog: "text-muted-foreground",
};

export function WeatherWidget({ weather, className }: WeatherWidgetProps) {
  const WeatherIcon = weatherIcons[weather.condition];

  return (
    <div className={cn("glass-card p-3 flex items-center gap-3", className)}>
      <div className={cn(
        "w-10 h-10 rounded-lg bg-secondary flex items-center justify-center",
        weatherColors[weather.condition]
      )}>
        <WeatherIcon className="w-5 h-5" />
      </div>
      
      <div className="flex-1">
        <div className="flex items-baseline gap-1">
          <span className="text-xl font-display font-bold text-foreground">
            {weather.temp}°
          </span>
          <span className="text-xs text-muted-foreground capitalize">
            {weather.condition}
          </span>
        </div>
        
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Wind className="w-3 h-3" />
            {weather.windSpeed} km/h
          </span>
          <span className="flex items-center gap-1">
            <Droplets className="w-3 h-3" />
            {weather.humidity}%
          </span>
        </div>
      </div>
    </div>
  );
}
