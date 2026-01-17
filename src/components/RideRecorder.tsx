import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Play,
  Pause,
  Square,
  Clock,
  Route,
  Gauge,
  TrendingUp,
  MapPin,
  ChevronUp,
  Camera
} from "lucide-react";

interface RideStats {
  duration: number; // seconds
  distance: number; // km
  avgSpeed: number; // km/h
  maxSpeed: number; // km/h
  elevation: number; // meters gained
  waypoints: number;
}

interface RideRecorderProps {
  isRecording: boolean;
  isPaused: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onTakePhoto: () => void;
  currentSpeed: number;
  className?: string;
}

export function RideRecorder({
  isRecording,
  isPaused,
  onStart,
  onPause,
  onResume,
  onStop,
  onTakePhoto,
  currentSpeed,
  className
}: RideRecorderProps) {
  const [stats, setStats] = useState<RideStats>({
    duration: 0,
    distance: 0,
    avgSpeed: 0,
    maxSpeed: 0,
    elevation: 0,
    waypoints: 0
  });
  const [expanded, setExpanded] = useState(false);

  // Simulate stats update
  useEffect(() => {
    if (!isRecording || isPaused) return;

    const interval = setInterval(() => {
      setStats(prev => ({
        ...prev,
        duration: prev.duration + 1,
        distance: prev.distance + (currentSpeed / 3600),
        avgSpeed: prev.duration > 0 
          ? (prev.distance / (prev.duration / 3600)) || currentSpeed 
          : currentSpeed,
        maxSpeed: Math.max(prev.maxSpeed, currentSpeed),
        elevation: prev.elevation + (Math.random() > 0.8 ? Math.random() * 2 : 0)
      }));
    }, 1000);

    return () => clearInterval(interval);
  }, [isRecording, isPaused, currentSpeed]);

  const formatDuration = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!isRecording) {
    return (
      <Button
        variant="glow"
        size="lg"
        onClick={onStart}
        className={cn("gap-2", className)}
      >
        <Play className="w-5 h-5" />
        Start Recording
      </Button>
    );
  }

  return (
    <div className={cn(
      "glass-card overflow-hidden transition-all duration-300",
      expanded ? "p-4" : "p-3",
      className
    )}>
      {/* Header with timer */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={cn(
            "w-3 h-3 rounded-full",
            isPaused ? "bg-warning animate-pulse" : "bg-destructive animate-pulse"
          )} />
          <div className="font-mono text-xl font-bold">
            {formatDuration(stats.duration)}
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={onTakePhoto}>
            <Camera className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronUp className={cn(
              "w-4 h-4 transition-transform",
              expanded ? "" : "rotate-180"
            )} />
          </Button>
        </div>
      </div>

      {/* Expanded stats */}
      {expanded && (
        <div className="mt-4 grid grid-cols-2 gap-3 animate-fade-in">
          <StatItem
            icon={<Route className="w-4 h-4" />}
            label="Distance"
            value={`${stats.distance.toFixed(1)} km`}
          />
          <StatItem
            icon={<Gauge className="w-4 h-4" />}
            label="Avg Speed"
            value={`${Math.round(stats.avgSpeed)} km/h`}
          />
          <StatItem
            icon={<TrendingUp className="w-4 h-4" />}
            label="Max Speed"
            value={`${Math.round(stats.maxSpeed)} km/h`}
          />
          <StatItem
            icon={<MapPin className="w-4 h-4" />}
            label="Elevation"
            value={`+${Math.round(stats.elevation)} m`}
          />
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center justify-center gap-4 mt-4">
        {isPaused ? (
          <Button variant="glow" size="lg" onClick={onResume} className="gap-2">
            <Play className="w-5 h-5" />
            Resume
          </Button>
        ) : (
          <Button variant="secondary" size="lg" onClick={onPause} className="gap-2">
            <Pause className="w-5 h-5" />
            Pause
          </Button>
        )}
        <Button 
          variant="destructive" 
          size="icon"
          onClick={onStop}
          className="w-12 h-12 rounded-full"
        >
          <Square className="w-5 h-5" />
        </Button>
      </div>
    </div>
  );
}

function StatItem({
  icon,
  label,
  value
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2 bg-secondary/50 rounded-lg p-2">
      <div className="text-muted-foreground">{icon}</div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-semibold">{value}</p>
      </div>
    </div>
  );
}
