import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { GroupProvider, useGroup } from "@/contexts/GroupContext";
import { GroupHeader } from "@/components/GroupHeader";
import { LiveMap } from "@/components/LiveMap";
import { SpeedDisplay } from "@/components/SpeedDisplay";
import { StatsBar } from "@/components/StatsBar";
import { RiderCard } from "@/components/RiderCard";
import { AlertButton } from "@/components/AlertButton";
import { VoiceChat } from "@/components/VoiceChat";
import { QuickActions } from "@/components/QuickActions";
import { NavigationSearch } from "@/components/NavigationSearch";
import { WeatherWidget } from "@/components/WeatherWidget";
import { SettingsPanel } from "@/components/SettingsPanel";
import { GroupChat } from "@/components/GroupChat";
import { RideRecorder } from "@/components/RideRecorder";
import { WaypointManager } from "@/components/WaypointManager";
import { RideHistory } from "@/components/RideHistory";
import { TurnByTurn, TurnByTurnCompact } from "@/components/TurnByTurn";
import type { PickedPlace } from "@/components/LiveMap";
import { useVoiceGuidance } from "@/hooks/useVoiceGuidance";
import { LocationPermissionPrompt } from "@/components/LocationPermissionPrompt";
import { useToast } from "@/hooks/use-toast";
import { useRouting, formatDistance, formatDuration } from "@/hooks/useRouting";
import { useWeather } from "@/hooks/useWeather";
import { useGroupMessages, type ChatMessage } from "@/hooks/useGroupMessages";
import { haversine, maneuverToTurnType, routeProgress } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { ChevronUp, ChevronDown, Users, Mic, MessageCircle, History, Route, Loader2, AlertTriangle, Volume2, VolumeX, X, Navigation, Plus, Share2 } from "lucide-react";
import type { Group, NavigationPoint, Waypoint } from "@/types";

// Create mock data dynamically based on user's actual location
function createMockGroup(userLat?: number | null, userLng?: number | null): Group {
  // Use user's actual location or default to a neutral position
  const lat = userLat ?? 0;
  const lng = userLng ?? 0;
  
  return {
    id: "demo",
    name: "Demo Ride",
    code: "DEMO01",
    leaderId: "1",
    destination: userLat && userLng ? { lat: lat + 0.05, lng: lng + 0.05, address: "Destination" } : null,
    speedLimit: 80,
    status: "active",
    riders: [
      { 
        id: "1", 
        name: "You", 
        location: { lat, lng, speed: 0, heading: 0, accuracy: 10, timestamp: Date.now() }, 
        stats: { eta: "--", distanceToDest: 0, isOnline: true, batteryLevel: 85 }, 
        breadcrumbs: [] 
      },
      { 
        id: "2", 
        name: "Jordan", 
        location: { lat: lat - 0.002, lng: lng + 0.001, speed: 0, heading: 0, accuracy: 15, timestamp: Date.now() }, 
        stats: { eta: "--", distanceToDest: 0, isOnline: true, batteryLevel: 62 }, 
        breadcrumbs: [] 
      },
    ],
    createdAt: Date.now(),
    waypoints: []
  };
}

function SessionContent() {
  const {
    group, riders, currentRiderId, groupId, isLeader, loading, error, geolocation,
    setDestination, addWaypoint, removeWaypoint,
  } = useGroup();
  const navigate = useNavigate();
  const [followMode, setFollowMode] = useState(true);
  const [showRiderList, setShowRiderList] = useState(false);
  const [showVoiceChat, setShowVoiceChat] = useState(false);
  const [showNavSearch, setShowNavSearch] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showWaypoints, setShowWaypoints] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [localWaypoints, setLocalWaypoints] = useState<Waypoint[]>([]);
  const [localDestination, setLocalDestination] = useState<Group['destination']>(null);
  const { toast } = useToast();

  const isLive = !!group;
  const userPos = geolocation.latitude != null && geolocation.longitude != null
    ? { lat: geolocation.latitude, lng: geolocation.longitude }
    : null;

  // Demo group follows the user's real location
  const mockGroup = useMemo(
    () => createMockGroup(geolocation.latitude, geolocation.longitude),
    // only rebuild the demo once we first get a location
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geolocation.latitude != null]
  );
  const activeGroup = group || mockGroup;

  // Shared destination from the group, or a personal one (demo / non-leaders)
  const destination = localDestination ?? activeGroup.destination;
  const waypoints = isLive ? activeGroup.waypoints || [] : localWaypoints;

  // ---- Routing (OSRM, free) -------------------------------------------------
  const { route, calculateRoute, clearRoute } = useRouting();
  const [navActive, setNavActive] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<PickedPlace | null>(null);
  const lastRouteAt = useRef(0);
  const offRouteCount = useRef(0);
  const visitedStops = useRef(new Set<string>());
  const arrivedFor = useRef<string | null>(null);

  const routeKey = destination
    ? `${destination.lat},${destination.lng}|${waypoints.map(w => `${w.lat},${w.lng}`).join(';')}`
    : '';

  // stops still ahead of us (skip ones we've already passed so rerouting doesn't send us back)
  const pendingStops = () => waypoints.filter(w => !visitedStops.current.has(w.id));

  // New destination (set by you or the leader) → start guidance
  useEffect(() => {
    visitedStops.current.clear();
    setNavActive(!!destination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination?.lat, destination?.lng]);

  // Route whenever the target/stops change, or once we first get a GPS fix
  useEffect(() => {
    if (!destination) { clearRoute(); return; }
    if (!userPos) return;
    lastRouteAt.current = Date.now();
    offRouteCount.current = 0;
    calculateRoute(userPos, destination, pendingStops());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, userPos != null]);

  const progress = useMemo(
    () => (route && userPos ? routeProgress(route, userPos) : null),
    [route, userPos?.lat, userPos?.lng] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const voice = useVoiceGuidance(navActive ? progress : null, route ? `${route.distance}-${route.duration}` : null);

  // Off-route → reroute (like Google): two bad fixes in a row, at most every 10 s
  useEffect(() => {
    if (!userPos || !destination) return;
    // mark stops we've reached
    for (const w of waypoints) {
      if (haversine(userPos, w) < 60) visitedStops.current.add(w.id);
    }
    // arrival
    if (haversine(userPos, destination) < 40 && arrivedFor.current !== routeKey) {
      arrivedFor.current = routeKey;
      toast({ title: "🏁 You've arrived", description: destination.address });
      return;
    }
    if (!progress || !route) return;
    const tolerance = Math.max(50, (geolocation.accuracy ?? 20) * 1.5);
    offRouteCount.current = progress.offRoute > tolerance ? offRouteCount.current + 1 : 0;
    if (offRouteCount.current >= 2 && Date.now() - lastRouteAt.current > 10000) {
      offRouteCount.current = 0;
      lastRouteAt.current = Date.now();
      if (navActive) voice.speak("Rerouting");
      calculateRoute(userPos, destination, pendingStops());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userPos?.lat, userPos?.lng]);

  const toTurn = (st: { maneuver: { type: string; modifier?: string }; instruction: string }, id: string, dist: number) => ({
    id,
    type: maneuverToTurnType(st.maneuver.type, st.maneuver.modifier),
    instruction: st.instruction,
    distance: formatDistance(dist),
    isNext: false,
  });
  const turnInstruction = progress ? { ...toTurn(progress.step, String(progress.stepIndex), progress.distanceToTurn), isNext: true } : null;
  const upcomingTurns = route && progress
    ? route.steps.slice(progress.stepIndex + 1).map((st, i) => toTurn(st, String(progress.stepIndex + 1 + i), st.distance))
    : [];
  const navigating = navActive && !!route && !!destination;

  const endNavigation = () => {
    setNavActive(false);
    setShowSteps(false);
    if (localDestination) setLocalDestination(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  // ---- Riders (demo riders follow you; live riders get distance/ETA) ------
  const baseRiders = riders.length > 0 ? riders : mockGroup.riders.map((rider, index) => {
    if (index === 0 && userPos) {
      return {
        ...rider,
        location: { ...rider.location, lat: userPos.lat, lng: userPos.lng, speed: geolocation.speed || 0, heading: geolocation.heading || 0 },
      };
    }
    return rider;
  });

  const activeRiders = baseRiders.map(r => {
    if (!destination || (r.location.lat === 0 && r.location.lng === 0)) return r;
    const km = haversine(r.location, destination) / 1000;
    const eta = r.location.speed > 5 ? formatDuration((km / r.location.speed) * 3600) : '--';
    return { ...r, stats: { ...r.stats, distanceToDest: Math.round(km * 10) / 10, eta } };
  });

  const currentUserId = currentRiderId || "1";
  const currentSpeed = geolocation.speed || 0;
  const ridersOnline = activeRiders.filter(r => r.stats.isOnline).length;
  const hasLocationError = geolocation.error && !geolocation.latitude;

  const weather = useWeather(geolocation.latitude, geolocation.longitude);

  const etaText = progress ? formatDuration(progress.remainingDuration)
    : route ? formatDuration(route.duration) : '--';
  const distanceKm = progress ? progress.remainingDistance / 1000
    : route ? route.distance / 1000
    : destination && userPos ? haversine(userPos, destination) / 1000 : 0;

  // ---- Chat + alerts -------------------------------------------------------
  const handleIncomingAlert = useCallback((msg: ChatMessage) => {
    const isSos = msg.type === 'sos';
    toast({
      title: isSos ? `🚨 SOS from ${msg.senderName}` : `✋ ${msg.senderName} asked the group to wait`,
      description: msg.lat != null && msg.lng != null ? `${msg.content} · tap the chat to see their location` : msg.content,
      variant: isSos ? "destructive" : "default",
    });
    try { navigator.vibrate?.(isSos ? [300, 100, 300, 100, 300] : 200); } catch { /* unsupported */ }
  }, [toast]);

  const { messages, send, unread, markRead } = useGroupMessages({
    groupId,
    currentRiderId,
    riders: activeRiders,
    enabled: isLive,
    onAlert: handleIncomingAlert,
  });

  const mapsLink = (p: { lat: number; lng: number }) => `https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;

  const sendAlert = async (type: 'sos' | 'wait_for_me') => {
    const isSos = type === 'sos';
    if (!isLive) {
      toast({ title: isSos ? "🚨 SOS (demo)" : "✋ Wait alert (demo)", description: "Start or join a ride to alert real riders.", variant: isSos ? "destructive" : "default" });
      return;
    }
    try {
      const text = isSos ? "Needs help!" : "Wait for me!";
      await send(userPos ? `${text} ${mapsLink(userPos)}` : text, type, userPos);
      toast({ title: isSos ? "🚨 SOS Alert Sent!" : "✋ Wait Alert Sent", description: "Everyone in the ride has been notified.", variant: isSos ? "destructive" : "default" });
    } catch (err) {
      toast({ title: "Alert failed", description: (err as Error).message, variant: "destructive" });
    }
  };

  const handleShareCode = async () => {
    const link = `${window.location.origin}/session?code=${activeGroup.code}`;
    const text = `Join my ride "${activeGroup.name}" on Ride Together — code ${activeGroup.code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Ride Together", text, url: link });
        return;
      }
    } catch { /* user cancelled share sheet */ return; }
    await navigator.clipboard?.writeText(`${text}\n${link}`);
    toast({ title: "Invite copied!", description: `Share code "${activeGroup.code}" with riders.` });
  };

  const handleShareLocation = async () => {
    if (!userPos) { toast({ title: "Location not available yet" }); return; }
    if (!isLive) { handleShareCode(); return; }
    try {
      await send(`📍 My location: ${mapsLink(userPos)}`, 'location', userPos);
      toast({ title: "Location shared in chat" });
    } catch (err) {
      toast({ title: "Couldn't share location", description: (err as Error).message, variant: "destructive" });
    }
  };

  const applyDestination = async (dest: NonNullable<Group['destination']>) => {
    if (isLive && isLeader) {
      try {
        await setDestination(dest);
        setLocalDestination(null);
        toast({ title: "Destination set for the group", description: dest.address });
        send(`🏁 New destination: ${dest.address}`, 'text').catch(() => {});
      } catch (err) {
        toast({ title: "Couldn't update destination", description: (err as Error).message, variant: "destructive" });
      }
    } else {
      setLocalDestination(dest);
      toast({ title: "Destination set", description: isLive ? `${dest.address} (only you — the leader sets the group destination)` : dest.address });
    }
  };

  const handleSelectDestination = (point: NavigationPoint) => {
    setShowNavSearch(false);
    applyDestination({ lat: point.lat, lng: point.lng, address: point.name });
  };

  const findNearby = (query: string) => {
    const at = userPos ? `/@${userPos.lat},${userPos.lng},14z` : '';
    window.open(`https://www.google.com/maps/search/${encodeURIComponent(query)}${at}`, '_blank', 'noopener');
  };

  const handleAddWaypoint = async (wp: Omit<Waypoint, 'id'>) => {
    if (!isLive) { setLocalWaypoints(prev => [...prev, { ...wp, id: Date.now().toString() }]); return; }
    try { await addWaypoint(wp); toast({ title: "Waypoint added", description: wp.name }); }
    catch (err) { toast({ title: "Couldn't add waypoint", description: (err as Error).message, variant: "destructive" }); }
  };

  const handleRemoveWaypoint = async (id: string) => {
    if (!isLive) { setLocalWaypoints(prev => prev.filter(w => w.id !== id)); return; }
    try { await removeWaypoint(id); }
    catch (err) { toast({ title: "Couldn't remove waypoint", description: (err as Error).message, variant: "destructive" }); }
  };

  const placeAsPoint = (p: PickedPlace) => ({ lat: p.lat, lng: p.lng, address: p.name && p.name !== "Dropped pin" ? p.name : `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` });

  const handlePlaceDirections = (p: PickedPlace) => {
    setSelectedPlace(null);
    setFollowMode(true);
    applyDestination(placeAsPoint(p));
  };

  const handlePlaceAddStop = (p: PickedPlace) => {
    setSelectedPlace(null);
    handleAddWaypoint({ name: placeAsPoint(p).address, lat: p.lat, lng: p.lng, type: "custom" });
  };

  const handlePlaceShare = async (p: PickedPlace) => {
    const name = placeAsPoint(p).address;
    if (isLive) {
      try { await send(`📍 ${name}: ${mapsLink(p)}`, 'location', p); toast({ title: "Shared with the group" }); }
      catch (err) { toast({ title: "Couldn't share", description: (err as Error).message, variant: "destructive" }); }
    } else {
      await navigator.clipboard?.writeText(`${name} ${mapsLink(p)}`);
      toast({ title: "Link copied" });
    }
  };

  const enableCompass = () => {
    if (geolocation.compassNeedsPermission) geolocation.requestCompass();
  };

  const openChat = () => { setShowChat(true); markRead(); };
  const goHome = () => navigate("/");

  if (loading) {
    return (
      <div className="h-[100dvh] flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading ride session...</p>
        </div>
      </div>
    );
  }

  // A real ride was requested but couldn't load (not a member, sign-in disabled, …)
  if (error && !group && (groupId || new URLSearchParams(window.location.search).get('code'))) {
    return (
      <div className="h-[100dvh] flex items-center justify-center bg-background p-6">
        <div className="glass-card p-6 max-w-sm text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-warning mx-auto" />
          <h2 className="font-display font-semibold text-lg">Couldn't open this ride</h2>
          <p className="text-sm text-muted-foreground">{error}</p>
          <div className="flex gap-2 justify-center">
            <Button variant="outline" onClick={goHome}>Back home</Button>
            <Button variant="glow" onClick={() => navigate("/session")}>Try demo</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-background overflow-hidden safe-area-top safe-area-bottom">
      <GroupHeader group={activeGroup} onShareCode={handleShareCode} onSettings={() => setShowSettings(true)} onBack={goHome} />

      <div className="flex-1 relative overflow-hidden">
        <LiveMap 
          riders={activeRiders} 
          currentUserId={currentUserId} 
          followMode={followMode} 
          onToggleFollow={() => setFollowMode(!followMode)} 
          heading={geolocation.heading} 
          destination={destination} 
          waypoints={waypoints} 
          routeGeometry={route?.geometry ?? null}
          className="absolute inset-0"
          isLoadingLocation={geolocation.loading}
          navigating={navigating}
          accuracy={geolocation.accuracy}
          onPickPlace={setSelectedPlace}
          selectedPlace={selectedPlace}
          onUserGesture={enableCompass}
        />

        {/* Location error overlay */}
        {hasLocationError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
            <LocationPermissionPrompt
              error={geolocation.error}
              permissionState={geolocation.permissionState}
              onRetry={geolocation.retry}
            />
          </div>
        )}

        {/* Location loading indicator */}
        {geolocation.loading && !hasLocationError && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20">
            <div className="glass-card px-3 py-1.5 flex items-center gap-2">
              <Loader2 className="w-3 h-3 animate-spin text-primary" />
              <span className="text-xs text-muted-foreground">Getting location...</span>
            </div>
          </div>
        )}

        {/* Connection status indicator */}
        {group && !geolocation.loading && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20">
            <div className="glass-card px-3 py-1 flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-xs text-muted-foreground">Live</span>
            </div>
          </div>
        )}

        {/* Top overlays - responsive */}
        <div className="absolute top-3 left-2 right-2 sm:left-3 sm:right-3 flex gap-1.5 sm:gap-2 z-10">
          <SpeedDisplay speed={currentSpeed} speedLimit={activeGroup.speedLimit} className="flex-shrink-0 w-[80px] sm:w-[100px] sm:max-w-[120px]" />
          {navigating && turnInstruction ? (
            <div className="flex-1 min-w-0">
              <button onClick={() => setShowSteps(v => !v)} className="w-full text-left active:scale-[0.98] transition-transform" aria-label="Show all directions">
                <TurnByTurnCompact currentInstruction={turnInstruction} distanceToTurn={turnInstruction.distance} />
              </button>
              {progress?.nextStep && progress.nextStep.maneuver.type !== "arrive" && progress.distanceToTurn < 1000 && (
                <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-background/90 px-2.5 py-1 text-xs shadow">
                  <span className="text-muted-foreground">Then</span>
                  <span className="font-medium truncate max-w-[180px]">{progress.nextStep.instruction}</span>
                </div>
              )}
            </div>
          ) : (
            <button onClick={() => (destination && route ? setNavActive(true) : setShowNavSearch(true))} className="glass-card flex-1 min-w-0 px-4 py-3 text-left text-sm text-muted-foreground active:scale-[0.98] transition-transform">
              {destination ? (route ? <span className="flex items-center gap-2 text-primary font-medium"><Navigation className="w-4 h-4" /> Start navigation</span> : "Calculating route…") : "🔍 Search here or long-press the map"}
            </button>
          )}
          {weather && <WeatherWidget weather={weather} className="hidden md:flex flex-shrink-0" />}
        </div>

        {/* Recording indicator */}
        {isRecording && (
          <div className="absolute top-16 sm:top-20 left-2 right-2 sm:left-3 sm:right-3 z-10">
            <RideRecorder isRecording={isRecording} isPaused={isPaused} onStart={() => setIsRecording(true)} onPause={() => setIsPaused(true)} onResume={() => setIsPaused(false)} onStop={() => { setIsRecording(false); setIsPaused(false); }} onTakePhoto={() => toast({ title: "Photo saved!" })} currentSpeed={currentSpeed} />
          </div>
        )}

        {/* Side buttons - repositioned for mobile */}
        <div className="absolute bottom-40 sm:bottom-32 right-2 sm:right-3 flex flex-col gap-1.5 sm:gap-2 z-10">
          <button onClick={openChat} aria-label="Group chat" className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-secondary/90 backdrop-blur flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
            <MessageCircle className="w-4 h-4 sm:w-5 sm:h-5" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
          <button onClick={() => setShowVoiceChat(!showVoiceChat)} className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation ${showVoiceChat ? 'bg-primary text-primary-foreground' : 'bg-secondary/90 backdrop-blur'}`}>
            <Mic className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button onClick={() => setShowWaypoints(true)} aria-label="Stops" className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-secondary/90 backdrop-blur flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
            <Route className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          {navigating && voice.supported && (
            <button onClick={voice.toggle} aria-label={voice.enabled ? "Mute voice guidance" : "Unmute voice guidance"} className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-secondary/90 backdrop-blur flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
              {voice.enabled ? <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" /> : <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground" />}
            </button>
          )}
          <AlertButton type="wait" onAlert={() => sendAlert('wait_for_me')} size="sm" />
          <AlertButton type="sos" onAlert={() => sendAlert('sos')} size="sm" />
        </div>

        {/* All directions (tap the turn card) */}
        {showSteps && navigating && turnInstruction && (
          <div className="absolute inset-x-2 top-24 sm:inset-x-auto sm:right-3 sm:w-96 z-30 animate-fade-in">
            <div className="glass-card p-3 space-y-3 max-h-[55vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">{etaText} · {distanceKm.toFixed(1)} km</p>
                  <p className="text-xs text-muted-foreground">to {destination?.address}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={endNavigation} className="rounded-full bg-destructive text-destructive-foreground px-3 py-1.5 text-xs font-semibold">End</button>
                  <button onClick={() => setShowSteps(false)} aria-label="Close directions"><X className="w-5 h-5" /></button>
                </div>
              </div>
              <TurnByTurn instructions={upcomingTurns} currentInstruction={turnInstruction} distanceToTurn={turnInstruction.distance} />
            </div>
          </div>
        )}

        {/* Place card: tap a place or long-press the map */}
        {selectedPlace && (
          <div className="absolute inset-x-2 bottom-3 sm:left-auto sm:right-3 sm:w-96 z-30 animate-slide-up">
            <div className="glass-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display font-semibold truncate">{selectedPlace.name || "Dropped pin"}</p>
                  <p className="text-xs text-muted-foreground capitalize">
                    {[selectedPlace.kind, userPos ? formatDistance(haversine(userPos, selectedPlace)) + " away" : null, `${selectedPlace.lat.toFixed(5)}, ${selectedPlace.lng.toFixed(5)}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button onClick={() => setSelectedPlace(null)} aria-label="Close place"><X className="w-5 h-5" /></button>
              </div>
              <div className="flex gap-2">
                <Button variant="glow" size="sm" className="flex-1" onClick={() => handlePlaceDirections(selectedPlace)}>
                  <Navigation className="w-4 h-4" /> Directions
                </Button>
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => handlePlaceAddStop(selectedPlace)}>
                  <Plus className="w-4 h-4" /> Add stop
                </Button>
                <Button variant="secondary" size="sm" onClick={() => handlePlaceShare(selectedPlace)} aria-label="Share place">
                  <Share2 className="w-4 h-4" />
                </Button>
              </div>
              {isLive && !isLeader && (
                <p className="text-[11px] text-muted-foreground">Directions here guide only you — the leader sets the group destination.</p>
              )}
            </div>
          </div>
        )}

        {showVoiceChat && <VoiceChat riders={activeRiders} currentUserId={currentUserId} className="absolute bottom-40 sm:bottom-32 left-2 right-14 sm:left-3 sm:right-16 z-10" />}
      </div>

      {/* Bottom panel - mobile optimized */}
      <div className="relative z-20 safe-area-bottom">
        <QuickActions onNavigate={() => setShowNavSearch(true)} onFindGas={() => findNearby("petrol pump")} onFindRest={() => findNearby("restaurant cafe rest stop")} onTakePhoto={() => setIsRecording(true)} onShareLocation={handleShareLocation} onAddWaypoint={() => setShowWaypoints(true)} className="px-2 sm:px-3 py-2 bg-background/90 backdrop-blur" />

        <div className="absolute -top-12 sm:-top-10 left-1/2 -translate-x-1/2 flex gap-1.5 sm:gap-2 z-10">
          <button onClick={() => setShowRiderList(!showRiderList)} className="glass-card px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm active:scale-95 transition-transform touch-manipulation">
            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" /><span>{ridersOnline}/{activeRiders.length}</span>
            {showRiderList ? <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <ChevronUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>
          <button onClick={() => setShowHistory(true)} className="glass-card px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm active:scale-95 transition-transform touch-manipulation">
            <History className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          {!isRecording && <button onClick={() => setIsRecording(true)} className="glass-card px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-primary font-medium active:scale-95 transition-transform touch-manipulation">● REC</button>}
        </div>

        <StatsBar eta={etaText} distance={Math.round(distanceKm * 10) / 10} ridersOnline={ridersOnline} totalRiders={activeRiders.length} weather={weather ?? undefined} />

        {showRiderList && (
          <div className="max-h-[35vh] sm:max-h-[40vh] overflow-y-auto p-2 sm:p-3 space-y-2 border-t border-border/50 bg-background/95 backdrop-blur animate-fade-in">
            {activeRiders.map((rider) => <RiderCard key={rider.id} rider={rider} isLeader={rider.id === activeGroup.leaderId} isCurrentUser={rider.id === currentUserId} />)}
          </div>
        )}
      </div>

      {/* Modals */}
      {showNavSearch && <NavigationSearch onSelectDestination={handleSelectDestination} onGoToLocation={() => { toast({ title: "Centering..." }); setFollowMode(true); setShowNavSearch(false); }} onClose={() => setShowNavSearch(false)} userLocation={userPos} />}
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {showChat && <GroupChat
        riders={activeRiders}
        currentUserId={currentUserId}
        groupName={activeGroup.name}
        onClose={() => { setShowChat(false); markRead(); }}
        onShareLocation={handleShareLocation}
        messages={isLive ? messages : undefined}
        onSend={isLive ? (text) => send(text, 'text') : undefined}
      />}
      {showWaypoints && <WaypointManager 
        waypoints={waypoints} 
        destination={destination} 
        onAddWaypoint={handleAddWaypoint} 
        onRemoveWaypoint={handleRemoveWaypoint} 
        onReorderWaypoints={(list) => { if (!isLive) setLocalWaypoints(list); }} 
        onNavigateToWaypoint={(wp) => { setShowWaypoints(false); applyDestination({ lat: wp.lat, lng: wp.lng, address: wp.name }); }} 
        onClose={() => setShowWaypoints(false)} 
      />}
      {showHistory && <RideHistory onClose={() => setShowHistory(false)} onViewRide={() => {}} />}
    </div>
  );
}

const Session = () => {
  const [searchParams] = useSearchParams();
  const groupId = searchParams.get('groupId');
  const groupCode = searchParams.get('code');

  return (
    <GroupProvider groupId={groupId} groupCode={groupCode}>
      <SessionContent />
    </GroupProvider>
  );
};

export default Session;
