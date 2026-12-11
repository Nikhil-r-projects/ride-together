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
      "glass-card p-2.5 animate-fade-in backdrop-blur-xl relative",
      isOverLimit && "ring-2 ring-destructive/50",
      className
    )}>
      {/* Speed-limit roundel, like a road sign */}
      <div
        className={cn(
          "absolute top-1.5 right-1.5 w-7 h-7 rounded-full border-[3px] bg-white flex items-center justify-center text-[11px] font-bold text-black",
          isOverLimit ? "border-destructive animate-pulse" : "border-red-500"
        )}
        aria-label={`Speed limit ${speedLimit}`}
      >
        {speedLimit}
      </div>
      <div className="flex items-center gap-1 text-muted-foreground">
        <Gauge className={cn("w-3.5 h-3.5", isOverLimit ? "text-destructive" : "text-primary")} />
        {trend === 'up' && <TrendingUp className="w-3 h-3 text-success" />}
        {trend === 'down' && <TrendingDown className="w-3 h-3 text-warning" />}
        {trend === 'stable' && <Minus className="w-3 h-3" />}
      </div>
      <div className="mt-0.5 leading-none">
        <span
          className={cn(
            "text-4xl font-display font-bold tracking-tighter tabular-nums transition-colors duration-300",
            isOverLimit ? "text-destructive" : "text-gradient"
          )}
        >
          {Math.round(speed)}
        </span>
        <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground mt-0.5">km/h</span>
      </div>

      {/* Speed bar indicator */}
      <div className="mt-2 h-1 bg-secondary rounded-full overflow-hidden">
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
        <div className="mt-1 text-[10px] text-destructive font-semibold animate-pulse">
          +{Math.round(speed - speedLimit)} over
        </div>
      )}
    </div>
  );
}
