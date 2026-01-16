import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AlertTriangle, Hand, ShieldAlert } from "lucide-react";
import { useState } from "react";

interface AlertButtonProps {
  type: 'sos' | 'wait';
  onAlert: () => void;
  className?: string;
}

export function AlertButton({ type, onAlert, className }: AlertButtonProps) {
  const [isPressed, setIsPressed] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);

  const handleMouseDown = () => {
    if (type === 'sos') {
      setIsPressed(true);
      let progress = 0;
      const interval = setInterval(() => {
        progress += 5;
        setHoldProgress(progress);
        if (progress >= 100) {
          clearInterval(interval);
          onAlert();
          setIsPressed(false);
          setHoldProgress(0);
        }
      }, 50);
      
      const cleanup = () => {
        clearInterval(interval);
        setIsPressed(false);
        setHoldProgress(0);
      };
      
      document.addEventListener('mouseup', cleanup, { once: true });
      document.addEventListener('touchend', cleanup, { once: true });
    } else {
      onAlert();
    }
  };

  if (type === 'sos') {
    return (
      <div className={cn("relative", className)}>
        <Button
          variant="sos"
          size="icon-xl"
          onMouseDown={handleMouseDown}
          onTouchStart={handleMouseDown}
          className="relative overflow-hidden"
        >
          {isPressed && (
            <div 
              className="absolute inset-0 bg-white/20 origin-bottom"
              style={{ 
                transform: `scaleY(${holdProgress / 100})`,
                transition: 'transform 50ms linear'
              }}
            />
          )}
          <ShieldAlert className="w-10 h-10 relative z-10" />
        </Button>
        <span className="block text-center mt-2 text-xs text-muted-foreground uppercase tracking-wider">
          {isPressed ? 'Hold to send SOS' : 'SOS'}
        </span>
        
        {/* Ripple effect */}
        {isPressed && (
          <>
            <div className="absolute inset-0 rounded-full border-2 border-destructive animate-ping" />
            <div className="absolute inset-0 rounded-full border-2 border-destructive/50 animate-ping delay-150" />
          </>
        )}
      </div>
    );
  }

  return (
    <div className={cn("relative", className)}>
      <Button
        variant="outline"
        size="icon-lg"
        onClick={handleMouseDown}
        className="border-warning text-warning hover:bg-warning hover:text-warning-foreground"
      >
        <Hand className="w-6 h-6" />
      </Button>
      <span className="block text-center mt-2 text-xs text-muted-foreground uppercase tracking-wider">
        Wait for me
      </span>
    </div>
  );
}
