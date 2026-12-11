import { useEffect, useMemo, useState, type ReactNode } from "react";
import { X, Copy, Check, Users, Signal, SignalZero, WifiOff, Battery, Navigation, Fuel, Coffee, Gauge, ShieldAlert, Flag, MapPin, Route, Crown } from "lucide-react";
import { cn } from "@/lib/utils";
import { haversine } from "@/lib/navigation";
import type { Rider } from "@/types";

interface CrewPanelProps {
  riders: Rider[];
  currentUserId: string;
  isLeader: boolean;
  isLive: boolean;
  groupName: string;
  groupCode: string;
  destination: { lat: number; lng: number; address: string } | null;
  /** leader broadcast (stored as a "command" message) */
  onCommand: (text: string, withLocation?: boolean) => Promise<void> | void;
  onClose: () => void;
}

const STALE_MS = 2 * 60 * 1000;   // no GPS for 2 min → "no signal"
const PACK_GAP_M = 1000;          // > 1 km between riders → separate pack

const COMMANDS: { text: string; icon: ReactNode; withLocation?: boolean; tone?: string }[] = [
  { text: "Regroup at my location", icon: <MapPin className="w-4 h-4" />, withLocation: true, tone: "bg-primary/15 border-primary/40 text-primary" },
  { text: "Fuel stop ahead", icon: <Fuel className="w-4 h-4" /> },
  { text: "Tea break at next stop", icon: <Coffee className="w-4 h-4" /> },
  { text: "Slow down — stay together", icon: <Gauge className="w-4 h-4" /> },
  { text: "Police check ahead", icon: <ShieldAlert className="w-4 h-4" /> },
  { text: "Front pack: wait for the rest", icon: <Flag className="w-4 h-4" /> },
];

function ago(ts: number) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

const fmtKm = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

/**
 * Crew dashboard: everyone in this ride at a glance — who's ahead, who's lagging,
 * who lost signal — plus one-tap leader commands that reach every rider (sound + voice).
 * Only shows riders in the current ride, who chose to share their location by joining it.
 */
export function CrewPanel({ riders, currentUserId, isLeader, isLive, groupName, groupCode, destination, onCommand, onClose }: CrewPanelProps) {
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [, tick] = useState(0);

  // refresh "x min ago" labels
  useEffect(() => {
    const t = setInterval(() => tick(n => n + 1), 15000);
    return () => clearInterval(t);
  }, []);

  const me = riders.find(r => r.id === currentUserId);
  const located = riders.filter(r => r.location.lat !== 0 || r.location.lng !== 0);

  // order riders: closest to the destination first, else by distance from me
  const ordered = useMemo(() => {
    const ref = destination ?? (me && (me.location.lat || me.location.lng) ? me.location : null);
    return [...located]
      .map(r => ({ r, d: ref ? haversine(r.location, ref) : 0 }))
      .sort((a, b) => a.d - b.d);
  }, [located, destination, me]);

  // packs: split wherever consecutive riders are more than PACK_GAP_M apart (only meaningful with a destination)
  const packs = useMemo(() => {
    if (!destination || ordered.length < 2) return null;
    const out: { riders: typeof ordered; gapBehind: number }[] = [];
    let cur = [ordered[0]];
    for (let i = 1; i < ordered.length; i++) {
      const gap = ordered[i].d - ordered[i - 1].d;
      if (gap > PACK_GAP_M) {
        out.push({ riders: cur, gapBehind: gap });
        cur = [ordered[i]];
      } else cur.push(ordered[i]);
    }
    out.push({ riders: cur, gapBehind: 0 });
    return out;
  }, [ordered, destination]);

  const spread = ordered.length >= 2
    ? destination
      ? ordered[ordered.length - 1].d - ordered[0].d
      : Math.max(...ordered.map(a => Math.max(...ordered.map(b => haversine(a.r.location, b.r.location)))))
    : 0;
  const stale = located.filter(r => Date.now() - r.location.timestamp > STALE_MS);
  const online = riders.filter(r => r.stats.isOnline).length;

  const link = `${window.location.origin}/session?code=${groupCode}`;
  const invite = `Join my ride "${groupName}" on Ride Together 🏍️ — live map, SOS and ride stats. Code ${groupCode}\n${link}`;

  const copy = async () => {
    try { await navigator.clipboard.writeText(invite); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };

  const send = async (text: string, withLocation?: boolean) => {
    await onCommand(text, withLocation);
    setSent(text);
    setTimeout(() => setSent(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-background flex flex-col animate-fade-in" role="dialog" aria-label="Crew dashboard">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border pt-[max(12px,env(safe-area-inset-top))]">
        <div className="min-w-0">
          <h2 className="font-display font-semibold text-lg flex items-center gap-2">
            {isLeader && <Crown className="w-4 h-4 text-primary" />} Crew
          </h2>
          <p className="text-xs text-muted-foreground truncate">{groupName} · code <span className="font-mono">{groupCode}</span></p>
        </div>
        <button onClick={onClose} className="w-10 h-10 rounded-full hover:bg-secondary flex items-center justify-center" aria-label="Close crew dashboard">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* headline stats */}
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Riding" value={`${online}/${riders.length}`} icon={<Users className="w-4 h-4" />} />
          <Stat label="Group spread" value={ordered.length >= 2 ? fmtKm(spread) : "—"} icon={<Route className="w-4 h-4" />} warn={spread > 2000} />
          <Stat label="No signal" value={String(stale.length)} icon={<WifiOff className="w-4 h-4" />} warn={stale.length > 0} />
        </div>
        {spread > 2000 && (
          <p className="text-xs rounded-lg bg-warning/15 border border-warning/40 px-3 py-2">
            The group is stretched over {fmtKm(spread)}. {isLeader ? "Send a regroup below." : "Ask the leader to regroup, or hold Wait."}
          </p>
        )}

        {/* invite */}
        <div className="flex gap-2">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(invite)}`}
            target="_blank" rel="noopener noreferrer"
            className="flex-1 h-11 rounded-xl font-semibold text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            style={{ background: "#25D366" }}
          >
            Invite on WhatsApp
          </a>
          <button onClick={copy} className="h-11 px-4 rounded-xl bg-secondary font-medium flex items-center gap-2" aria-label="Copy invite">
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? "Copied" : "Copy"}
          </button>
        </div>

        {/* leader commands */}
        {isLeader && isLive && (
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Tell everyone</h3>
            <div className="grid grid-cols-2 gap-2">
              {COMMANDS.map(c => (
                <button
                  key={c.text}
                  onClick={() => send(c.text, c.withLocation)}
                  className={cn(
                    "rounded-xl border p-3 text-left text-sm font-medium flex items-center gap-2 active:scale-[0.97] transition-transform",
                    c.tone || "border-border bg-secondary/40",
                    sent === c.text && "ring-2 ring-success"
                  )}
                >
                  {c.icon}
                  <span className="leading-tight">{sent === c.text ? "Sent ✓" : c.text}</span>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">Riders hear it out loud and get an alert — no need to touch their phone.</p>
          </section>
        )}

        {/* packs / roster */}
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            {packs && packs.length > 1 ? `${packs.length} packs on the road` : "Riders"}
          </h3>
          {located.length === 0 && <p className="text-sm text-muted-foreground">No one is sharing location yet.</p>}
          <div className="space-y-3">
            {(packs ?? [{ riders: ordered, gapBehind: 0 }]).map((pack, pi) => (
              <div key={pi}>
                {packs && packs.length > 1 && (
                  <p className="text-xs font-semibold mb-1.5">
                    {pi === 0 ? "Front pack" : pi === packs.length - 1 ? "Back pack" : `Pack ${pi + 1}`} · {pack.riders.length}
                  </p>
                )}
                <div className="space-y-1.5">
                  {pack.riders.map(({ r, d }) => {
                    const isStale = Date.now() - r.location.timestamp > STALE_MS;
                    const fromMe = me && r.id !== me.id && (me.location.lat || me.location.lng) ? haversine(me.location, r.location) : null;
                    return (
                      <div key={r.id} className={cn("glass-card px-3 py-2.5 flex items-center gap-3", r.id === currentUserId && "ring-1 ring-primary/50")}>
                        <div className={cn("w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm shrink-0 border-2", isStale ? "border-muted-foreground text-muted-foreground" : "border-primary")}>
                          {r.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{r.id === currentUserId ? `${r.name} (you)` : r.name}</p>
                          <p className="text-[11px] text-muted-foreground flex flex-wrap gap-x-2">
                            <span className="flex items-center gap-1">
                              {isStale ? <SignalZero className="w-3 h-3 text-warning" /> : <Signal className="w-3 h-3 text-success" />}
                              {isStale ? `no signal · ${ago(r.location.timestamp)}` : "live"}
                            </span>
                            <span className="flex items-center gap-1"><Battery className="w-3 h-3" />{r.stats.batteryLevel}%</span>
                            {destination && <span>{fmtKm(d)} to go</span>}
                            {fromMe != null && <span>{fmtKm(fromMe)} from you</span>}
                          </p>
                          {(r.bloodGroup || r.bike || r.emergencyPhone) && (
                            <p className="text-[11px] text-muted-foreground flex flex-wrap gap-x-2 mt-0.5">
                              {r.bloodGroup && <span className="text-destructive font-semibold">🩸 {r.bloodGroup}</span>}
                              {r.bike && <span className="truncate max-w-[140px]">🏍️ {r.bike}</span>}
                              {r.emergencyPhone && (
                                <a href={`tel:${r.emergencyPhone.replace(/\s/g, "")}`} className="underline text-foreground">
                                  📞 {r.emergencyName || "Emergency"}
                                </a>
                              )}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-display text-lg font-bold tabular-nums leading-none">{Math.round(r.location.speed)}</p>
                          <p className="text-[10px] text-muted-foreground">km/h</p>
                        </div>
                        {r.id !== currentUserId && (
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${r.location.lat},${r.location.lng}`}
                            target="_blank" rel="noopener noreferrer"
                            className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center shrink-0"
                            aria-label={`Directions to ${r.name}`}
                          >
                            <Navigation className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
                {packs && pack.gapBehind > 0 && (
                  <p className="text-center text-[11px] text-warning my-2">⋮ {fmtKm(pack.gapBehind)} gap ⋮</p>
                )}
              </div>
            ))}
          </div>
        </section>

        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Only riders who joined this ride appear here, and only while the ride is on. Everyone in the ride sees the same map.
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value, icon, warn }: { label: string; value: string; icon: ReactNode; warn?: boolean }) {
  return (
    <div className={cn("glass-card p-3", warn && "border border-warning/50")}>
      <div className={cn("mb-1", warn ? "text-warning" : "text-primary")}>{icon}</div>
      <p className="font-display text-lg font-bold tabular-nums leading-tight">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
