import { cn } from "@/lib/utils";
import { Navigation } from "lucide-react";

interface CompassWidgetProps {
  heading: number;
  className?: string;
}

export function CompassWidget({ heading, className }: CompassWidgetProps) {
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const directionIndex = Math.round(heading / 45) % 8;
  const direction = directions[directionIndex];

  return (
    <div className={cn(
      "glass-card w-14 h-14 flex items-center justify-center relative",
      className
    )}>
      {/* Compass ring */}
      <div className="absolute inset-1 rounded-full border border-border/50">
        <div 
          className="absolute inset-0 flex items-center justify-center transition-transform duration-300"
          style={{ transform: `rotate(${-heading}deg)` }}
        >
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1 h-2 bg-primary rounded-full" />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1 h-1.5 bg-muted-foreground rounded-full" />
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-1 bg-muted-foreground rounded-full" />
          <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1.5 h-1 bg-muted-foreground rounded-full" />
        </div>
      </div>

      {/* Center direction indicator */}
      <div className="relative z-10 flex flex-col items-center">
        <Navigation 
          className="w-4 h-4 text-primary" 
          style={{ transform: `rotate(${heading}deg)` }}
        />
        <span className="text-[10px] font-display font-bold text-foreground mt-0.5">
          {direction}
        </span>
      </div>
    </div>
  );
}
