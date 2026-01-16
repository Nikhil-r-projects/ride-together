import { useState } from "react";
import { cn } from "@/lib/utils";
import { ChevronUp, ChevronDown } from "lucide-react";

interface BottomSheetProps {
  children: React.ReactNode;
  header: React.ReactNode;
  className?: string;
  defaultExpanded?: boolean;
}

export function BottomSheet({ 
  children, 
  header, 
  className,
  defaultExpanded = false 
}: BottomSheetProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [isDragging, setIsDragging] = useState(false);
  const [startY, setStartY] = useState(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsDragging(true);
    setStartY(e.touches[0].clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isDragging) return;
    const endY = e.changedTouches[0].clientY;
    const diff = startY - endY;
    
    if (Math.abs(diff) > 50) {
      setIsExpanded(diff > 0);
    }
    setIsDragging(false);
  };

  return (
    <div 
      className={cn(
        "fixed bottom-0 left-0 right-0 z-40 transition-transform duration-300 ease-out",
        isExpanded ? "translate-y-0" : "translate-y-[calc(100%-4rem)]",
        className
      )}
    >
      {/* Handle */}
      <div 
        className="flex justify-center py-2 cursor-grab active:cursor-grabbing"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="w-12 h-1.5 bg-muted-foreground/30 rounded-full" />
      </div>

      {/* Sheet content */}
      <div className="glass-card rounded-t-2xl overflow-hidden">
        {/* Header - always visible */}
        <div 
          className="flex items-center justify-between p-4 cursor-pointer"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          {header}
          {isExpanded ? (
            <ChevronDown className="w-5 h-5 text-muted-foreground" />
          ) : (
            <ChevronUp className="w-5 h-5 text-muted-foreground" />
          )}
        </div>

        {/* Expandable content */}
        <div className={cn(
          "overflow-hidden transition-all duration-300",
          isExpanded ? "max-h-[60vh] opacity-100" : "max-h-0 opacity-0"
        )}>
          <div className="border-t border-border/50 overflow-y-auto max-h-[calc(60vh-4rem)]">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
