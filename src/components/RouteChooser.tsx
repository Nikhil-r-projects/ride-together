import { X, Navigation, Route as RouteIcon, ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";

export interface RouteOption { distance: number; duration: number; via?: string; highwayKm?: number; tollKm?: number }

interface Props {
  routes: RouteOption[];
  selected: number;
  destinationName: string;
  avoidTolls: boolean;
  avoidHighways: boolean;
  loading: boolean;
  forGroup: boolean;
  onSelect: (i: number) => void;
  onToggleAvoid: (key: "avoidTolls" | "avoidHighways") => void;
  onEditStops: () => void;
  onStart: () => void;
  onClose: () => void;
}

const fmtTime = (s: number) => {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
const fmtKm = (m: number) => (m >= 10000 ? `${Math.round(m / 1000)} km` : `${(m / 1000).toFixed(1)} km`);

/** Google-Maps-style route choice: up to 3 roads with time & distance, plus avoid options. */
export function RouteChooser({ routes, selected, destinationName, avoidTolls, avoidHighways, loading, forGroup, onSelect, onToggleAvoid, onEditStops, onStart, onClose }: Props) {
  const fastest = routes.length ? routes.reduce((b, r, i) => (r.duration < routes[b].duration ? i : b), 0) : -1;
  const shortest = routes.length ? routes.reduce((b, r, i) => (r.distance < routes[b].distance ? i : b), 0) : -1;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 safe-area-bottom animate-slide-up" role="dialog" aria-label="Choose a route">
      <div className="mx-2 mb-2 glass-card p-4 shadow-2xl border border-border/60 max-h-[60vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Routes to</p>
            <p className="font-display text-lg font-bold truncate">{destinationName}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
        </div>

        <div className="mt-3 space-y-2">
          {!routes.length && <p className="text-sm text-muted-foreground py-3 text-center">{loading ? "Finding routes…" : "Waiting for your GPS to plan routes…"}</p>}
          {routes.map((r, i) => (
            <button
              key={i}
              onClick={() => onSelect(i)}
              className={cn(
                "w-full text-left rounded-xl border px-3 py-2.5 flex items-center gap-3 transition-colors",
                i === selected ? "border-primary bg-primary/10" : "border-border bg-secondary/40"
              )}
            >
              <RouteIcon className={cn("w-5 h-5 shrink-0", i === selected ? "text-primary" : "text-muted-foreground")} />
              <div className="flex-1 min-w-0">
                <p className="font-semibold">{fmtTime(r.duration)} <span className="text-muted-foreground font-normal">· {fmtKm(r.distance)}</span></p>
                <p className="text-[11px] text-muted-foreground">
                  {[i === fastest && "Fastest", i === shortest && i !== fastest && "Shortest", i !== fastest && `+${Math.round((r.duration - routes[fastest].duration) / 60)} min`,
                    (r.tollKm ?? 0) > 0.5 ? "may have tolls" : null, (r.highwayKm ?? 0) > 1 ? `${Math.round(r.highwayKm!)} km highway` : "mostly local roads"]
                    .filter(Boolean).join(" · ")}
                </p>
                {r.via && <p className="text-[11px] text-muted-foreground truncate">via {r.via}</p>}
              </div>
              {i === selected && <span className="text-[10px] font-bold text-primary">CHOSEN</span>}
            </button>
          ))}
          {routes.length === 1 && !loading && <p className="text-[11px] text-muted-foreground">Only one sensible road found{forGroup ? "" : ""}. Add stops to shape a different route.</p>}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {(["avoidTolls", "avoidHighways"] as const).map(k => {
            const on = k === "avoidTolls" ? avoidTolls : avoidHighways;
            return (
              <button key={k} onClick={() => onToggleAvoid(k)}
                className={cn("h-8 px-3 rounded-full text-xs font-medium border", on ? "bg-primary/15 border-primary text-primary" : "border-border bg-secondary/40")}>
                {on ? "✓ " : ""}{k === "avoidTolls" ? "Avoid tolls" : "Avoid highways"}
              </button>
            );
          })}
          <button onClick={onEditStops} className="h-8 px-3 rounded-full text-xs font-medium border border-border bg-secondary/40 flex items-center gap-1.5">
            <ListOrdered className="w-3.5 h-3.5" /> Add / reorder stops
          </button>
        </div>

        <p className="mt-2 text-[10px] text-muted-foreground">Tap a grey line on the map to pick it too. Times are typical for the road — live traffic isn't available on free maps. "Avoid" picks the option with the least tolls/highways.</p>

        <button onClick={onStart} disabled={!routes.length} className="mt-3 w-full h-12 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 disabled:opacity-50">
          <Navigation className="w-4 h-4" /> {forGroup ? "Start — whole crew uses this route" : "Start"}
        </button>
      </div>
    </div>
  );
}
