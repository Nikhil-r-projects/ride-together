import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Hand, ShieldAlert, Phone } from "lucide-react";
import { useState, useRef, useEffect } from "react";

interface AlertButtonProps {
  type: 'sos' | 'wait' | 'call';
  onAlert: () => void;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function AlertButton({ type, onAlert, className, size = 'md' }: AlertButtonProps) {
  const [isPressed, setIsPressed] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const [hint, setHint] = useState(false);
  const progressRef = useRef(0);

  const handleStart = (e?: React.PointerEvent) => {
    if (type === 'sos') {
      if (intervalRef.current) return; // already holding
      try { e?.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      setIsPressed(true);
      setHint(false);
      progressRef.current = 0;
      intervalRef.current = setInterval(() => {
        progressRef.current += 4;
        setHoldProgress(progressRef.current);
        if (progressRef.current >= 100) {
          if (intervalRef.current) clearInterval(intervalRef.current);
          intervalRef.current = null;
          navigator.vibrate?.(200);
          onAlert();
          setIsPressed(false);
          setHoldProgress(0);
        }
      }, 40);
    } else {
      onAlert();
    }
  };

  const handleEnd = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
      // released early: explain that SOS needs a hold (stops accidental alerts)
      if (progressRef.current < 100) {
        setHint(true);
        setTimeout(() => setHint(false), 1800);
      }
    }
    setIsPressed(false);
    setHoldProgress(0);
  };

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const sizeClasses = {
    sm: 'w-12 h-12',
    md: 'w-16 h-16',
    lg: 'w-20 h-20'
  };

  const iconSizes = {
    sm: 'w-5 h-5',
    md: 'w-7 h-7',
    lg: 'w-10 h-10'
  };

  if (type === 'sos') {
    return (
      <div className={cn("relative flex flex-col items-center", className)}>
        <button
          onPointerDown={handleStart}
          onPointerUp={handleEnd}
          onPointerCancel={handleEnd}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="SOS — hold for 1 second"
          style={{ touchAction: 'none' }}
          className={cn(
            "relative rounded-full flex items-center justify-center transition-all duration-200",
            "bg-gradient-to-br from-destructive to-red-700",
            "shadow-lg shadow-destructive/40",
            "active:scale-95",
            sizeClasses[size]
          )}
        >
          {/* Progress ring */}
          <svg className="absolute inset-0 w-full h-full -rotate-90">
            <circle
              cx="50%"
              cy="50%"
              r="45%"
              fill="none"
              stroke="rgba(255,255,255,0.3)"
              strokeWidth="3"
            />
            <circle
              cx="50%"
              cy="50%"
              r="45%"
              fill="none"
              stroke="white"
              strokeWidth="3"
              strokeDasharray={`${2 * Math.PI * 45}`}
              strokeDashoffset={`${2 * Math.PI * 45 * (1 - holdProgress / 100)}`}
              strokeLinecap="round"
              className="transition-all duration-100"
            />
          </svg>
          
          <ShieldAlert className={cn("text-white relative z-10", iconSizes[size])} />
          
          {/* Pulse effect when pressed */}
          {isPressed && (
            <>
              <div className="absolute inset-0 rounded-full bg-destructive animate-ping opacity-50" />
              <div className="absolute inset-0 rounded-full border-2 border-white/50 animate-ping" />
            </>
          )}
        </button>
        <span className="text-[10px] text-muted-foreground uppercase tracking-wider mt-2">
          {isPressed ? 'Hold…' : hint ? 'Hold 1s' : 'SOS'}
        </span>
      </div>
    );
  }

  if (type === 'call') {
    return (
      <div className={cn("relative flex flex-col items-center", className)}>
        <button
          onClick={onAlert}
          className={cn(
            "rounded-full flex items-center justify-center transition-all duration-200",
            "bg-success/20 border-2 border-success text-success",
            "hover:bg-success hover:text-success-foreground",
            "active:scale-95",
            sizeClasses[size]
          )}
        >
          <Phone className={iconSizes[size]} />
        </button>
        <span className="text-[10px] text-muted-foreground uppercase tracking-wider mt-2">
          Call
        </span>
      </div>
    );
  }

  return (
    <div className={cn("relative flex flex-col items-center", className)}>
      <button
        onClick={onAlert}
        className={cn(
          "rounded-full flex items-center justify-center transition-all duration-200",
          "bg-warning/20 border-2 border-warning text-warning",
          "hover:bg-warning hover:text-warning-foreground",
          "active:scale-95",
          sizeClasses[size]
        )}
      >
        <Hand className={iconSizes[size]} />
      </button>
      <span className="text-[10px] text-muted-foreground uppercase tracking-wider mt-2">
        Wait
      </span>
    </div>
  );
}
