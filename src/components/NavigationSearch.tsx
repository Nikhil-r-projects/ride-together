import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, X, Clock, Locate, MapPin, WifiOff, Loader2, ArrowUpLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATEGORIES, searchCategory, searchText, distanceKm, formatKm, type Category, type PlaceResult } from "@/lib/placeSearch";
import type { NavigationPoint } from "@/types";

interface NavigationSearchProps {
  onSelectDestination: (point: NavigationPoint) => void;
  onGoToLocation: () => void;
  onClose: () => void;
  userLocation?: { lat: number; lng: number } | null;
  className?: string;
  /** start with this text already typed */
  initialQuery?: string;
  /** start on a nearby category list (e.g. "fuel") */
  initialCategory?: string;
}

// ---------------------------------------------------------------- recent places
const RECENT_KEY = "recentSearches";
type Recent = NavigationPoint & { kind?: string };
function loadRecent(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter(p => typeof p?.lat === "number" && typeof p?.lng === "number" && typeof p?.name === "string").slice(0, 15) : [];
  } catch { return []; }
}
function storeRecent(list: Recent[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 15))); } catch { /* storage full/blocked */ }
}
const samePlace = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.abs(a.lat - b.lat) < 0.0002 && Math.abs(a.lng - b.lng) < 0.0002;

const KIND_EMOJI: [RegExp, string][] = [
  [/petrol|fuel/i, "⛽"], [/restaurant|fast food|food/i, "🍽️"], [/café|cafe/i, "☕"], [/hospital|clinic|pharmacy/i, "🏥"],
  [/atm|bank/i, "🏧"], [/hotel|guest|hostel/i, "🏨"], [/bike/i, "🔧"], [/parking/i, "🅿️"], [/market|mall|supermarket/i, "🛍️"],
  [/hill|peak|viewpoint|fort|waterfall/i, "⛰️"], [/lake|dam/i, "🌊"], [/temple|worship/i, "🛕"], [/station|airport/i, "🚉"],
  [/college|university|school/i, "🎓"], [/park/i, "🌳"], [/city|town|village|area|district|state/i, "🏙️"], [/road|highway/i, "🛣️"],
];
const emojiFor = (kind?: string) => (kind ? KIND_EMOJI.find(([re]) => re.test(kind))?.[1] : undefined);

/** Bold the parts of the name that match what was typed (like Google). */
function Highlight({ text, query }: { text: string; query: string }) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/i).filter(w => w.length >= 1);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  return <>{text.split(re).map((part, i) => (i % 2 ? <b key={i} className="font-semibold text-foreground">{part}</b> : <Fragment key={i}>{part}</Fragment>))}</>;
}

/** Google-Maps-style search: type → instant list; or pick a category → what's nearest. */
export function NavigationSearch({
  onSelectDestination, onGoToLocation, onClose, userLocation, className, initialQuery = "", initialCategory,
}: NavigationSearchProps) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<Category | null>(() => CATEGORIES.find(c => c.id === initialCategory) ?? null);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [resultsFor, setResultsFor] = useState<string>(""); // what the shown list belongs to
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [recent, setRecent] = useState<Recent[]>(loadRecent);
  const inputRef = useRef<HTMLInputElement>(null);

  // Location is read through a ref: GPS updating every second must NOT restart the search
  // (that was the bug where results kept disappearing and coming back).
  const locRef = useRef(userLocation ?? null);
  locRef.current = userLocation ?? null;
  const hasLoc = !!userLocation;

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // ---- typing → search (debounced, cancels the previous request, keeps old results on screen)
  const q = query.trim();
  useEffect(() => {
    if (category) return;
    if (q.length < 2) { setResults([]); setResultsFor(""); setLoading(false); setFailed(false); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await searchText(q, locRef.current, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setResults(r); setResultsFor(q); setFailed(false);
      } catch {
        if (!ctrl.signal.aborted) setFailed(true);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 280);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, category]);

  // ---- category → nearest places (runs once per category, and once GPS first arrives)
  useEffect(() => {
    if (!category) return;
    const loc = locRef.current;
    if (!loc) { setResults([]); return; }
    const ctrl = new AbortController();
    setLoading(true); setFailed(false); setResults([]); setResultsFor("");
    searchCategory(category, loc, ctrl.signal)
      .then(r => { if (!ctrl.signal.aborted) { setResults(r); setResultsFor(category.id); } })
      .catch(() => { if (!ctrl.signal.aborted) setFailed(true); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [category, hasLoc]);

  // distances follow you live without searching again
  const rows = useMemo(() => results.map(r => ({ ...r, km: userLocation ? distanceKm(userLocation, r) : undefined })),
    [results, userLocation?.lat, userLocation?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (p: PlaceResult) => {
    const km = userLocation ? distanceKm(userLocation, p) : undefined;
    const point: Recent = { lat: p.lat, lng: p.lng, name: p.name, address: p.address, kind: p.kind, distance: km };
    const next = [point, ...recent.filter(r => !samePlace(r, p))];
    setRecent(next); storeRecent(next);
    onSelectDestination(point);
  };
  const removeRecent = (p: Recent) => { const next = recent.filter(r => !samePlace(r, p)); setRecent(next); storeRecent(next); };

  const chooseCategory = (c: Category) => { setQuery(""); setCategory(c); inputRef.current?.blur(); };
  const clearAll = () => { setQuery(""); setCategory(null); setResults([]); setResultsFor(""); inputRef.current?.focus(); };

  const typing = !category && q.length >= 2;
  // a past search only jumps to the top when it's near you (or we don't know where you are) —
  // otherwise "Airport" would show the one 274 km away from last trip above the one in town
  const matchingRecent = q ? recent.filter(r => r.name.toLowerCase().includes(q.toLowerCase())
    && (!userLocation || distanceKm(userLocation, r) < 60 || (!loading && rows.length === 0))).slice(0, 3) : [];
  const stale = typing && resultsFor !== q; // list shown is from an earlier spelling — keep it, just dim a bit

  return (
    <div className={cn("fixed inset-0 z-50 bg-background flex flex-col animate-fade-in", className)} role="dialog" aria-label="Search places">
      {/* ---- search box */}
      <div className="safe-area-top px-2 pt-2 pb-2 border-b border-border/60">
        <div className="flex items-center gap-1">
          <button onClick={onClose} aria-label="Back" className="w-11 h-11 flex items-center justify-center rounded-full active:bg-secondary">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 h-12 rounded-full bg-secondary/70 flex items-center pl-4 pr-1 gap-2">
            {category ? (
              <button onClick={clearAll} className="flex-1 min-w-0 flex items-center gap-2 text-left">
                <span className="text-lg leading-none">{category.emoji}</span>
                <span className="truncate font-medium">{category.title} nearby</span>
              </button>
            ) : (
              <input
                ref={inputRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && rows[0]) pick(rows[0]); }}
                placeholder="Search for a place or address"
                aria-label="Search for a place or address"
                enterKeyHint="search"
                autoComplete="off" autoCorrect="off" spellCheck={false}
                autoFocus={!initialCategory}
                className="flex-1 min-w-0 bg-transparent outline-none text-base placeholder:text-muted-foreground"
              />
            )}
            {loading && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground shrink-0" aria-label="Searching" />}
            {(query || category) && (
              <button onClick={clearAll} aria-label="Clear" className="w-9 h-9 flex items-center justify-center rounded-full text-muted-foreground active:bg-background/60">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* ---- category chips */}
        {!typing && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar mt-2 px-1">
            {CATEGORIES.map(c => (
              <button key={c.id} onClick={() => chooseCategory(c)}
                className={cn("h-8 px-3 rounded-full border text-sm whitespace-nowrap shrink-0 active:scale-95 transition",
                  category?.id === c.id ? "bg-primary text-primary-foreground border-primary" : "border-border bg-background")}>
                {c.emoji} {c.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ---- content */}
      <div className="flex-1 overflow-y-auto overscroll-contain">
        {!online && (
          <div className="mx-4 mt-3 rounded-xl bg-secondary/60 p-3 text-sm flex gap-2 items-start">
            <WifiOff className="w-4 h-4 mt-0.5 shrink-0" />
            <span>You're offline. Search needs internet — your recent places still work.</span>
          </div>
        )}

        {/* nothing typed: your location + recents */}
        {!typing && !category && (
          <>
            <Row icon={<Locate className="w-5 h-5 text-blue-500" />} iconBg="bg-blue-500/15" title="Your location" sub="Show where you are on the map" onClick={onGoToLocation} />
            {recent.length > 0 ? (
              <>
                <div className="flex items-center justify-between px-4 pt-4 pb-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recent</p>
                  <button onClick={() => { setRecent([]); storeRecent([]); }} className="text-xs text-primary">Clear all</button>
                </div>
                {recent.map(p => (
                  <Row key={`${p.lat},${p.lng}`} icon={<Clock className="w-5 h-5 text-muted-foreground" />} title={p.name}
                    sub={[p.kind, p.address].filter(Boolean).join(" · ")}
                    right={userLocation ? formatKm(distanceKm(userLocation, p)) : undefined}
                    onClick={() => pick(p)} onRemove={() => removeRecent(p)} />
                ))}
              </>
            ) : (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">Search for a place, or tap a category above to see what's nearby.</p>
            )}
          </>
        )}

        {/* typing: nearby recent matches first, then results (nearest first) */}
        {typing && (
          <div className={cn(stale && rows.length > 0 && "opacity-60 transition-opacity")}>
            {matchingRecent.map(p => (
              <Row key={`r${p.lat},${p.lng}`} icon={<Clock className="w-5 h-5 text-muted-foreground" />} title={<Highlight text={p.name} query={q} />}
                sub={[p.kind, p.address].filter(Boolean).join(" · ")}
                right={userLocation ? formatKm(distanceKm(userLocation, p)) : undefined} onClick={() => pick(p)} />
            ))}
            {rows.filter(r => !matchingRecent.some(m => samePlace(m, r))).map(r => (
              <Row key={`${r.lat},${r.lng},${r.name}`}
                icon={emojiFor(r.kind) ? <span className="text-lg">{emojiFor(r.kind)}</span> : <MapPin className="w-5 h-5 text-muted-foreground" />}
                title={<Highlight text={r.name} query={q} />}
                sub={[r.kind, r.address].filter(Boolean).join(" · ")}
                right={r.km != null ? formatKm(r.km) : undefined}
                onClick={() => pick(r)}
                onFill={() => { setQuery(r.name + " "); inputRef.current?.focus(); }}
              />
            ))}
            {!loading && !stale && rows.length === 0 && !failed && online && (
              <div className="px-6 py-10 text-center text-sm text-muted-foreground space-y-1">
                <p>No places found for “{q}”.</p>
                <p className="text-xs">Check the spelling, or add the town — e.g. “KR Market, Bengaluru”.</p>
              </div>
            )}
            {failed && online && <p className="px-6 py-10 text-center text-sm text-muted-foreground">Search didn't answer. Check your internet and try again.</p>}
            {loading && rows.length === 0 && <Skeleton />}
          </div>
        )}

        {/* category: nearest first */}
        {category && (
          <>
            {!hasLoc && <p className="px-6 py-10 text-center text-sm text-muted-foreground">Turn on location to see {category.title.toLowerCase()} near you.</p>}
            {hasLoc && loading && rows.length === 0 && <Skeleton />}
            {rows.map(r => (
              <Row key={`${r.lat},${r.lng},${r.name}`}
                icon={<span className="text-lg">{category.emoji}</span>}
                title={r.name}
                sub={[r.kind !== r.name ? r.kind : undefined, r.address].filter(Boolean).join(" · ")}
                right={r.km != null ? formatKm(r.km) : undefined}
                onClick={() => pick(r)} />
            ))}
            {hasLoc && !loading && rows.length === 0 && !failed && <p className="px-6 py-10 text-center text-sm text-muted-foreground">No {category.title.toLowerCase()} found within 20 km.</p>}
            {failed && <p className="px-6 py-10 text-center text-sm text-muted-foreground">Couldn't load nearby places. Check your internet and try again.</p>}
          </>
        )}
        <div className="h-8" />
      </div>
    </div>
  );
}

function Row({ icon, iconBg, title, sub, right, onClick, onRemove, onFill }: {
  icon: React.ReactNode; iconBg?: string; title: React.ReactNode; sub?: string; right?: string;
  onClick: () => void; onRemove?: () => void; onFill?: () => void;
}) {
  return (
    <div className="flex items-center gap-3 pl-4 pr-2 min-h-[64px] border-b border-border/40 active:bg-secondary/60">
      <button onClick={onClick} className="flex-1 min-w-0 flex items-center gap-3 py-2.5 text-left">
        <span className={cn("w-10 h-10 rounded-full flex items-center justify-center shrink-0", iconBg ?? "bg-secondary")}>{icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block truncate text-[15px] text-foreground/90">{title}</span>
          {sub && <span className="block truncate text-xs text-muted-foreground mt-0.5">{sub}</span>}
        </span>
        {right && <span className="text-xs text-muted-foreground shrink-0 tabular-nums">{right}</span>}
      </button>
      {onRemove && (
        <button onClick={onRemove} aria-label="Remove from recent" className="w-9 h-9 flex items-center justify-center text-muted-foreground rounded-full">
          <X className="w-4 h-4" />
        </button>
      )}
      {onFill && (
        <button onClick={onFill} aria-label="Use this name in the search box" className="w-9 h-9 flex items-center justify-center text-muted-foreground rounded-full">
          <ArrowUpLeft className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-hidden="true">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="flex items-center gap-3 px-4 min-h-[64px] border-b border-border/40">
          <span className="w-10 h-10 rounded-full bg-secondary animate-pulse" />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-2/3 rounded bg-secondary animate-pulse" />
            <span className="block h-2.5 w-1/2 rounded bg-secondary/70 animate-pulse" />
          </span>
        </div>
      ))}
    </div>
  );
}

