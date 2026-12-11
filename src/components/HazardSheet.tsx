import { useEffect } from "react";
import { X } from "lucide-react";

export const HAZARDS = [
  { label: "Pothole", emoji: "🕳️" },
  { label: "Speed breaker", emoji: "〰️" },
  { label: "Police check", emoji: "🚓" },
  { label: "Accident", emoji: "💥" },
  { label: "Road work", emoji: "🚧" },
  { label: "Animal on road", emoji: "🐄" },
  { label: "Slippery road", emoji: "💧" },
  { label: "Bad road", emoji: "⚠️" },
] as const;

export function hazardEmoji(text: string): string {
  return HAZARDS.find(h => text.startsWith(h.label))?.emoji ?? "⚠️";
}

interface HazardSheetProps {
  onReport: (label: string) => void;
  onClose: () => void;
}

/** One-tap hazard report: drops a pin for the whole group at your position. Big buttons for gloves. */
export function HazardSheet({ onReport, onClose }: HazardSheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-md glass-card rounded-b-none p-4 pb-[max(16px,env(safe-area-inset-bottom))] animate-slide-up"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Report a hazard"
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="font-display font-semibold text-lg">Warn the group</h2>
            <p className="text-xs text-muted-foreground">Pins it on everyone's map at your location</p>
          </div>
          <button onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {HAZARDS.map(h => (
            <button
              key={h.label}
              onClick={() => onReport(h.label)}
              className="aspect-square rounded-2xl bg-secondary/70 border border-border flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
            >
              <span className="text-2xl" aria-hidden>{h.emoji}</span>
              <span className="text-[11px] font-medium leading-tight text-center px-1">{h.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
