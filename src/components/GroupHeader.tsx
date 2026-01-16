import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Users, MapPin, Settings, Share2, ChevronDown } from "lucide-react";
import type { Group } from "@/types";

interface GroupHeaderProps {
  group: Group;
  onShareCode: () => void;
  onSettings: () => void;
  className?: string;
}

export function GroupHeader({ group, onShareCode, onSettings, className }: GroupHeaderProps) {
  return (
    <header className={cn(
      "glass-card px-4 py-3 flex items-center justify-between animate-slide-up",
      className
    )}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center">
          <Users className="w-5 h-5 text-primary-foreground" />
        </div>
        <div>
          <h1 className="font-display font-bold text-lg text-foreground">
            {group.name}
          </h1>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono text-primary">{group.code}</span>
            <span>•</span>
            <span>{group.riders.length} riders</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={onShareCode}>
          <Share2 className="w-5 h-5" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onSettings}>
          <Settings className="w-5 h-5" />
        </Button>
      </div>
    </header>
  );
}
