import { cn } from "@/lib/utils";
import { Gauge, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { useState, useEffect } from "react";

interface SpeedDisplayProps {
  speed: number;
  speedLimit?: number;
  className?: string;
}

export function SpeedDisplay({ speed, speedLimit = 80, className }: SpeedDisplayProps) {
  const isOverLimit = speed > speedLimit;
  const speedPercentage = Math.min((speed / speedLimit) * 100, 150);
  const [prevSpeed, setPrevSpeed] = useState(speed);
  const [trend, setTrend] = useState<'up' | 'down' | 'stable'>('stable');

  useEffect(() => {
    if (speed > prevSpeed + 2) {
      setTrend('up');
    } else if (speed < prevSpeed - 2) {
      setTrend('down');
    } else {
      setTrend('stable');
    }
    setPrevSpeed(speed);
  }, [speed]);
  
  return (
    <div className={cn(
      "glass-card p-4 animate-fade-in backdrop-blur-xl",
      isOverLimit && "ring-2 ring-destructive/50",
      className
    )}>
      <div className="flex items-start gap-4">
        {/* Main speed display */}
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <Gauge className={cn(
              "w-4 h-4 transition-colors",
              isOverLimit ? "text-destructive" : "text-primary"
            )} />
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Speed
            </span>
          </div>
          
          <div className="flex items-baseline gap-1">
            <span 
              className={cn(
                "text-5xl font-display font-bold tracking-tighter transition-colors duration-300",
                isOverLimit ? "text-destructive" : "text-gradient"
              )}
            >
              {Math.round(speed)}
            </span>
            <span className="text-lg font-display text-muted-foreground">km/h</span>
            
            {/* Trend indicator */}
            <div className="ml-2">
              {trend === 'up' && <TrendingUp className="w-4 h-4 text-success" />}
              {trend === 'down' && <TrendingDown className="w-4 h-4 text-warning" />}
              {trend === 'stable' && <Minus className="w-4 h-4 text-muted-foreground" />}
            </div>
          </div>
        </div>

        {/* Speed limit badge */}
        <div className={cn(
          "px-3 py-2 rounded-lg text-center transition-colors",
          isOverLimit ? "bg-destructive/20" : "bg-secondary"
        )}>
          <span className="text-xs text-muted-foreground block">Limit</span>
          <span className={cn(
            "text-lg font-display font-bold",
            isOverLimit ? "text-destructive" : "text-foreground"
          )}>
            {speedLimit}
          </span>
        </div>
      </div>
      
      {/* Speed bar indicator */}
      <div className="mt-3 h-1.5 bg-secondary rounded-full overflow-hidden">
        <div 
          className={cn(
            "h-full rounded-full transition-all duration-500 relative",
            isOverLimit 
              ? "bg-gradient-to-r from-destructive to-red-400" 
              : "bg-gradient-to-r from-primary to-accent"
          )}
          style={{ width: `${Math.min(speedPercentage, 100)}%` }}
        >
          {isOverLimit && (
            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 bg-destructive rounded-full animate-ping" />
          )}
        </div>
      </div>
      
      {/* Over limit warning */}
      {isOverLimit && (
        <div className="mt-2 text-xs text-destructive font-medium animate-pulse">
          ⚠️ Over speed limit by {Math.round(speed - speedLimit)} km/h
        </div>
      )}
    </div>
  );
}
