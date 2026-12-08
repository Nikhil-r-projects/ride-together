import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Share2, Pause, Play } from "lucide-react";
import type { RideSummaryData, Award } from "@/lib/ridesApi";
import { renderAwardImage, shareImage, awardColor } from "@/lib/shareImage";
import { formatDuration, formatLap } from "@/lib/rideTrack";
import { SECTOR_HEX } from "@/lib/sectors";

interface Props {
  summary: RideSummaryData;
  onClose: () => void;
}

type Card =
  | { kind: "intro" }
  | { kind: "award"; award: Award }
  | { kind: "podium" };

const SLIDE_MS = 6000;

/** Story-style "Ride Wrapped": tap right/left, swipe, hold to pause, Skip to leave. */
export function RideWrapped({ summary, onClose }: Props) {
  const cards = useMemo<Card[]>(() => {
    const list: Card[] = [{ kind: "intro" }, ...summary.awards.map(a => ({ kind: "award" as const, award: a }))];
    if (summary.results.filter(r => r.position != null).length >= 2) list.push({ kind: "podium" });
    return list;
  }, [summary]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sharing, setSharing] = useState(false);
  const touchX = useRef<number | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);

  const next = useCallback(() => {
    setProgress(0);
    setIndex(i => {
      if (i >= cards.length - 1) { onClose(); return i; }
      return i + 1;
    });
  }, [cards.length, onClose]);
  const prev = useCallback(() => { setProgress(0); setIndex(i => Math.max(0, i - 1)); }, []);

  // auto-advance
  useEffect(() => {
    if (paused) return;
    const start = performance.now() - progress * SLIDE_MS;
    let raf = 0;
    const tick = (now: number) => {
      const p = (now - start) / SLIDE_MS;
      if (p >= 1) { next(); return; }
      setProgress(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused, next]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, onClose]);

  const card = cards[index];
  const accent = card.kind === "award" ? awardColor(card.award.id) : "#f59e0b";

  const handleShare = async () => {
    if (card.kind !== "award" || sharing) return;
    setSharing(true);
    setPaused(true);
    try {
      const blob = await renderAwardImage(card.award, summary.name);
      await shareImage(blob, `ride-${card.award.id}.png`, `${card.award.emoji} ${card.award.title}: ${card.award.riderName} — ${card.award.value}`);
    } finally {
      setSharing(false);
    }
  };

  // pointer handling: hold = pause, tap left/right third = prev/next, swipe = nav
  const onPointerDown = (e: React.PointerEvent) => {
    touchX.current = e.clientX;
    held.current = false;
    holdTimer.current = setTimeout(() => { held.current = true; setPaused(true); }, 250);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    const startX = touchX.current;
    touchX.current = null;
    if (held.current) { held.current = false; setPaused(false); return; }
    if (startX == null) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 50) { if (dx < 0) next(); else prev(); return; }
    const w = (e.currentTarget as HTMLElement).clientWidth;
    if (e.clientX < w * 0.33) prev(); else next();
  };

  const me = summary.results.find(r => r.id === summary.myId);
  const podium = [...summary.results].filter(r => r.position).sort((a, b) => a.position! - b.position!).slice(0, 3);

  return (
    <div className="fixed inset-0 z-[70] bg-black text-white select-none" role="dialog" aria-label="Ride Wrapped">
      {/* animated backdrop */}
      <div
        className="absolute inset-0 transition-[background] duration-700"
        style={{ background: `radial-gradient(120% 80% at 80% 0%, ${accent}55 0%, transparent 60%), radial-gradient(100% 70% at 0% 100%, ${accent}33 0%, transparent 55%), #09090b` }}
      />

      {/* progress bars */}
      <div className="absolute top-0 inset-x-0 z-10 flex gap-1 px-3 pt-[max(12px,env(safe-area-inset-top))]">
        {cards.map((_, i) => (
          <div key={i} className="h-1 flex-1 rounded-full bg-white/20 overflow-hidden">
            <div className="h-full bg-white" style={{ width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }} />
          </div>
        ))}
      </div>

      {/* top controls */}
      <div className="absolute top-[max(24px,calc(env(safe-area-inset-top)+16px))] inset-x-0 z-10 flex items-center justify-between px-4">
        <span className="text-xs font-semibold tracking-[0.2em] text-white/70">RIDE WRAPPED</span>
        <div className="flex items-center gap-2">
          <button onClick={() => setPaused(p => !p)} className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center" aria-label={paused ? "Play" : "Pause"}>
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button onClick={onClose} className="h-9 px-3 rounded-full bg-white/10 text-sm font-medium flex items-center gap-1" aria-label="Skip Ride Wrapped">
            Skip <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* card */}
      <div
        className="absolute inset-0 flex items-center justify-center px-8 touch-pan-y"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { if (holdTimer.current) clearTimeout(holdTimer.current); setPaused(false); }}
      >
        <div key={index} className="w-full max-w-sm text-center wrapped-enter">
          {card.kind === "intro" && (
            <>
              <p className="text-sm tracking-[0.3em] text-white/60 mb-4">YOUR RIDE</p>
              <h2 className="font-display text-5xl font-bold leading-tight mb-8">{summary.name}</h2>
              <div className="grid grid-cols-2 gap-4 text-left">
                <Big label="Distance" value={summary.stats.distanceKm.toFixed(1)} unit="km" />
                <Big label="Moving" value={formatDuration(summary.stats.movingTimeS)} />
                <Big label="Top speed" value={String(Math.round(summary.stats.maxSpeed))} unit="km/h" />
                <Big label="Climb" value={String(summary.stats.elevationGain)} unit="m" />
              </div>
              {me && me.sectors.some(s => s != null) && (
                <div className="mt-8 flex gap-2">
                  {me.sectors.map((s, i) => (
                    <div key={i} className="flex-1">
                      <div className="h-1.5 rounded-full mb-1.5" style={{ background: SECTOR_HEX[me.colors[i]] }} />
                      <p className="text-[11px] text-white/60">S{i + 1}</p>
                      <p className="font-display text-lg font-bold tabular-nums">{s != null ? formatLap(s) : "—"}</p>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-10 text-sm text-white/50">Tap to see who won what →</p>
            </>
          )}

          {card.kind === "award" && (
            <>
              <div className="text-[120px] leading-none mb-6 wrapped-pop" aria-hidden>{card.award.emoji}</div>
              <p className="font-display text-xl font-bold tracking-wider mb-2" style={{ color: accent }}>
                {card.award.title.toUpperCase()}
              </p>
              <h2 className="font-display text-6xl font-bold mb-3 break-words">{card.award.riderName}</h2>
              <p className="font-display text-3xl font-bold text-white/90 mb-6 tabular-nums">{card.award.value}</p>
              <p className="text-base text-white/70 leading-relaxed">{card.award.blurb}</p>
            </>
          )}

          {card.kind === "podium" && (
            <>
              <p className="text-sm tracking-[0.3em] text-white/60 mb-8">FINAL CLASSIFICATION</p>
              <div className="flex items-end justify-center gap-3 h-64">
                {[podium[1], podium[0], podium[2]].map((r, i) => r && (
                  <div key={r.id} className="flex flex-col items-center w-24">
                    <p className="font-semibold truncate max-w-full mb-1">{r.id === summary.myId ? "You" : r.name}</p>
                    <p className="text-xs text-white/60 mb-2 tabular-nums">{r.total != null ? formatLap(r.total) : ""}</p>
                    <div
                      className="w-full rounded-t-xl flex items-start justify-center pt-3 font-display text-3xl font-bold wrapped-rise"
                      style={{
                        height: i === 1 ? "11rem" : i === 0 ? "8rem" : "6rem",
                        background: i === 1 ? "linear-gradient(#fbbf24,#b45309)" : i === 0 ? "linear-gradient(#e5e7eb,#6b7280)" : "linear-gradient(#d97706,#78350f)",
                        animationDelay: `${i * 120}ms`,
                      }}
                    >
                      {r.position}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-8 text-sm text-white/60">Same time next weekend? 🏍️</p>
            </>
          )}
        </div>
      </div>

      {/* share */}
      {card.kind === "award" && (
        <div className="absolute bottom-[max(24px,env(safe-area-inset-bottom))] inset-x-0 z-10 flex justify-center">
          <button
            onClick={handleShare}
            disabled={sharing}
            className="h-11 px-5 rounded-full bg-white text-black font-semibold flex items-center gap-2 active:scale-95 transition-transform disabled:opacity-60"
          >
            <Share2 className="w-4 h-4" /> {sharing ? "Preparing…" : "Share this card"}
          </button>
        </div>
      )}
    </div>
  );
}

function Big({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
      <p className="text-[11px] uppercase tracking-wider text-white/50">{label}</p>
      <p className="font-display text-3xl font-bold tabular-nums">
        {value}
        {unit && <span className="text-base text-white/60 ml-1">{unit}</span>}
      </p>
    </div>
  );
}
