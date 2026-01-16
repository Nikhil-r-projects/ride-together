import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { 
  Plus, 
  Minus, 
  Locate, 
  Layers, 
  Route,
  Users
} from "lucide-react";

interface MapControlsProps {
  followMode: boolean;
  onToggleFollow: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleMapType: () => void;
  onToggleRoute: () => void;
  onFocusGroup: () => void;
  showRoute: boolean;
  className?: string;
}

export function MapControls({
  followMode,
  onToggleFollow,
  onZoomIn,
  onZoomOut,
  onToggleMapType,
  onToggleRoute,
  onFocusGroup,
  showRoute,
  className
}: MapControlsProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {/* Follow mode */}
      <Button
        variant={followMode ? "glow" : "secondary"}
        size="icon"
        onClick={onToggleFollow}
        className="shadow-lg"
      >
        <Locate className="w-5 h-5" />
      </Button>

      {/* Focus on group */}
      <Button
        variant="secondary"
        size="icon"
        onClick={onFocusGroup}
        className="shadow-lg"
      >
        <Users className="w-5 h-5" />
      </Button>

      {/* Zoom controls */}
      <div className="glass-card flex flex-col rounded-xl overflow-hidden">
        <Button
          variant="ghost"
          size="icon"
          onClick={onZoomIn}
          className="rounded-none"
        >
          <Plus className="w-4 h-4" />
        </Button>
        <div className="h-px bg-border" />
        <Button
          variant="ghost"
          size="icon"
          onClick={onZoomOut}
          className="rounded-none"
        >
          <Minus className="w-4 h-4" />
        </Button>
      </div>

      {/* Map layers */}
      <Button
        variant="secondary"
        size="icon"
        onClick={onToggleMapType}
        className="shadow-lg"
      >
        <Layers className="w-5 h-5" />
      </Button>

      {/* Toggle route */}
      <Button
        variant={showRoute ? "glow" : "secondary"}
        size="icon"
        onClick={onToggleRoute}
        className="shadow-lg"
      >
        <Route className="w-5 h-5" />
      </Button>
    </div>
  );
}
