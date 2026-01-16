import { cn } from "@/lib/utils";
import { Gauge } from "lucide-react";

interface SpeedDisplayProps {
  speed: number;
  speedLimit?: number;
  className?: string;
}

export function SpeedDisplay({ speed, speedLimit = 80, className }: SpeedDisplayProps) {
  const isOverLimit = speed > speedLimit;
  const speedPercentage = Math.min((speed / speedLimit) * 100, 150);
  
  return (
    <div className={cn("glass-card p-6 text-center animate-fade-in", className)}>
      <div className="flex items-center justify-center gap-2 mb-2">
        <Gauge className="w-5 h-5 text-primary" />
        <span className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
          Current Speed
        </span>
      </div>
      
      <div className="relative">
        <span 
          className={cn(
            "speed-display transition-colors duration-300",
            isOverLimit ? "text-destructive" : "text-gradient"
          )}
        >
          {Math.round(speed)}
        </span>
        <span className="text-2xl font-display text-muted-foreground ml-2">km/h</span>
        
        {isOverLimit && (
          <div className="absolute -right-2 -top-2 w-4 h-4 bg-destructive rounded-full animate-ping-slow" />
        )}
      </div>
      
      {/* Speed bar indicator */}
      <div className="mt-4 h-2 bg-secondary rounded-full overflow-hidden">
        <div 
          className={cn(
            "h-full rounded-full transition-all duration-500",
            isOverLimit 
              ? "bg-gradient-to-r from-destructive to-red-400" 
              : "bg-gradient-to-r from-primary to-accent"
          )}
          style={{ width: `${Math.min(speedPercentage, 100)}%` }}
        />
      </div>
      
      <div className="flex justify-between mt-2 text-xs text-muted-foreground">
        <span>0</span>
        <span className="text-primary">{speedLimit} limit</span>
        <span>{speedLimit + 20}+</span>
      </div>
    </div>
  );
}
