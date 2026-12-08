import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { 
  Fuel, 
  Coffee, 
  CircleDot,
  Square, 
  Share2, 
  Navigation2,
  Plus,
  MapPin
} from "lucide-react";

interface QuickActionsProps {
  onFindGas: () => void;
  onFindRest: () => void;
  /** start / finish recording the ride */
  onTakePhoto: () => void;
  recording?: boolean;
  onShareLocation: () => void;
  onAddWaypoint: () => void;
  onNavigate: () => void;
  className?: string;
}

export function QuickActions({
  onFindGas,
  onFindRest,
  onTakePhoto,
  recording = false,
  onShareLocation,
  onAddWaypoint,
  onNavigate,
  className
}: QuickActionsProps) {
  return (
    <div className={cn("flex gap-1.5 sm:gap-2 overflow-x-auto pb-2 scrollbar-hide -mx-1 px-1", className)}>
      <QuickActionButton
        icon={<Navigation2 className="w-4 h-4" />}
        label="Navigate"
        onClick={onNavigate}
        variant="primary"
      />
      <QuickActionButton
        icon={<Fuel className="w-4 h-4" />}
        label="Gas"
        onClick={onFindGas}
      />
      <QuickActionButton
        icon={<Coffee className="w-4 h-4" />}
        label="Rest"
        onClick={onFindRest}
      />
      <QuickActionButton
        icon={recording ? <Square className="w-4 h-4" /> : <CircleDot className="w-4 h-4" />}
        label={recording ? "Finish" : "Record"}
        onClick={onTakePhoto}
      />
      <QuickActionButton
        icon={<Share2 className="w-4 h-4" />}
        label="Share"
        onClick={onShareLocation}
      />
      <QuickActionButton
        icon={<Plus className="w-4 h-4" />}
        label="Waypoint"
        onClick={onAddWaypoint}
      />
    </div>
  );
}

interface QuickActionButtonProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  variant?: 'default' | 'primary';
}

function QuickActionButton({ icon, label, onClick, variant = 'default' }: QuickActionButtonProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-0.5 sm:gap-1 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl transition-all duration-200 shrink-0 active:scale-95 touch-manipulation min-w-[56px] sm:min-w-[64px]",
        variant === 'primary' 
          ? "bg-primary text-primary-foreground shadow-lg shadow-primary/30" 
          : "bg-secondary/80 text-foreground hover:bg-secondary"
      )}
    >
      {icon}
      <span className="text-[10px] sm:text-xs font-medium">{label}</span>
    </button>
  );
}
