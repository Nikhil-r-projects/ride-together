import { useEffect, useMemo, useState } from "react";
import { X, Share2, Sparkles, Trophy, Check, Pencil, CloudOff, Cloud, Loader2 } from "lucide-react";
import type { RideSummaryData } from "@/lib/ridesApi";
import { renderRideImage, shareImage } from "@/lib/shareImage";
import { formatLap } from "@/lib/rideTrack";
import { SECTOR_HEX, SECTOR_COUNT } from "@/lib/sectors";
import { RideWrapped } from "./RideWrapped";
import { cn } from "@/lib/utils";

interface Props {
  summary: RideSummaryData;
  onClose: () => void;
  onRename?: (name: string) => void;
  /** open Ride Wrapped straight away (new rides, if enabled in settings) */
  autoWrapped?: boolean;
}

export function RideSummary({ summary, onClose, onRename, autoWrapped = false }: Props) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [imageError, setImageError] = useState(false);
  const [showWrapped, setShowWrapped] = useState(autoWrapped && summary.awards.length > 0);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(summary.name);
  const [shareState, setShareState] = useState<"idle" | "busy" | "done">("idle");

  const view = useMemo(() => ({ ...summary, name }), [summary, name]);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setImageError(false);
    renderRideImage(view)
      .then(b => {
        if (cancelled) return;
        url = URL.createObjectURL(b);
        setBlob(b);
        setImageUrl(url);
      })
      .catch(() => !cancelled && setImageError(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [view]);

  const handleShare = async () => {
    if (!blob) return;
    setShareState("busy");
    const st = summary.stats;
    const res = await shareImage(
      blob,
      `${name.replace(/[^\w\- ]+/g, "").trim() || "ride"}.png`,
      `${name}: ${st.distanceKm.toFixed(1)} km, top speed ${Math.round(st.maxSpeed)} km/h 🏍️ #RideTogether #mapz`
    );
    setShareState(res === "cancelled" ? "idle" : "done");
    if (res !== "cancelled") setTimeout(() => setShareState("idle"), 2000);
  };

  const commitName = () => {
    setEditing(false);
    const clean = name.trim().slice(0, 80) || summary.name;
    setName(clean);
    if (clean !== summary.name) onRename?.(clean);
  };

  const ordered = [...summary.results].sort((a, b) => {
    if (a.position && b.position) return a.position - b.position;
    if (a.position) return -1;
    if (b.position) return 1;
    return b.stats.distanceKm - a.stats.distanceKm;
  });
  const leader = ordered.find(r => r.total != null);
  const group = summary.results.length > 1;

  return (
    <div className="fixed inset-0 z-[60] bg-background overflow-y-auto animate-fade-in" role="dialog" aria-label="Ride summary">
      <div className="max-w-lg mx-auto px-4 pb-10 pt-[max(16px,env(safe-area-inset-top))]">
        {/* header */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="min-w-0 flex-1">
            {editing ? (
              <input
                autoFocus
                value={name}
                onChange={e => setName(e.target.value)}
                onBlur={commitName}
                onKeyDown={e => e.key === "Enter" && commitName()}
                maxLength={80}
                className="w-full bg-secondary rounded-lg px-3 py-1.5 font-display text-2xl font-bold outline-none focus:ring-2 ring-primary"
                aria-label="Ride name"
              />
            ) : (
              <button onClick={() => onRename && setEditing(true)} className="flex items-center gap-2 text-left min-w-0">
                <h1 className="font-display text-2xl font-bold truncate">{name}</h1>
                {onRename && <Pencil className="w-4 h-4 text-muted-foreground shrink-0" />}
              </button>
            )}
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
              {summary.saved === "cloud" ? <Cloud className="w-3.5 h-3.5" /> : <CloudOff className="w-3.5 h-3.5" />}
              {summary.saved === "cloud" ? "Saved to your rides" : "Saved on this phone"}
            </p>
          </div>
          <button onClick={onClose} className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center shrink-0" aria-label="Close summary">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* share card preview */}
        <div className="rounded-2xl overflow-hidden border border-border/60 shadow-2xl aspect-[4/5] bg-secondary">
          {imageUrl ? (
            <img src={imageUrl} alt={`Map and stats for ${name}`} className="w-full h-full object-cover" />
          ) : imageError ? (
            <div className="w-full h-full flex items-center justify-center text-sm text-muted-foreground">Couldn't draw the ride card</div>
          ) : (
            <div className="w-full h-full rt-shimmer" />
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4">
          <button
            onClick={handleShare}
            disabled={!blob || shareState === "busy"}
            className="h-12 rounded-xl bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60"
          >
            {shareState === "busy" ? <Loader2 className="w-4 h-4 animate-spin" /> : shareState === "done" ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            {shareState === "done" ? "Done" : "Share"}
          </button>
          <button
            onClick={() => setShowWrapped(true)}
            disabled={summary.awards.length === 0}
            className="h-12 rounded-xl font-semibold flex items-center justify-center gap-2 text-white active:scale-[0.98] transition-transform disabled:opacity-50"
            style={{ background: "linear-gradient(135deg,#a855f7,#ec4899 55%,#f59e0b)" }}
          >
            <Sparkles className="w-4 h-4" /> Ride Wrapped
          </button>
        </div>

        {/* timing tower */}
        {group && (
          <section className="mt-6">
            <h2 className="font-display text-lg font-bold mb-2 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-primary" /> Timing tower
            </h2>
            <div className="glass-card overflow-hidden">
              <div className="grid grid-cols-[22px_1fr_repeat(3,46px)_50px] gap-x-1 px-3 py-2 text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/60">
                <span>P</span><span>Rider</span>
                {Array.from({ length: SECTOR_COUNT }, (_, i) => <span key={i} className="text-center">S{i + 1}</span>)}
                <span className="text-right">Gap</span>
              </div>
              {ordered.map(r => (
                <div
                  key={r.id}
                  className={cn(
                    "grid grid-cols-[22px_1fr_repeat(3,46px)_50px] gap-x-1 items-center px-3 py-2.5 text-sm border-b border-border/30 last:border-0",
                    r.id === summary.myId && "bg-primary/10"
                  )}
                >
                  <span className="font-display font-bold">{r.position ?? "–"}</span>
                  <span className="truncate font-medium">{r.id === summary.myId ? "You" : r.name}</span>
                  {r.sectors.map((s, i) => (
                    <span
                      key={i}
                      className="text-center text-xs font-semibold tabular-nums rounded px-1 py-0.5"
                      style={{ color: s == null ? undefined : SECTOR_HEX[r.colors[i]], background: s == null ? undefined : `${SECTOR_HEX[r.colors[i]]}1f` }}
                    >
                      {s != null ? formatLap(s) : "—"}
                    </span>
                  ))}
                  <span className="text-right text-xs tabular-nums text-muted-foreground">
                    {r.total == null ? "DNF" : r.id === leader?.id ? "Leader" : `+${(r.total - (leader?.total ?? 0)).toFixed(1)}s`}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-4 mt-2 text-[11px] text-muted-foreground">
              <Legend color={SECTOR_HEX.purple} label="Fastest of group" />
              <Legend color={SECTOR_HEX.green} label="Quicker than most" />
              <Legend color={SECTOR_HEX.yellow} label="Slower" />
            </div>
          </section>
        )}

        {/* awards */}
        {summary.awards.length > 0 && (
          <section className="mt-6">
            <h2 className="font-display text-lg font-bold mb-2">Awards</h2>
            <div className="grid grid-cols-2 gap-2">
              {summary.awards.map(a => (
                <div key={a.id} className="glass-card p-3">
                  <div className="text-2xl" aria-hidden>{a.emoji}</div>
                  <p className="text-xs text-muted-foreground mt-1">{a.title}</p>
                  <p className="font-semibold truncate">{a.riderName}</p>
                  <p className="text-xs tabular-nums">{a.value}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {summary.track.length < 10 && (
          <p className="mt-6 text-xs text-muted-foreground text-center">
            Short ride — fewer than 10 GPS points were recorded. Keep the screen on while riding for the best track.
          </p>
        )}
      </div>

      {showWrapped && <RideWrapped summary={view} onClose={() => setShowWrapped(false)} />}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
