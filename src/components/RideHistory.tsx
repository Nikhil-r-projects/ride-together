import { useCallback, useEffect, useState, type ReactNode } from "react";
import { X, Route, Clock, Gauge, TrendingUp, Users, Trash2, ChevronRight, Bike, CloudOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { listRides, getRide, deleteRide, renameRide, type RideListItem, type RideSummaryData } from "@/lib/ridesApi";
import { formatDuration } from "@/lib/rideTrack";
import { RideSummary } from "./RideSummary";
import { useToast } from "@/hooks/use-toast";

interface RideHistoryProps {
  onClose: () => void;
  className?: string;
}

export function RideHistory({ onClose, className }: RideHistoryProps) {
  const [rides, setRides] = useState<RideListItem[] | null>(null);
  const [open, setOpen] = useState<RideSummaryData | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setRides(await listRides());
    } catch {
      setRides([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openRide = async (id: string) => {
    setOpening(id);
    try {
      const r = await getRide(id);
      if (r) setOpen(r);
      else toast({ title: "Couldn't open this ride", variant: "destructive" });
    } finally {
      setOpening(null);
    }
  };

  const remove = async (id: string) => {
    setConfirmDelete(null);
    setRides(prev => prev?.filter(r => r.id !== id) ?? null);
    await deleteRide(id).catch(() => {});
    toast({ title: "Ride deleted" });
  };

  const totals = (rides || []).reduce(
    (t, r) => ({ km: t.km + r.distanceKm, s: t.s + r.movingTimeS, top: Math.max(t.top, r.maxSpeed) }),
    { km: 0, s: 0, top: 0 }
  );

  return (
    <div className={cn("fixed inset-0 z-50 bg-background flex flex-col animate-fade-in", className)}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-border pt-[max(12px,env(safe-area-inset-top))]">
        <h2 className="font-display font-semibold text-lg">Your rides</h2>
        <button onClick={onClose} className="w-10 h-10 rounded-full hover:bg-secondary flex items-center justify-center" aria-label="Close ride history">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-4 border-b border-border/50 grid grid-cols-3 gap-3">
        <Stat icon={<Route className="w-4 h-4" />} label="Distance" value={`${totals.km.toFixed(0)} km`} />
        <Stat icon={<Clock className="w-4 h-4" />} label="Saddle time" value={formatDuration(totals.s)} />
        <Stat icon={<Gauge className="w-4 h-4" />} label="Best top speed" value={`${Math.round(totals.top)} km/h`} />
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {rides === null && Array.from({ length: 4 }, (_, i) => <div key={i} className="h-24 rounded-xl rt-shimmer" />)}

        {rides?.length === 0 && (
          <div className="flex flex-col items-center justify-center text-center py-16 px-6">
            <div className="w-16 h-16 rounded-2xl bg-primary/15 flex items-center justify-center mb-4">
              <Bike className="w-8 h-8 text-primary" />
            </div>
            <p className="font-display text-lg font-semibold">No rides yet</p>
            <p className="text-sm text-muted-foreground mt-1">
              Tap <span className="text-primary font-semibold">● REC</span> on the map when you set off. When you finish you'll get your ride card, sector times and Ride Wrapped.
            </p>
          </div>
        )}

        {rides?.map(r => (
          <div key={r.id} className="glass-card p-3 flex items-center gap-3">
            <button onClick={() => openRide(r.id)} className="flex-1 min-w-0 text-left" disabled={opening === r.id}>
              <div className="flex items-center gap-2">
                <p className="font-semibold truncate">{r.name}</p>
                {r.source === "local" && <CloudOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-label="Saved on this phone only" />}
              </div>
              <p className="text-xs text-muted-foreground">{formatDate(r.startedAt)}</p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-xs tabular-nums">
                <span className="flex items-center gap-1"><Route className="w-3 h-3" />{r.distanceKm.toFixed(1)} km</span>
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{formatDuration(r.movingTimeS)}</span>
                <span className="flex items-center gap-1"><Gauge className="w-3 h-3" />{Math.round(r.maxSpeed)} km/h</span>
                {r.elevationGain > 0 && <span className="flex items-center gap-1"><TrendingUp className="w-3 h-3" />{r.elevationGain} m</span>}
                {r.ridersCount > 1 && <span className="flex items-center gap-1"><Users className="w-3 h-3" />{r.ridersCount}</span>}
              </div>
            </button>
            {confirmDelete === r.id ? (
              <div className="flex flex-col gap-1">
                <button onClick={() => remove(r.id)} className="text-xs font-semibold text-destructive px-2 py-1">Delete</button>
                <button onClick={() => setConfirmDelete(null)} className="text-xs text-muted-foreground px-2 py-1">Cancel</button>
              </div>
            ) : (
              <div className="flex items-center">
                <button onClick={() => setConfirmDelete(r.id)} className="w-9 h-9 flex items-center justify-center text-muted-foreground hover:text-destructive" aria-label={`Delete ${r.name}`}>
                  <Trash2 className="w-4 h-4" />
                </button>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </div>
            )}
          </div>
        ))}
      </div>

      {open && (
        <RideSummary
          summary={open}
          onClose={() => { setOpen(null); void load(); }}
          onRename={name => { void renameRide(open.id, name); }}
        />
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="glass-card p-3">
      <div className="text-primary mb-1">{icon}</div>
      <p className="font-display text-lg font-bold tabular-nums leading-tight">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function formatDate(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const y = new Date(today);
  y.setDate(y.getDate() - 1);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today · ${time}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday · ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${time}`;
}
