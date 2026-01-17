import { cn } from "@/lib/utils";
import {
  ArrowUp,
  ArrowLeft,
  ArrowRight,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  RotateCcw,
  Navigation,
  Flag
} from "lucide-react";

interface TurnInstruction {
  id: string;
  type: 'straight' | 'left' | 'right' | 'slight-left' | 'slight-right' | 'u-turn' | 'destination';
  instruction: string;
  distance: string;
  isNext: boolean;
}

interface TurnByTurnProps {
  instructions: TurnInstruction[];
  currentInstruction: TurnInstruction | null;
  distanceToTurn: string;
  className?: string;
}

const turnIcons = {
  'straight': ArrowUp,
  'left': ArrowLeft,
  'right': ArrowRight,
  'slight-left': ArrowUpLeft,
  'slight-right': ArrowUpRight,
  'u-turn': RotateCcw,
  'destination': Flag
};

export function TurnByTurn({
  instructions,
  currentInstruction,
  distanceToTurn,
  className
}: TurnByTurnProps) {
  return (
    <div className={cn("space-y-3", className)}>
      {/* Current turn - big display */}
      {currentInstruction && (
        <CurrentTurnDisplay
          instruction={currentInstruction}
          distanceToTurn={distanceToTurn}
        />
      )}

      {/* Upcoming turns */}
      <div className="glass-card p-3 max-h-40 overflow-y-auto">
        <p className="text-xs text-muted-foreground mb-2">Upcoming</p>
        <div className="space-y-2">
          {instructions.slice(0, 5).map((instruction, index) => (
            <UpcomingTurn
              key={instruction.id}
              instruction={instruction}
              index={index}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function CurrentTurnDisplay({
  instruction,
  distanceToTurn
}: {
  instruction: TurnInstruction;
  distanceToTurn: string;
}) {
  const Icon = turnIcons[instruction.type] || Navigation;

  return (
    <div className="glass-card p-4 bg-primary/10 border border-primary/30">
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-xl bg-primary flex items-center justify-center shrink-0">
          <Icon className="w-8 h-8 text-primary-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-2xl font-bold text-primary">{distanceToTurn}</p>
          <p className="text-sm text-foreground truncate">
            {instruction.instruction}
          </p>
        </div>
      </div>
    </div>
  );
}

function UpcomingTurn({
  instruction,
  index
}: {
  instruction: TurnInstruction;
  index: number;
}) {
  const Icon = turnIcons[instruction.type] || Navigation;

  return (
    <div className="flex items-center gap-3 py-1">
      <div className={cn(
        "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
        index === 0 ? "bg-secondary" : "bg-secondary/50"
      )}>
        <Icon className={cn(
          "w-4 h-4",
          index === 0 ? "text-foreground" : "text-muted-foreground"
        )} />
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn(
          "text-sm truncate",
          index === 0 ? "text-foreground" : "text-muted-foreground"
        )}>
          {instruction.instruction}
        </p>
      </div>
      <span className="text-xs text-muted-foreground shrink-0">
        {instruction.distance}
      </span>
    </div>
  );
}

// Compact version for overlay
export function TurnByTurnCompact({
  currentInstruction,
  distanceToTurn,
  className
}: {
  currentInstruction: TurnInstruction | null;
  distanceToTurn: string;
  className?: string;
}) {
  if (!currentInstruction) return null;

  const Icon = turnIcons[currentInstruction.type] || Navigation;

  return (
    <div className={cn(
      "glass-card px-4 py-3 flex items-center gap-3",
      className
    )}>
      <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center shrink-0">
        <Icon className="w-6 h-6 text-primary-foreground" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-lg font-bold text-primary">{distanceToTurn}</p>
        <p className="text-xs text-muted-foreground truncate">
          {currentInstruction.instruction}
        </p>
      </div>
    </div>
  );
}
