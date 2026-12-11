import { useState } from "react";
import { X, ArrowUp, ArrowDown, Trash2, Plus, LocateFixed, Flag, MapPin } from "lucide-react";

export interface PlanStop { name: string; lat: number; lng: number }

interface Props {
  initial: PlanStop[];          // ordered: stop 1 … last = destination
  forGroup: boolean;
  onAddStop: (current: PlanStop[]) => void;
  onApply: (stops: PlanStop[]) => void;
  onClose: () => void;
}

/** Multi-stop trip: start → A → B → C, reorderable like Google Maps "Add stop". */
export function RoutePlanner({ initial, forGroup, onAddStop, onApply, onClose }: Props) {
  const [stops, setStops] = useState<PlanStop[]>(initial);
  const move = (i: number, d: number) => setStops(s => {
    const j = i + d;
    if (j < 0 || j >= s.length) return s;
    const n = [...s]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm flex flex-col animate-fade-in" role="dialog" aria-label="Plan the route">
      <div className="safe-area-top flex items-center justify-between px-4 py-3 border-b border-border/50">
        <h2 className="font-display text-lg font-semibold">Plan the route</h2>
        <button onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center"><X className="w-5 h-5" /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2 max-w-lg w-full mx-auto">
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-secondary/40">
          <LocateFixed className="w-5 h-5 text-blue-500 shrink-0" />
          <p className="text-sm font-medium">Your location</p>
        </div>

        {stops.map((st, i) => {
          const last = i === stops.length - 1;
          return (
            <div key={`${st.lat},${st.lng},${i}`} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border bg-secondary/30">
              <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold bg-primary/20 text-primary">
                {last ? <Flag className="w-3.5 h-3.5" /> : String.fromCharCode(65 + i)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{st.name}</p>
                <p className="text-[10px] text-muted-foreground">{last ? "Destination" : `Stop ${String.fromCharCode(65 + i)}`}</p>
              </div>
              <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
              <button onClick={() => move(i, 1)} disabled={last} aria-label="Move down" className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
              <button onClick={() => setStops(s => s.filter((_, k) => k !== i))} aria-label="Remove" className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center text-destructive"><Trash2 className="w-4 h-4" /></button>
            </div>
          );
        })}

        {stops.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-6 flex flex-col items-center gap-2"><MapPin className="w-6 h-6" /> Add the places you'll ride to, in order.</p>
        )}

        <button onClick={() => onAddStop(stops)} className="w-full h-11 rounded-xl border border-dashed border-primary/60 text-primary text-sm font-semibold flex items-center justify-center gap-2">
          <Plus className="w-4 h-4" /> Add stop
        </button>
        <p className="text-[11px] text-muted-foreground">Use the arrows to change the order — the last place is where the ride ends.</p>
      </div>

      <div className="p-4 safe-area-bottom max-w-lg w-full mx-auto">
        <button onClick={() => onApply(stops)} disabled={!stops.length} className="w-full h-12 rounded-xl bg-primary text-primary-foreground font-bold disabled:opacity-50">
          {forGroup ? "Use this route for the whole crew" : "Use this route"}
        </button>
      </div>
    </div>
  );
}
