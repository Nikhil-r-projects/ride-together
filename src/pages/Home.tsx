import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import {
  Search, X, Navigation, Share2, Bike, Loader2, ArrowLeft, Volume2, VolumeX, LogOut,
  History, Download, ChevronRight, MapPin, ShieldCheck, LocateOff, Menu, Star, Home as HomeIcon, Briefcase, Pencil,
} from "lucide-react";
import { SideMenu } from "@/components/SideMenu";
import {
  loadSaved, toggleSaved, setLabel, removeSaved, isSaved, labelled,
  type SavedPlace, type PlaceLabel,
} from "@/lib/savedPlaces";
import { supabase } from "@/integrations/supabase/client";
import { LiveMap, type PickedPlace } from "@/components/LiveMap";
import { NavigationSearch } from "@/components/NavigationSearch";
import { RouteChooser } from "@/components/RouteChooser";
import { RoutePlanner, type PlanStop } from "@/components/RoutePlanner";
import { TurnByTurnCompact } from "@/components/TurnByTurn";
import { RideHistory } from "@/components/RideHistory";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useRouting, formatDistance, formatDuration } from "@/hooks/useRouting";
import { useVoiceGuidance } from "@/hooks/useVoiceGuidance";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useToast } from "@/hooks/use-toast";
import { useAuthProviders, signInWithGoogle, signOut } from "@/lib/authProviders";
import { createGroup, joinGroup } from "@/lib/groupApi";
import { getSavedRiderName, saveRiderName } from "@/lib/riderAuth";
import { getCurrentRide, setCurrentRide } from "@/lib/currentRide";
import { haversine, maneuverToTurnType, routeProgress } from "@/lib/navigation";
import { routeChipsFor } from "@/lib/routeChips";
import { isNativeApp, APK_DOWNLOAD_URL } from "@/lib/native";
import { CATEGORIES } from "@/lib/placeSearch";
import { useInstallPrompt, promptInstall } from "@/lib/pwa";
import type { NavigationPoint, Rider } from "@/types";

const GUEST_KEY = "ride-together:guest";
const PENDING_DEST_KEY = "ride-together:pending-dest";

interface Place { lat: number; lng: number; name: string; address?: string }

/** Entry point: sign in once, then mapz — a full map like Google Maps. Ride Together (groups) lives in the side menu. */
export default function Home() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [guest, setGuest] = useState(() => { try { return localStorage.getItem(GUEST_KEY) === "1"; } catch { return false; } });

  // Already in a ride? Go straight back to it (leaving is done from the ride's profile).
  useEffect(() => {
    const current = getCurrentRide();
    if (current) navigate(`/session?groupId=${current.groupId}`, { replace: true });
  }, [navigate]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  if (user === undefined) {
    return <div className="h-[100dvh] flex items-center justify-center bg-background"><img src="/logo.svg" alt="" className="w-16 h-16 animate-pulse" /></div>;
  }
  const account = user && !user.is_anonymous ? user : null;
  if (!account && !guest) {
    return <SignIn onGuest={() => { try { localStorage.setItem(GUEST_KEY, "1"); } catch { /* ignore */ } setGuest(true); }} />;
  }
  return (
    <MapHome
      account={account}
      onSignOut={async () => {
        try { localStorage.removeItem(GUEST_KEY); } catch { /* ignore */ }
        setGuest(false);
        await signOut();
      }}
    />
  );
}

// ------------------------------------------------------------------ sign in
function SignIn({ onGuest }: { onGuest: () => void }) {
  const providers = useAuthProviders();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const google = async () => {
    setBusy(true);
    try { await signInWithGoogle(); }
    catch (e) { setBusy(false); toast({ title: "Google sign-in failed", description: e instanceof Error ? e.message : "Try again", variant: "destructive" }); }
  };
  const showApk = /android/i.test(navigator.userAgent) && !isNativeApp();

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center px-6 bg-background text-foreground">
      <img src="/logo.svg" alt="" width={96} height={96} className="w-24 h-24 mb-6 rounded-[26px] shadow-[0_12px_40px_rgba(198,255,61,0.18)]" />
      <h1><img src="/logo-wordmark.svg" alt="mapz" className="h-12 w-auto" /></h1>
      <p className="text-muted-foreground text-center mt-3 mb-10 max-w-xs">Search, directions and live navigation — plus Ride Together for your whole crew.</p>

      <div className="w-full max-w-xs space-y-3">
        {(providers.google || !providers.loaded) && (
          <button onClick={google} disabled={busy || !providers.loaded}
            className="w-full h-12 rounded-full bg-white text-[#1f1f1f] font-semibold flex items-center justify-center gap-3 shadow-lg active:scale-[0.98] transition disabled:opacity-70">
            {busy || !providers.loaded ? <Loader2 className="w-5 h-5 animate-spin" /> : <GoogleG />}
            Continue with Google
          </button>
        )}
        {providers.loaded && providers.guest && (
          <button onClick={onGuest} className="w-full h-12 rounded-full border border-border text-sm font-medium active:scale-[0.98] transition">
            Continue without an account
          </button>
        )}
        {providers.loaded && !providers.google && !providers.guest && (
          <p className="text-sm text-destructive text-center">Sign-in is switched off right now. Please try again later.</p>
        )}
      </div>

      <p className="text-[11px] text-muted-foreground text-center mt-10 max-w-xs flex items-center gap-1.5 justify-center">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> Your location is shared only with riders in your ride.
      </p>
      {showApk && <a href={APK_DOWNLOAD_URL} className="mt-3 text-xs text-primary underline">Get the Android app</a>}
    </div>
  );
}

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
    </svg>
  );
}

// ------------------------------------------------------------------ the map


type Mode = "browse" | "place" | "routes" | "nav";

function MapHome({ account, onSignOut }: { account: User | null; onSignOut: () => void }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const geo = useGeolocation();
  const pos = geo.latitude != null && geo.longitude != null ? { lat: geo.latitude, lng: geo.longitude } : null;

  const googleName = ((account?.user_metadata?.full_name as string) || (account?.user_metadata?.name as string) || "").split(" ")[0];
  const avatar = (account?.user_metadata?.avatar_url as string) || "";
  const [name, setName] = useState(() => getSavedRiderName() || googleName);
  useEffect(() => { if (!name && googleName) setName(googleName); }, [googleName]); // eslint-disable-line react-hooks/exhaustive-deps

  const [mode, setMode] = useState<Mode>("browse");
  const [place, setPlace] = useState<Place | null>(null);
  const [stops, setStops] = useState<Place[]>([]);
  const [search, setSearch] = useState<{ q: string; cat?: string; forStop?: PlanStop[]; forLabel?: PlaceLabel } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saved, setSaved] = useState<SavedPlace[]>(loadSaved);
  const [planner, setPlanner] = useState<PlanStop[] | null>(null);
  const [follow, setFollow] = useState(true);
  const [sheet, setSheet] = useState<null | "join" | "account" | "history" | "name" | "saved">(null);
  const [pendingStart, setPendingStart] = useState(false);
  const [busy, setBusy] = useState<null | "start" | "join">(null);
  const [code, setCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

  // ---------------------------------------------------------------- routing
  const { route, routes, selected, selectRoute, loading: routing, calculateRoute, clearRoute } = useRouting();
  const [opts, setOpts] = useState<{ avoidTolls: boolean; avoidHighways: boolean }>(() => {
    try { return { avoidTolls: false, avoidHighways: false, ...JSON.parse(localStorage.getItem("ride-together:route-opts") || "{}") }; }
    catch { return { avoidTolls: false, avoidHighways: false }; }
  });
  const toggleAvoid = (k: "avoidTolls" | "avoidHighways") => setOpts(o => {
    const n = { ...o, [k]: !o[k] };
    try { localStorage.setItem("ride-together:route-opts", JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  });
  const routeKey = place && (mode === "routes" || mode === "nav")
    ? `${place.lat},${place.lng}|${stops.map(s => `${s.lat},${s.lng}`).join(";")}|${opts.avoidTolls}${opts.avoidHighways}` : "";
  const lastRouteAt = useRef(0);
  const offRoute = useRef(0);

  useEffect(() => {
    if (!routeKey || !place) { if (!routeKey) clearRoute(); return; }
    if (!pos) return;
    lastRouteAt.current = Date.now();
    calculateRoute(pos, place, stops, { alternatives: stops.length === 0 && mode === "routes", ...opts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, pos != null]);

  const progress = useMemo(
    () => (mode === "nav" && route && pos ? routeProgress(route, pos) : null),
    [mode, route, pos?.lat, pos?.lng] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const voice = useVoiceGuidance(progress, route ? `${route.distance}-${route.duration}` : null);
  useWakeLock(mode === "nav");

  // arrival + off-route re-routing while navigating
  useEffect(() => {
    if (mode !== "nav" || !pos || !place) return;
    if (haversine(pos, place) < 40) {
      toast({ title: "🏁 You've arrived", description: place.name });
      voice.speak("You have arrived");
      endTrip();
      return;
    }
    if (!progress || !route) return;
    const tol = Math.max(50, (geo.accuracy ?? 20) * 1.5);
    offRoute.current = progress.offRoute > tol ? offRoute.current + 1 : 0;
    if (offRoute.current >= 2 && Date.now() - lastRouteAt.current > 10000) {
      offRoute.current = 0;
      lastRouteAt.current = Date.now();
      voice.speak("Rerouting");
      const ahead = stops.filter(s => haversine(pos, s) > 60);
      calculateRoute(pos, place, ahead, opts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos?.lat, pos?.lng]);

  // ---------------------------------------------------------------- actions
  const openPlace = (p: Place) => {
    setPlace(p);
    setStops([]);
    setMode("place");
    setFollow(false);
  };
  const pickFromSearch = (pt: NavigationPoint) => {
    const forStop = search?.forStop;
    const forLabel = search?.forLabel;
    setSearch(null);
    if (forLabel) {
      setSaved(l => setLabel(l, { lat: pt.lat, lng: pt.lng, name: pt.name, address: pt.address }, forLabel));
      toast({ title: forLabel === "home" ? "Home saved" : "Work saved", description: pt.name });
    }
    if (forStop) { setPlanner([...forStop, { name: pt.name, lat: pt.lat, lng: pt.lng }]); return; }
    const kind = (pt as NavigationPoint & { kind?: string }).kind;
    openPlace({ lat: pt.lat, lng: pt.lng, name: pt.name, address: [kind, pt.address].filter(Boolean).join(" · ") || undefined });
  };
  const pickOnMap = (p: PickedPlace) => {
    if (mode === "nav" || mode === "routes") return;
    openPlace({ lat: p.lat, lng: p.lng, name: p.name || "Dropped pin", address: p.kind });
  };
  const directions = () => {
    if (!pos) { toast({ title: "Waiting for your location…", description: "Turn on location to get directions." }); return; }
    setMode("routes");
  };
  const startTrip = () => {
    setMode("nav");
    setFollow(true);
    voice.speak("Starting route");
  };
  const endTrip = () => {
    setMode("browse");
    setPlace(null);
    setStops([]);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  };
  // Your places (Home / Work / starred)
  const home = labelled(saved, "home"), work = labelled(saved, "work");
  const goLabel = (label: PlaceLabel) => {
    const p = labelled(saved, label);
    if (p) openPlace({ lat: p.lat, lng: p.lng, name: label === "home" ? "Home" : "Work", address: p.name });
    else setSearch({ q: "", forLabel: label });
  };
  const placeSaved = place ? isSaved(saved, place) : false;
  const toggleStar = (p: Place) => {
    const was = isSaved(saved, p);
    setSaved(l => toggleSaved(l, p));
    toast({ title: was ? "Removed from Saved" : "Saved ⭐", description: p.name });
  };
  const shareApp = async () => {
    const url = location.origin;
    const text = "mapz — maps, but make it a ride. Directions + live group rides with your crew.";
    try {
      if (navigator.share) await navigator.share({ title: "mapz", text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); toast({ title: "Link copied" }); }
    } catch { /* cancelled */ }
  };

  const share = async (p: Place) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
    try {
      if (navigator.share) await navigator.share({ title: p.name, text: p.name, url });
      else { await navigator.clipboard.writeText(`${p.name} ${url}`); toast({ title: "Link copied" }); }
    } catch { /* cancelled */ }
  };

  // Ride Together: start a group ride (optionally to the place on screen) or join one
  const needName = () => {
    const n = name.trim();
    if (n) { saveRiderName(n); return n; }
    setSheet("name");
    return null;
  };
  const startRide = async () => {
    const n = needName();
    if (!n) { setPendingStart(true); return; }
    setBusy("start");
    try {
      const dest = place && mode !== "browse" ? place : null;
      if (dest) sessionStorage.setItem(PENDING_DEST_KEY, JSON.stringify({ lat: dest.lat, lng: dest.lng, address: dest.name }));
      else sessionStorage.removeItem(PENDING_DEST_KEY);
      const { groupId, code: c } = await createGroup(dest ? `Ride to ${dest.name}`.slice(0, 40) : `${n}'s ride`, n);
      setCurrentRide({ groupId, code: c });
      navigate(`/session?groupId=${groupId}`, { replace: true });
    } catch (e) {
      toast({ title: "Couldn't start the ride", description: (e as Error).message, variant: "destructive" });
      setBusy(null);
    }
  };
  const joinRide = async () => {
    const n = needName();
    if (!n || code.length < 4) return;
    setBusy("join");
    setJoinError(null);
    if (!navigator.onLine) { setJoinError("You're offline. Connect to the internet to join."); setBusy(null); return; }
    try {
      const { groupId } = await joinGroup(code, n);
      setCurrentRide({ groupId });
      navigate(`/session?groupId=${groupId}`, { replace: true });
    } catch (e) {
      setJoinError((e as Error).message || "Couldn't join that ride. Check the code and try again.");
      setBusy(null);
    }
  };

  // ---------------------------------------------------------------- map data
  const me: Rider[] = pos ? [{
    id: "me", name: name || "You", avatar,
    location: { lat: pos.lat, lng: pos.lng, speed: geo.speed || 0, heading: geo.heading || 0, accuracy: geo.accuracy || 0, timestamp: Date.now() },
    stats: { eta: "", distanceToDest: 0, isOnline: true, batteryLevel: 100 },
    breadcrumbs: [],
  } as Rider] : [];
  const showingRoute = mode === "routes" || mode === "nav";
  const chips = useMemo(() => (mode === "routes" ? routeChipsFor(routes, selected) : undefined), [mode, routes, selected]);

  const turn = progress ? {
    id: String(progress.stepIndex),
    type: maneuverToTurnType(progress.step.maneuver.type, progress.step.maneuver.modifier),
    instruction: progress.step.instruction,
    distance: formatDistance(progress.distanceToTurn),
    isNext: true,
  } : null;
  const remaining = progress ? progress.remainingDuration : route?.duration ?? 0;
  const arrival = new Date(Date.now() + remaining * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const sheetBottom = mode === "browse" ? 24 : mode === "place" ? 200 : mode === "nav" ? 110 : 340;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-background text-foreground">
      <LiveMap
        riders={me}
        currentUserId="me"
        solo
        followMode={follow}
        onToggleFollow={() => setFollow(f => !f)}
        onUserGesture={() => setFollow(false)}
        heading={geo.heading}
        accuracy={geo.accuracy}
        isLoadingLocation={geo.loading}
        destination={showingRoute && place ? { lat: place.lat, lng: place.lng, address: place.name } : null}
        waypoints={showingRoute ? stops.map((s, i) => ({ id: `s${i}`, name: s.name, lat: s.lat, lng: s.lng, type: "custom" as const })) : []}
        routeGeometry={showingRoute ? route?.geometry ?? null : null}
        alternativeRoutes={mode === "routes" ? routes.map((r, i) => ({ index: i, geometry: r.geometry })).filter(a => a.index !== selected) : undefined}
        onSelectAlternative={selectRoute}
        routeChips={chips}
        navigating={mode === "nav"}
        onPickPlace={pickOnMap}
        selectedPlace={mode === "place" && place ? { lat: place.lat, lng: place.lng, name: place.name } : null}
        recenterBottom={sheetBottom}
        controlsTop={mode === "nav" ? 112 : 128}
        className="absolute inset-0"
      />

      {/* ---------------- top: search bar + category chips (browse / place) */}
      {(mode === "browse" || mode === "place") && (
        <div className="absolute top-0 inset-x-0 z-10 pt-[max(env(safe-area-inset-top),12px)] px-3 space-y-2">
          <div className="h-12 rounded-full bg-background shadow-lg border border-border/60 flex items-center pl-1 pr-1.5 gap-1">
            <button onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen}
              className="w-11 h-11 rounded-full flex items-center justify-center text-foreground active:bg-secondary/60 shrink-0">
              <Menu className="w-5 h-5" />
            </button>
            <button onClick={() => setSearch({ q: "" })} className="flex-1 min-w-0 flex items-center gap-2.5 text-left h-full" aria-label="Search places">
              <Search className="w-4 h-4 text-muted-foreground shrink-0" />
              <span className={`truncate ${mode === "place" && place ? "text-foreground" : "text-muted-foreground"}`}>
                {mode === "place" && place ? place.name : "Search mapz"}
              </span>
            </button>
            {mode === "place" && (
              <button onClick={endTrip} aria-label="Clear" className="w-9 h-9 flex items-center justify-center text-muted-foreground"><X className="w-5 h-5" /></button>
            )}
            <button onClick={() => setSheet("account")} aria-label="Your account" className="w-9 h-9 rounded-full overflow-hidden bg-primary/20 flex items-center justify-center shrink-0">
              {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                : <span className="text-sm font-bold text-primary">{(name || "?").charAt(0).toUpperCase()}</span>}
            </button>
          </div>
          {mode === "browse" && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-3 px-3 pb-1">
              <button onClick={() => goLabel("home")} className="h-8 px-3 rounded-full bg-background shadow border border-border/60 text-sm whitespace-nowrap flex items-center gap-1.5 active:scale-95 transition-transform">
                <HomeIcon className="w-3.5 h-3.5 text-primary" /> {home ? "Home" : "Set home"}
              </button>
              <button onClick={() => goLabel("work")} className="h-8 px-3 rounded-full bg-background shadow border border-border/60 text-sm whitespace-nowrap flex items-center gap-1.5 active:scale-95 transition-transform">
                <Briefcase className="w-3.5 h-3.5 text-primary" /> {work ? "Work" : "Set work"}
              </button>
              {saved.length > 0 && (
                <button onClick={() => setSheet("saved")} className="h-8 px-3 rounded-full bg-background shadow border border-border/60 text-sm whitespace-nowrap flex items-center gap-1.5 active:scale-95 transition-transform">
                  <Star className="w-3.5 h-3.5 text-yellow-400 fill-yellow-400" /> Saved
                </button>
              )}
              {CATEGORIES.map(c => (
                <button key={c.id} onClick={() => setSearch({ q: "", cat: c.id })}
                  className="h-8 px-3 rounded-full bg-background shadow border border-border/60 text-sm whitespace-nowrap active:scale-95 transition-transform">
                  {c.emoji} {c.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- top: "Your location → place" while choosing a route */}
      {mode === "routes" && place && (
        <div className="absolute top-0 inset-x-0 z-10 pt-[max(env(safe-area-inset-top),12px)] px-3">
          <div className="rounded-2xl bg-background shadow-lg border border-border/60 p-2 flex items-center gap-2">
            <button onClick={() => setMode("place")} aria-label="Back" className="w-9 h-9 flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button>
            <div className="flex-1 min-w-0 text-sm">
              <p className="truncate text-muted-foreground"><span className="inline-block w-2 h-2 rounded-full bg-blue-500 mr-2" />Your location</p>
              {stops.map((s, i) => <p key={i} className="truncate text-muted-foreground"><span className="inline-block w-2 h-2 rounded-full bg-muted-foreground mr-2" />{s.name}</p>)}
              <p className="truncate font-medium"><MapPin className="inline w-3.5 h-3.5 text-red-500 mr-1 -ml-0.5" />{place.name}</p>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- top: next turn while navigating */}
      {mode === "nav" && (
        <div className="absolute top-0 inset-x-0 z-10 pt-[max(env(safe-area-inset-top),10px)] px-3">
          {turn ? <TurnByTurnCompact currentInstruction={turn} distanceToTurn={turn.distance} className="!bg-emerald-700 !text-white [&_p]:!text-white shadow-xl" />
            : <div className="glass-card px-4 py-3 text-sm">{routing ? "Finding the way…" : "Head towards the route"}</div>}
        </div>
      )}

      {/* location off */}
      {geo.error && !pos && (
        <button onClick={() => geo.retry()} className="absolute left-3 right-3 z-10 top-[120px] glass-card p-3 flex items-center gap-3 text-left text-sm">
          <LocateOff className="w-5 h-5 text-destructive shrink-0" />
          <span className="flex-1">Location is off. Turn it on to see where you are. <span className="text-primary font-medium">Try again</span></span>
        </button>
      )}

      {/* ---------------- bottom: a place */}
      {mode === "place" && place && (
        <div className="absolute bottom-0 inset-x-0 z-10 pb-[max(env(safe-area-inset-bottom),10px)] px-3 animate-slide-up">
          <div className="rounded-3xl bg-background shadow-2xl border border-border/60 p-4">
            <p className="font-display text-xl font-bold leading-tight line-clamp-2">{place.name}</p>
            <p className="text-sm text-muted-foreground mt-0.5 truncate">
              {[place.address, pos ? `${formatDistance(haversine(pos, place))} away` : null].filter(Boolean).join(" · ")}
            </p>
            <div className="flex gap-2 mt-4 overflow-x-auto no-scrollbar">
              <button onClick={directions} className="h-10 px-4 rounded-full bg-blue-600 text-white font-semibold text-sm flex items-center gap-2 shrink-0 active:scale-[0.98]">
                <Navigation className="w-4 h-4" /> Directions
              </button>
              <button onClick={startRide} disabled={busy !== null} className="h-10 px-4 rounded-full bg-primary text-primary-foreground font-semibold text-sm flex items-center gap-2 shrink-0 active:scale-[0.98] disabled:opacity-60">
                {busy === "start" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bike className="w-4 h-4" />} Ride here with friends
              </button>
              <button onClick={() => toggleStar(place)} aria-pressed={placeSaved} className="h-10 px-4 rounded-full border border-border text-sm flex items-center gap-2 shrink-0">
                <Star className={`w-4 h-4 ${placeSaved ? "text-yellow-400 fill-yellow-400" : ""}`} /> {placeSaved ? "Saved" : "Save"}
              </button>
              <button onClick={() => share(place)} className="h-10 px-4 rounded-full border border-border text-sm flex items-center gap-2 shrink-0">
                <Share2 className="w-4 h-4" /> Share
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- bottom: route choices */}
      {mode === "routes" && place && !planner && (
        <RouteChooser
          routes={routes}
          selected={selected}
          destinationName={place.name}
          avoidTolls={opts.avoidTolls}
          avoidHighways={opts.avoidHighways}
          loading={routing || !pos}
          forGroup={false}
          onSelect={selectRoute}
          onToggleAvoid={toggleAvoid}
          onEditStops={() => setPlanner([...stops.map(s => ({ name: s.name, lat: s.lat, lng: s.lng })), { name: place.name, lat: place.lat, lng: place.lng }])}
          onStart={startTrip}
          onClose={() => setMode("place")}
        />
      )}
      {planner && (
        <RoutePlanner
          initial={planner}
          forGroup={false}
          onAddStop={(current) => { setPlanner(null); setSearch({ q: "", forStop: current }); }}
          onApply={(list) => {
            setPlanner(null);
            if (!list.length) return;
            const last = list[list.length - 1];
            setStops(list.slice(0, -1).map(s => ({ lat: s.lat, lng: s.lng, name: s.name })));
            setPlace({ lat: last.lat, lng: last.lng, name: last.name });
            setMode("routes");
          }}
          onClose={() => setPlanner(null)}
        />
      )}

      {/* ---------------- bottom: navigating */}
      {mode === "nav" && (
        <>
          {voice.supported && (
            <button onClick={voice.toggle} aria-label={voice.enabled ? "Mute voice" : "Unmute voice"}
              className="absolute right-3 z-10 w-11 h-11 rounded-full bg-background shadow-lg border border-border/60 flex items-center justify-center"
              style={{ bottom: sheetBottom + 64 }}>
              {voice.enabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-muted-foreground" />}
            </button>
          )}
          <div className="absolute bottom-0 inset-x-0 z-10 pb-[max(env(safe-area-inset-bottom),10px)] px-3">
            <div className="rounded-3xl bg-background shadow-2xl border border-border/60 p-3 flex items-center gap-3">
              <button onClick={endTrip} aria-label="End directions" className="w-11 h-11 rounded-full bg-destructive/15 text-destructive flex items-center justify-center shrink-0"><X className="w-5 h-5" /></button>
              <div className="flex-1 min-w-0 text-center">
                <p className="text-xl font-bold text-emerald-500 leading-tight">{formatDuration(remaining)}</p>
                <p className="text-xs text-muted-foreground">{formatDistance(progress?.remainingDistance ?? route?.distance ?? 0)} · arrive {arrival}</p>
              </div>
              <button onClick={startRide} disabled={busy !== null} aria-label="Invite friends to ride along"
                className="h-11 px-3 rounded-full bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-60">
                {busy === "start" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bike className="w-4 h-4" />} Ride with friends
              </button>
            </div>
          </div>
        </>
      )}

      {/* ---------------- sheets */}
      {sheet && <div className="absolute inset-0 z-30 bg-black/40" onClick={() => { setSheet(null); setPendingStart(false); }} />}

      {sheet === "join" && (
        <BottomCard onClose={() => setSheet(null)} title="Join a ride">
          <p className="text-sm text-muted-foreground mb-3">Type the 6-letter code your friend shared.</p>
          <input
            autoFocus inputMode="text" autoCapitalize="characters" aria-label="Ride code"
            value={code} onChange={e => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6)); setJoinError(null); }}
            aria-invalid={!!joinError} aria-describedby={joinError ? "join-error" : undefined}
            onKeyDown={e => e.key === "Enter" && joinRide()}
            placeholder="ABC123"
            className="w-full h-14 rounded-2xl bg-secondary text-center font-mono text-2xl tracking-[0.4em] uppercase outline-none focus:ring-2 focus:ring-primary"
          />
          {joinError && <p id="join-error" role="alert" className="mt-2 text-sm text-destructive">{joinError}</p>}
          <button onClick={joinRide} disabled={code.length < 4 || busy !== null}
            className="mt-3 w-full h-12 rounded-full bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
            {busy === "join" ? <Loader2 className="w-5 h-5 animate-spin" /> : "Join ride"}
          </button>
        </BottomCard>
      )}

      {sheet === "name" && (
        <BottomCard onClose={() => { setSheet(null); setPendingStart(false); }} title="What should your crew call you?">
          <input autoFocus value={name} maxLength={30} onChange={e => setName(e.target.value)} placeholder="Your name" aria-label="Your name"
            onKeyDown={e => { if (e.key === "Enter" && name.trim()) { saveRiderName(name.trim()); setSheet(pendingStart ? null : "join"); if (pendingStart) { setPendingStart(false); setTimeout(startRide, 0); } } }}
            className="w-full h-12 rounded-2xl bg-secondary px-4 text-lg outline-none focus:ring-2 focus:ring-primary" />
          <button disabled={!name.trim()} onClick={() => { saveRiderName(name.trim()); if (pendingStart) { setPendingStart(false); setSheet(null); setTimeout(startRide, 0); } else setSheet("join"); }}
            className="mt-3 w-full h-12 rounded-full bg-primary text-primary-foreground font-semibold disabled:opacity-50">Continue</button>
        </BottomCard>
      )}

      {sheet === "account" && (
        <AccountSheet
          account={account} avatar={avatar} name={name}
          onName={(n) => { setName(n); saveRiderName(n); }}
          onHistory={() => setSheet("history")}
          onClose={() => setSheet(null)}
          onSignOut={onSignOut}
        />
      )}
      {sheet === "history" && <div className="absolute inset-0 z-40"><RideHistory onClose={() => setSheet(null)} /></div>}

      {sheet === "saved" && (
        <SavedSheet
          saved={saved} pos={pos}
          onOpen={(sp) => { setSheet(null); openPlace({ lat: sp.lat, lng: sp.lng, name: sp.label ? (sp.label === "home" ? "Home" : "Work") : sp.name, address: sp.label ? sp.name : sp.address }); }}
          onChange={(label) => { setSheet(null); setSearch({ q: "", forLabel: label }); }}
          onRemove={(sp) => setSaved(l => removeSaved(l, sp))}
          onClose={() => setSheet(null)}
        />
      )}

      <SideMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        account={account} avatar={avatar} name={name}
        starting={busy === "start"}
        homeName={home?.name} workName={work?.name}
        savedCount={saved.filter(x => !x.label).length}
        onStartRide={startRide}
        onJoinRide={() => setSheet(name.trim() ? "join" : "name")}
        onHistory={() => setSheet("history")}
        onHome={() => goLabel("home")}
        onWork={() => goLabel("work")}
        onSaved={() => setSheet("saved")}
        onShareApp={shareApp}
        onProfile={() => setSheet("account")}
        onAdmin={() => navigate("/admin")}
        onSignOut={onSignOut}
      />

      {search && (
        <div className="absolute inset-0 z-40">
          <NavigationSearch
            initialQuery={search.q}
            initialCategory={search.cat}
            onSelectDestination={pickFromSearch}
            onGoToLocation={() => { setSearch(null); setFollow(true); }}
            onClose={() => { const f = search.forStop; setSearch(null); if (f) setPlanner(f); }}
            userLocation={pos}
          />
        </div>
      )}
    </div>
  );
}

function SavedSheet({ saved, pos, onOpen, onChange, onRemove, onClose }: {
  saved: SavedPlace[]; pos: { lat: number; lng: number } | null;
  onOpen: (p: SavedPlace) => void; onChange: (l: PlaceLabel) => void; onRemove: (p: SavedPlace) => void; onClose: () => void;
}) {
  const starred = saved.filter(p => !p.label);
  const far = (p: SavedPlace) => (pos ? formatDistance(haversine(pos, p)) : undefined);
  const Label = ({ label }: { label: PlaceLabel }) => {
    const p = saved.find(x => x.label === label);
    return (
      <div className="flex items-center gap-3 min-h-14">
        <button onClick={() => (p ? onOpen(p) : onChange(label))} className="flex-1 min-w-0 flex items-center gap-3 text-left">
          <span className="w-10 h-10 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
            {label === "home" ? <HomeIcon className="w-5 h-5 text-primary" /> : <Briefcase className="w-5 h-5 text-primary" />}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{label === "home" ? "Home" : "Work"}</span>
            <span className="block text-xs text-muted-foreground truncate">{p ? [p.name, far(p)].filter(Boolean).join(" · ") : "Tap to set"}</span>
          </span>
        </button>
        {p && <button onClick={() => onChange(label)} aria-label={`Change ${label}`} className="w-11 h-11 rounded-full flex items-center justify-center text-muted-foreground"><Pencil className="w-4 h-4" /></button>}
      </div>
    );
  };
  return (
    <BottomCard title="Your places" onClose={onClose}>
      <div className="max-h-[60dvh] overflow-y-auto -mx-1 px-1">
        <Label label="home" />
        <Label label="work" />
        <p className="mt-3 mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Saved</p>
        {starred.length === 0 && <p className="text-sm text-muted-foreground py-3">Tap Save on any place and it shows up here.</p>}
        {starred.map(p => (
          <div key={`${p.lat},${p.lng}`} className="flex items-center gap-3 min-h-14">
            <button onClick={() => onOpen(p)} className="flex-1 min-w-0 flex items-center gap-3 text-left">
              <span className="w-10 h-10 rounded-full bg-yellow-400/15 flex items-center justify-center shrink-0"><Star className="w-5 h-5 text-yellow-400 fill-yellow-400" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold truncate">{p.name}</span>
                <span className="block text-xs text-muted-foreground truncate">{[p.address, far(p)].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            <button onClick={() => onRemove(p)} aria-label={`Remove ${p.name}`} className="w-11 h-11 rounded-full flex items-center justify-center text-muted-foreground"><X className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
    </BottomCard>
  );
}

function BottomCard({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pb-[max(env(safe-area-inset-bottom),12px)] px-3 animate-slide-up" role="dialog" aria-label={title}>
      <div className="rounded-3xl bg-background shadow-2xl border border-border/60 p-5">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center"><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AccountSheet({ account, avatar, name, onName, onHistory, onClose, onSignOut }: {
  account: User | null; avatar: string; name: string;
  onName: (n: string) => void; onHistory: () => void; onClose: () => void; onSignOut: () => void;
}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(name);
  const [isAdmin, setIsAdmin] = useState(false);
  const { canInstall } = useInstallPrompt();
  const showApk = /android/i.test(navigator.userAgent) && !isNativeApp();

  useEffect(() => {
    if (!account) return;
    (supabase.rpc as unknown as (f: string) => Promise<{ data: unknown; error: unknown }>)("admin_whoami")
      .then(({ data, error }) => setIsAdmin(!error && data === true), () => {});
  }, [account]);

  const save = useCallback(() => { const n = draft.trim(); if (n && n !== name) onName(n.slice(0, 30)); }, [draft, name, onName]);

  const Row = ({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) => (
    <button onClick={onClick} className="w-full h-12 flex items-center gap-3 px-1 text-left active:bg-secondary/60 rounded-xl">
      <span className="w-8 flex justify-center text-muted-foreground">{icon}</span>
      <span className="flex-1 text-sm font-medium">{label}</span>
      <ChevronRight className="w-4 h-4 text-muted-foreground" />
    </button>
  );

  return (
    <BottomCard title="You" onClose={() => { save(); onClose(); }}>
      <div className="flex items-center gap-3 mb-4">
        <div className="w-12 h-12 rounded-full overflow-hidden bg-primary/20 flex items-center justify-center shrink-0">
          {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            : <span className="font-bold text-primary">{(name || "?").charAt(0).toUpperCase()}</span>}
        </div>
        <div className="flex-1 min-w-0">
          <input value={draft} onChange={e => setDraft(e.target.value)} onBlur={save} maxLength={30} aria-label="Your name shown to your crew"
            className="w-full bg-transparent font-semibold outline-none border-b border-transparent focus:border-primary" placeholder="Your name" />
          <p className="text-xs text-muted-foreground truncate">{account?.email ?? "Using without an account"}</p>
        </div>
      </div>
      <div className="divide-y divide-border/60">
        <Row icon={<History className="w-5 h-5" />} label="Your rides" onClick={onHistory} />
        {canInstall && <Row icon={<Download className="w-5 h-5" />} label="Install the app" onClick={() => promptInstall()} />}
        {showApk && <Row icon={<Download className="w-5 h-5" />} label="Get the Android app" onClick={() => { location.href = APK_DOWNLOAD_URL; }} />}
        {isAdmin && <Row icon={<ShieldCheck className="w-5 h-5" />} label="Admin dashboard" onClick={() => navigate("/admin")} />}
        <Row icon={<LogOut className="w-5 h-5" />} label={account ? "Sign out" : "Sign in with Google"} onClick={onSignOut} />
      </div>
      <p className="mt-3 text-center text-[11px] text-muted-foreground">
        Version {__APP_VERSION__.slice(2, 12)} · updated {(() => {
          const v = __APP_VERSION__; // YYYYMMDDHHMMSS (UTC), set at build time
          const d = new Date(Date.UTC(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8), +v.slice(8, 10), +v.slice(10, 12)));
          return isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
        })()}
      </p>
    </BottomCard>
  );
}
