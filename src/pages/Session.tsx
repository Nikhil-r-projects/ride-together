import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { GroupProvider, useGroup } from "@/contexts/GroupContext";
import { GroupHeader } from "@/components/GroupHeader";
import { LiveMap } from "@/components/LiveMap";
import { SpeedDisplay } from "@/components/SpeedDisplay";
import { StatsBar } from "@/components/StatsBar";
import { RiderCard } from "@/components/RiderCard";
import { AlertButton } from "@/components/AlertButton";
import { QuickActions } from "@/components/QuickActions";
import { NavigationSearch } from "@/components/NavigationSearch";
import { WeatherWidget } from "@/components/WeatherWidget";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ProfilePanel } from "@/components/ProfilePanel";
import { RouteChooser } from "@/components/RouteChooser";
import { RoutePlanner, type PlanStop } from "@/components/RoutePlanner";
import { setCurrentRide, clearCurrentRide } from "@/lib/currentRide";
import { nativeStartTracking, nativeStopTracking } from "@/lib/native";
import { supabase } from "@/integrations/supabase/client";
import { GroupChat } from "@/components/GroupChat";
import { RideSummary } from "@/components/RideSummary";
import { SectionBoundary } from "@/components/ErrorBoundary";
import { CrewPanel } from "@/components/CrewPanel";
import { HazardSheet, hazardEmoji } from "@/components/HazardSheet";
import { WaypointManager } from "@/components/WaypointManager";
import { RideHistory } from "@/components/RideHistory";
import { TurnByTurn, TurnByTurnCompact } from "@/components/TurnByTurn";
import type { PickedPlace } from "@/components/LiveMap";
import { useVoiceGuidance } from "@/hooks/useVoiceGuidance";
import { useRideRecorder, loadPendingRide, clearPendingRide, type FinishedRecording } from "@/hooks/useRideRecorder";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useSettings, getSettings as getSettingsSnapshot } from "@/lib/settings";
import { alertFeedback, unlockAudio, askNotificationPermission, notifyInBackground } from "@/lib/alerts";
import { buildSummary, saveRide, renameRide, fetchGroupTracks, fetchGroupEvents, type RideSummaryData } from "@/lib/ridesApi";
import { formatDuration as formatClock } from "@/lib/rideTrack";
import { getSavedRiderName } from "@/lib/riderAuth";
import { supabase } from "@/integrations/supabase/client";
import { LocationPermissionPrompt } from "@/components/LocationPermissionPrompt";
import { useToast } from "@/hooks/use-toast";
import { useRouting, formatDistance, formatDuration } from "@/hooks/useRouting";
import { useWeather } from "@/hooks/useWeather";
import { useGroupMessages, type ChatMessage } from "@/hooks/useGroupMessages";
import { haversine, maneuverToTurnType, routeProgress } from "@/lib/navigation";
import { routeChipsFor } from "@/lib/routeChips";
import { usePackGap, levelFor } from "@/hooks/usePackGap";
import { useCrashDetection } from "@/hooks/useCrashDetection";
import { Button } from "@/components/ui/button";
import { ChevronUp, ChevronDown, Users, MessageCircle, History, Route, Loader2, AlertTriangle, Volume2, VolumeX, X, Navigation, Plus, Share2, Pause, Play, Square, WifiOff, RefreshCw, Sun, Flag, TriangleAlert, Crown, Search, MoreHorizontal, Hand } from "lucide-react";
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
    ],
    createdAt: Date.now(),
    waypoints: []
  };
}

function SessionContent() {
  const {
    group, riders, currentRiderId, groupId, isLeader, loading, error, geolocation,
    setDestination, addWaypoint, removeWaypoint, replaceWaypoints, syncStatus, queuedPoints,
  } = useGroup();
  const { settings } = useSettings();
  const hud = settings.hud;
  const navigate = useNavigate();
  const [followMode, setFollowMode] = useState(true);
  const [showRiderList, setShowRiderList] = useState(false);
  const [showNavSearch, setShowNavSearch] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [locPromptDismissed, setLocPromptDismissed] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [recExpanded, setRecExpanded] = useState(false);
  const [sosAlert, setSosAlert] = useState<null | { name: string; detail: string; lat: number | null; lng: number | null }>(null);
  const showChatRef = useRef(false);
  const [arrivePrompt, setArrivePrompt] = useState<string | null>(null);
  const [showChat, setShowChat] = useState(false);
  useEffect(() => { showChatRef.current = showChat; });
  const [showWaypoints, setShowWaypoints] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const recorder = useRideRecorder();
  const recorderStatusRef = useRef(recorder.status);
  recorderStatusRef.current = recorder.status;
  const [summary, setSummary] = useState<RideSummaryData | null>(null);
  const [showCrew, setShowCrew] = useState(false);
  const [showHazard, setShowHazard] = useState(false);
  const [freshSummary, setFreshSummary] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const wakeLock = useWakeLock(settings.keepScreenOn);
  const [localWaypoints, setLocalWaypoints] = useState<Waypoint[]>([]);
  const [localDestination, setLocalDestination] = useState<Group['destination']>(null);
  const [followLeader, setFollowLeaderState] = useState<boolean>(() => {
    try { return localStorage.getItem("ride-together:follow-leader") === "1"; } catch { return false; }
  });
  const setFollowLeader = (on: boolean) => {
    setFollowLeaderState(on);
    try { localStorage.setItem("ride-together:follow-leader", on ? "1" : "0"); } catch { /* ignore */ }
  };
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

  // "Follow leader": guide this rider to the leader's exact position. The target only moves
  // once the leader has gone 300 m from it, so we re-route sensibly without hammering the server.
  const leaderRider = isLive && !isLeader
    ? riders.find(r => r.id === activeGroup.leaderId && (r.location.lat !== 0 || r.location.lng !== 0))
    : undefined;
  const [followTarget, setFollowTarget] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (!followLeader || !leaderRider) { if (followTarget) setFollowTarget(null); return; }
    const here = { lat: leaderRider.location.lat, lng: leaderRider.location.lng };
    if (!followTarget || haversine(followTarget, here) > 300) setFollowTarget(here);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followLeader, leaderRider?.location.lat, leaderRider?.location.lng]);
  const followDest = useMemo(
    () => (followTarget && leaderRider ? { lat: followTarget.lat, lng: followTarget.lng, address: `${leaderRider.name} (leader)` } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [followTarget, leaderRider?.name]
  );

  // Following the leader: go where the leader is going (their destination), or to the leader
  // if they haven't set one. Otherwise: your own pick → the group destination.
  const destination = followLeader
    ? (activeGroup.destination ?? followDest)
    : (localDestination ?? activeGroup.destination);
  // A member who planned their own trip uses their own stops; otherwise the group's
  const personalPlan = isLive && !isLeader && localDestination != null && !followLeader;
  const planWaypoints = isLive && !personalPlan ? activeGroup.waypoints || [] : localWaypoints;

  // Following the leader to a group destination: ride the LEADER's path, not your own shortest one.
  // Route = you → where the leader is → the leader's remaining stops / chosen road → destination.
  // Stops the leader has already passed are dropped so you're never sent backwards.
  const leaderAhead = (() => {
    if (!followLeader || !followTarget || !activeGroup.destination || !userPos) return false;
    if (haversine(userPos, followTarget) < 300) return false; // already with the leader
    // leader clearly behind you → don't turn you around; just use the leader's road
    return haversine(followTarget, activeGroup.destination) < haversine(userPos, activeGroup.destination) + 1000;
  })();
  const followWaypoints = useMemo<Waypoint[]>(() => {
    if (!followLeader || !followTarget || !activeGroup.destination) return planWaypoints;
    const dest = activeGroup.destination;
    // drop the stops the leader has already gone past
    let start = 0;
    for (let i = 0; i < planWaypoints.length; i++) {
      const next = planWaypoints[i + 1] ?? dest;
      if (haversine(followTarget, next) < haversine(planWaypoints[i], next)) start = i + 1;
    }
    const ahead = planWaypoints.slice(start);
    if (!leaderAhead) return ahead;
    return [{
      id: `leader-${followTarget.lat.toFixed(4)},${followTarget.lng.toFixed(4)}`,
      name: `${leaderRider?.name ?? "Leader"} (leader)`,
      lat: followTarget.lat, lng: followTarget.lng, type: 'custom' as const,
    }, ...ahead];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followLeader, followTarget, leaderAhead, planWaypoints, activeGroup.destination?.lat, activeGroup.destination?.lng]);
  const waypoints = followWaypoints;
  // the leader's spot isn't a "stop" to draw on the map — the leader's own pin shows it
  const mapWaypoints = waypoints.filter(w => !w.id.startsWith("leader-"));

  // ---- Routing (OSRM, free) -------------------------------------------------
  const { route, routes, selected: selectedRoute, selectRoute, loading: routeLoading, calculateRoute, clearRoute } = useRouting();
  const [showChooser, setShowChooser] = useState(false);
  const [showPlanner, setShowPlanner] = useState(false);
  const [plannerDraft, setPlannerDraft] = useState<PlanStop[] | null>(null);
  const [pickingStop, setPickingStop] = useState<PlanStop[] | null>(null);
  const [routeOpts, setRouteOpts] = useState<{ avoidTolls: boolean; avoidHighways: boolean }>(() => {
    try { return { avoidTolls: false, avoidHighways: false, ...JSON.parse(localStorage.getItem("ride-together:route-opts") || "{}") }; }
    catch { return { avoidTolls: false, avoidHighways: false }; }
  });
  const toggleAvoid = (k: "avoidTolls" | "avoidHighways") => setRouteOpts(o => {
    const n = { ...o, [k]: !o[k] };
    try { localStorage.setItem("ride-together:route-opts", JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  });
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
    calculateRoute(userPos, destination, pendingStops(), { alternatives: !followLeader, ...routeOpts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, userPos != null, routeOpts.avoidTolls, routeOpts.avoidHighways, followLeader]);

  const routeChips = useMemo(() => routeChipsFor(routes, selectedRoute), [routes, selectedRoute]);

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
      // reaching the leader (follow mode, no destination) isn't the end of the ride
      const realDestination = !(followLeader && !activeGroup.destination);
      if (realDestination && recorder.status !== 'idle') setArrivePrompt(destination.address || "your destination");
      else toast({ title: realDestination ? "🏁 You've arrived" : "🏁 You've caught up with the leader", description: realDestination ? destination.address : undefined });
      return;
    }
    if (!progress || !route) return;
    const tolerance = Math.max(50, (geolocation.accuracy ?? 20) * 1.5);
    offRouteCount.current = progress.offRoute > tolerance ? offRouteCount.current + 1 : 0;
    if (offRouteCount.current >= 2 && Date.now() - lastRouteAt.current > 10000) {
      offRouteCount.current = 0;
      lastRouteAt.current = Date.now();
      if (navActive) voice.speak("Rerouting");
      calculateRoute(userPos, destination, pendingStops(), routeOpts);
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
    if (followLeader) setFollowLeader(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  // ---- Riders (demo riders follow you; live riders get distance/ETA) ------
  // Your own marker always uses this phone's live GPS — never the copy that made a round trip
  // through the server (that copy lags a few seconds and freezes whenever the network hiccups).
  const liveMe = (r: (typeof riders)[number]) => userPos && r.id === currentRiderId
    ? { ...r, location: { ...r.location, lat: userPos.lat, lng: userPos.lng, speed: geolocation.speed || 0, heading: geolocation.heading || r.location.heading || 0, accuracy: geolocation.accuracy || r.location.accuracy, timestamp: Date.now() } }
    : r;
  const baseRiders = riders.length > 0 ? riders.map(liveMe) : mockGroup.riders.map((rider, index) => {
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
  const ridersRef = useRef(riders);
  ridersRef.current = riders;
  const handleIncomingAlert = useCallback((msg: ChatMessage) => {
    if (msg.type === 'sos' || msg.type === 'wait_for_me') {
      const isSos = msg.type === 'sos';
      const who = ridersRef.current.find(r => r.id === msg.senderId);
      const medical = isSos && who
        ? [who.bloodGroup && `Blood ${who.bloodGroup}`, who.emergencyPhone && `Emergency: ${who.emergencyName || ''} ${who.emergencyPhone}`].filter(Boolean).join(' · ')
        : '';
      toast({
        title: isSos ? `🚨 SOS from ${msg.senderName}` : `✋ ${msg.senderName} asked the group to wait`,
        description: [msg.lat != null && msg.lng != null ? `${msg.content} · tap the chat to see their location` : msg.content, medical].filter(Boolean).join(' — '),
        variant: isSos ? "destructive" : "default",
      });
      alertFeedback(isSos ? 'sos' : 'wait');
      voice.speak(isSos ? `Emergency. ${msg.senderName} needs help.` : `${msg.senderName} asked the group to wait.`, true);
      if (isSos) setSosAlert({ name: msg.senderName, detail: medical, lat: msg.lat ?? null, lng: msg.lng ?? null });
      void notifyInBackground(isSos ? `🚨 SOS from ${msg.senderName}` : `✋ ${msg.senderName}: wait for me`, medical || msg.content, isSos);
    } else if (msg.type === 'command') {
      toast({ title: `📣 ${msg.senderName}`, description: msg.content });
      alertFeedback('wait');
      voice.speak(`${msg.senderName} says: ${msg.content}`, true);
    } else if (msg.type === 'hazard') {
      toast({ title: `${hazardEmoji(msg.content)} ${msg.content} reported`, description: `by ${msg.senderName} — pinned on your map` });
      alertFeedback('message');
      voice.speak(`${msg.content} reported ahead by ${msg.senderName}.`, true, true);
    } else if (msg.type === 'text' || msg.type === 'location') {
      alertFeedback('message');
      void notifyInBackground(`💬 ${msg.senderName}`, msg.type === 'location' ? 'shared a location' : msg.content.slice(0, 120));
      if (!showChatRef.current) {
        toast({ title: `💬 ${msg.senderName}`, description: msg.type === 'location' ? 'shared a location — open chat' : msg.content.slice(0, 120) });
      }
      if (getSettingsSnapshot().readAloud && recorderStatusRef.current !== 'idle') {
        voice.speak(`${msg.senderName} says: ${msg.type === 'location' ? 'shared a location' : msg.content}`, true, true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  const { messages, send, unread, markRead } = useGroupMessages({
    groupId,
    currentRiderId,
    riders: activeRiders,
    enabled: isLive,
    onAlert: handleIncomingAlert,
  });

  const mapsLink = (p: { lat: number; lng: number }) => `https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;

  const sendAlert = async (type: 'sos' | 'wait_for_me', reason?: string) => {
    const isSos = type === 'sos';
    if (!isLive) {
      toast({ title: isSos ? "🚨 SOS (demo)" : "✋ Wait alert (demo)", description: "Start or join a ride to alert real riders.", variant: isSos ? "destructive" : "default" });
      return;
    }
    try {
      const text = reason || (isSos ? "Needs help!" : "Wait for me!");
      const offlineNow = !navigator.onLine;
      await send(userPos ? `${text} ${mapsLink(userPos)}` : text, type, userPos);
      if (offlineNow) {
        toast({ title: isSos ? "🚨 No internet — SOS queued" : "✋ No internet — alert queued", description: "It goes to the crew the moment you get signal.", variant: isSos ? "destructive" : "default" });
        if (isSos) {
          // SMS works without internet: open the messages app with your location ready to send
          const me = riders.find(r => r.id === currentRiderId);
          const body = `SOS from ${me?.name || "a rider"} on ride ${activeGroup.name}. ${userPos ? `Location: ${mapsLink(userPos)}` : "Location unknown."}`;
          window.location.href = `sms:${(me?.emergencyPhone || "").replace(/\s/g, "")}?body=${encodeURIComponent(body)}`;
        }
        return;
      }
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

  const applyDestination = async (dest: NonNullable<Group['destination']>, announce = true) => {
    if (followLeader) setFollowLeader(false);
    setShowChooser(true);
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
      toast({ title: "Your destination set", description: isLive ? `${dest.address} — shared in chat so the crew can tap "Go here" too.` : dest.address });
      if (isLive && announce) send(`📍 I'm heading to ${dest.address}: ${mapsLink(dest)}`, 'location', dest).catch(() => {});
    }
  };

  // Ride started from a place on the home map ("Ride here with friends"): make it the group destination
  const pendingDestDone = useRef(false);
  useEffect(() => {
    if (pendingDestDone.current || !isLive || !group || !isLeader) return;
    pendingDestDone.current = true;
    let pending: NonNullable<Group['destination']> | null = null;
    try { pending = JSON.parse(sessionStorage.getItem("ride-together:pending-dest") || "null"); } catch { /* ignore */ }
    sessionStorage.removeItem("ride-together:pending-dest");
    if (pending && !group.destination && typeof pending.lat === "number" && typeof pending.lng === "number") {
      applyDestination({ lat: pending.lat, lng: pending.lng, address: String(pending.address || "Destination").slice(0, 200) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, group?.id, isLeader]);

  // ---- Route choice & multi-stop planning (Google-Maps style) ----------------------------
  const startChosenRoute = async () => {
    setShowChooser(false);
    setNavActive(true);
    const chosen = routes[selectedRoute];
    if (!chosen || selectedRoute === 0 || !destination) return;
    // Lock in the chosen road with a "via" point in its middle, so re-routing (and, for the
    // leader, every rider in the crew) keeps using that road instead of the default one.
    const mid = chosen.geometry[Math.floor(chosen.geometry.length / 2)];
    const via = { name: "Via (chosen road)", lat: mid[0], lng: mid[1], type: "custom" as const };
    if (isLive && isLeader) {
      try {
        await replaceWaypoints([via]);
        send(`🛣️ Route picked: ${Math.round(chosen.duration / 60)} min · ${(chosen.distance / 1000).toFixed(1)} km`, 'text').catch(() => {});
      } catch (err) {
        toast({ title: "Couldn't share the route", description: (err as Error).message, variant: "destructive" });
      }
    } else {
      setLocalWaypoints([{ ...via, id: `via-${Date.now()}` }]);
      setLocalDestination(destination);
    }
  };

  const openPlanner = () => {
    const current: PlanStop[] = waypoints.filter(w => w.name !== "Via (chosen road)").map(w => ({ name: w.name, lat: w.lat, lng: w.lng }));
    if (destination && !(followLeader && !activeGroup.destination)) current.push({ name: destination.address || "Destination", lat: destination.lat, lng: destination.lng });
    setPlannerDraft(current);
    setShowChooser(false);
    setShowPlanner(true);
  };

  const applyPlan = async (stops: PlanStop[]) => {
    setShowPlanner(false);
    setPlannerDraft(null);
    if (!stops.length) return;
    const last = stops[stops.length - 1];
    const between = stops.slice(0, -1).map(st => ({ name: st.name, lat: st.lat, lng: st.lng, type: "custom" as const }));
    if (followLeader) setFollowLeader(false);
    if (isLive && isLeader) {
      try {
        await replaceWaypoints(between);
        await applyDestination({ lat: last.lat, lng: last.lng, address: last.name });
        if (between.length) send(`🗺️ Route: ${stops.map(st => st.name).join(" → ")}`, 'text').catch(() => {});
      } catch (err) {
        toast({ title: "Couldn't save the route", description: (err as Error).message, variant: "destructive" });
      }
    } else {
      setLocalWaypoints(between.map((w, i) => ({ ...w, id: `stop-${Date.now()}-${i}` })));
      setLocalDestination({ lat: last.lat, lng: last.lng, address: last.name });
      setShowChooser(true);
    }
  };

  const handleSelectDestination = (point: NavigationPoint) => {
    setShowNavSearch(false);
    if (pickingStop) {
      // adding a stop from the route planner
      setPlannerDraft([...pickingStop, { name: point.name, lat: point.lat, lng: point.lng }]);
      setPickingStop(null);
      setShowPlanner(true);
      return;
    }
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

  // ---- Ride recording -------------------------------------------------------
  // feed GPS into the recorder
  useEffect(() => {
    if (recorder.status !== 'recording' || geolocation.latitude == null || geolocation.longitude == null) return;
    recorder.addFix(geolocation.latitude, geolocation.longitude, geolocation.accuracy, geolocation.speed || 0, geolocation.altitude, geolocation.timestamp ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geolocation.timestamp, recorder.status]);

  const startRecording = () => {
    unlockAudio();
    recorder.start({ name: isLive ? activeGroup.name : "", groupId: isLive ? groupId : null });
    toast({ title: "● Recording your ride", description: "Keep the app open — your track is saved as you go." });
  };

  const finishRide = useCallback(async (rec: FinishedRecording) => {
    if (rec.track.length < 2) {
      clearPendingRide();
      toast({ title: "Ride too short to save", description: "Fewer than 2 GPS points were recorded." });
      return;
    }
    setFinishing(true);
    try {
      let others: Awaited<ReturnType<typeof fetchGroupTracks>> = [];
      let events: Awaited<ReturnType<typeof fetchGroupEvents>> | undefined;
      if (rec.meta.groupId && currentRiderId) {
        // group data makes the sectors & awards; never let a bad network block the summary
        const timeout = new Promise<null>(r => setTimeout(() => r(null), 15000));
        const fetched = await Promise.race([
          Promise.all([
            fetchGroupTracks(rec.meta.groupId, rec.startedAt, rec.endedAt, currentRiderId),
            fetchGroupEvents(rec.meta.groupId, rec.startedAt, rec.endedAt),
          ]).catch(() => null),
          timeout,
        ]);
        if (fetched) [others, events] = fetched;
      }
      const built = buildSummary(rec, {
        myId: currentRiderId || "me",
        myName: getSavedRiderName() || "You",
        others,
        events,
      });
      const saved = await saveRide(built, isLive ? currentRiderId : null).catch(() => ({ ...built, saved: "local" as const }));
      clearPendingRide();
      setFreshSummary(true);
      setSummary(saved);
    } catch (err) {
      toast({ title: "Couldn't build the ride summary", description: (err as Error).message, variant: "destructive" });
    } finally {
      setFinishing(false);
    }
  }, [currentRiderId, isLive, toast]);

  const stopRecording = () => {
    const rec = recorder.stop();
    if (rec) void finishRide(rec);
  };

  // A ride stopped earlier whose summary never got saved (app closed mid-way)
  const pendingChecked = useRef(false);
  useEffect(() => {
    if (pendingChecked.current || loading) return;
    pendingChecked.current = true;
    const pending = loadPendingRide();
    if (pending) void finishRide(pending);
  }, [loading, finishRide]);

  // Auto-record when a live group ride opens
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !isLive || !settings.autoRecord || recorder.status !== 'idle' || loadPendingRide()) return;
    if (geolocation.latitude == null) return;
    autoStarted.current = true;
    recorder.start({ name: activeGroup.name, groupId });
    toast({ title: "● Ride recording started", description: "Turn this off in Settings → Auto-record." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, settings.autoRecord, recorder.status, geolocation.latitude != null]);

  if (recorder.resumed && !autoStarted.current) autoStarted.current = true;

  // Speed alert (with hysteresis so it doesn't nag)
  const overLimit = useRef(false);
  const lastSpeedAlert = useRef(0);
  useEffect(() => {
    const limit = settings.speedAlert;
    if (!limit) return;
    const v = geolocation.speed || 0;
    if (v > limit && !overLimit.current && Date.now() - lastSpeedAlert.current > 30000) {
      overLimit.current = true;
      lastSpeedAlert.current = Date.now();
      alertFeedback('speed');
      toast({ title: `⚠️ Over ${limit} km/h`, description: "Ease off — your speed alert was triggered." });
    } else if (v < limit - 5) {
      overLimit.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geolocation.speed, settings.speedAlert]);

  // housekeeping: purge old raw GPS (privacy) once per visit
  useEffect(() => {
    if (isLive) supabase.rpc('purge_old_gps').then(() => {}, () => {});
  }, [isLive]);

  // Gap to the rider closest to the destination (F1-style "interval")
  const gapInfo = useMemo(() => {
    if (!destination || activeRiders.length < 2) return null;
    const located = activeRiders.filter(r => r.location.lat !== 0 || r.location.lng !== 0);
    if (located.length < 2) return null;
    const withDist = located
      .map(r => ({ r, d: haversine(r.location, destination) }))
      .sort((a, b) => a.d - b.d);
    const myIdx = withDist.findIndex(x => x.r.id === currentUserId);
    if (myIdx === -1) return null;
    if (myIdx === 0) {
      const second = withDist[1];
      return { pos: 1, text: `Leading · +${formatDistance(second.d - withDist[0].d)} to ${second.r.name}` };
    }
    const ahead = withDist[myIdx - 1];
    return { pos: myIdx + 1, text: `${formatDistance(withDist[myIdx].d - ahead.d)} behind ${ahead.r.name}` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination?.lat, destination?.lng, activeRiders.map(r => `${r.id}${r.location.lat.toFixed(4)}${r.location.lng.toFixed(4)}`).join("|"), currentUserId]);

  // "One red light and the pack is gone": how far behind the front each rider is, with alerts
  const packGap = usePackGap({
    riders: activeRiders,
    meId: currentUserId,
    leaderId: activeGroup.leaderId,
    destination: activeGroup.destination ?? destination,
    enabled: isLive,
    onDropped: ({ name, gap, isMe }) => {
      const km = (gap / 1000).toFixed(1);
      if (isMe) {
        toast({ title: `🐢 You're ${km} km behind the pack`, description: "No rush — the crew can see you. Tap ✋ Wait for me in More if you need them to stop." });
        voice.speak(`You are ${km} kilometres behind the group`, true, true);
      } else {
        toast({ title: `⚠️ ${name} is ${km} km behind`, description: isLeader ? "Consider slowing down or waiting at a safe spot." : "They've dropped back from the pack." });
        alertFeedback('wait');
        if (isLeader) voice.speak(`${name} is ${km} kilometres behind. Consider waiting.`, true, true);
      }
    },
    onCaughtUp: ({ name, isMe }) => {
      toast({ title: isMe ? "👍 You're back with the pack" : `👍 ${name} caught up` });
    },
  });
  const [packOpen, setPackOpen] = useState(false);

  // Crash detection: hard jolt while riding + then stopped → "Are you OK?" → auto SOS after 30 s
  const [crashCountdown, setCrashCountdown] = useState<number | null>(null);
  useCrashDetection(isLive && settings.crashDetect, geolocation.speed, () => {
    if (crashCountdown == null && !sosAlert) setCrashCountdown(30);
  });
  useEffect(() => {
    if (crashCountdown == null) return;
    if (crashCountdown <= 0) {
      setCrashCountdown(null);
      sendAlert('sos', "Possible crash detected — not responding!");
      return;
    }
    if (crashCountdown % 5 === 0) alertFeedback('sos');
    const t = setTimeout(() => setCrashCountdown(c => (c == null ? c : c - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crashCountdown]);

  const recording = recorder.status !== 'idle';

  // Hazards reported in the last 3 hours, pinned on the map
  const hazards = useMemo(() => messages
    .filter(m => m.type === 'hazard' && m.lat != null && m.lng != null && Date.now() - m.timestamp < 3 * 3600 * 1000)
    .map(m => ({ id: m.id, lat: m.lat!, lng: m.lng!, label: m.content, emoji: hazardEmoji(m.content), by: m.senderName, at: m.timestamp })),
  [messages]);

  const reportHazard = async (label: string) => {
    setShowHazard(false);
    if (!userPos) { toast({ title: "Waiting for GPS", description: "Try again in a moment." }); return; }
    if (!isLive) { toast({ title: `${hazardEmoji(label)} ${label} (demo)`, description: "Join a ride to warn real riders." }); return; }
    try {
      await send(label, 'hazard', userPos);
      toast({ title: `${hazardEmoji(label)} Group warned`, description: `${label} pinned at your location` });
    } catch (err) {
      toast({ title: "Couldn't send", description: (err as Error).message, variant: "destructive" });
    }
  };

  const sendCommand = async (text: string, withLocation?: boolean) => {
    if (!isLive) { toast({ title: "Demo", description: "Start a ride to message real riders." }); return; }
    try {
      await send(text, 'command', withLocation ? userPos : null);
      if (withLocation && userPos) {
        await addWaypoint({ name: "Regroup", lat: userPos.lat, lng: userPos.lng, type: "rest" }).catch(() => {});
      }
    } catch (err) {
      toast({ title: "Couldn't send", description: (err as Error).message, variant: "destructive" });
    }
  };

  const openChat = () => { setShowChat(true); markRead(); };
  // Phones stop sharing GPS while the app is in the background (browser rule). Tell the rider
  // when they come back so they know the crew lost them for a while.
  useEffect(() => {
    if (!isLive) return;
    let hiddenAt: number | null = null;
    const onVis = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 20000 && !/RideTogetherApp/.test(navigator.userAgent)) {
        const mins = Math.max(1, Math.round((Date.now() - hiddenAt) / 60000));
        toast({
          title: `📍 Location was paused for ${mins} min`,
          description: "Your crew can only see you while Ride Together is open on screen. Keep it open during the ride.",
        });
      }
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive]);

  // keep sounding the SOS alarm every 3 s (up to a minute) until acknowledged
  useEffect(() => {
    if (!sosAlert) return;
    let n = 0;
    const t = setInterval(() => { if (++n > 20) clearInterval(t); else alertFeedback('sos'); }, 3000);
    return () => clearInterval(t);
  }, [sosAlert]);

  const goHome = () => { if (!isLive) clearCurrentRide(); navigate("/"); };

  // ---- Stay in the ride: the app reopens here; leaving is only via Profile → Exit ride ----
  // In the Android app: keep GPS + sharing running with the screen off for the whole ride
  useEffect(() => {
    if (isLive && groupId) nativeStartTracking(activeGroup.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, groupId]);

  useEffect(() => {
    if (isLive && groupId) setCurrentRide({ groupId, name: activeGroup.name, code: activeGroup.code });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, groupId, activeGroup.name, activeGroup.code]);

  useEffect(() => {
    if (!isLive) return;
    // phone back button / swipe-back opens the profile instead of leaving the ride
    window.history.pushState({ rideGuard: true }, "");
    const onPop = () => {
      window.history.pushState({ rideGuard: true }, "");
      setShowProfile(true);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [isLive]);

  const exitRide = async (mode: "leave" | "end") => {
    if (recording) {
      const rec = recorder.stop();
      if (rec) { try { await finishRide(rec); } catch { /* kept locally, saved next time */ } }
    }
    try {
      if (mode === "end" && groupId) {
        await supabase.from("groups").update({ status: "completed" }).eq("id", groupId);
        await send("🏁 The leader ended the ride. Ride safe!", "text").catch(() => {});
      } else if (groupId && currentRiderId) {
        await send("👋 left the ride", "text").catch(() => {});
        await supabase.from("group_memberships").delete().eq("group_id", groupId).eq("rider_id", currentRiderId);
      }
    } catch { /* still leave locally */ }
    clearCurrentRide();
    nativeStopTracking();
    setShowProfile(false);
    toast({ title: mode === "end" ? "Ride ended" : "You left the ride", description: recording ? "Your ride is saved in Your rides." : undefined });
    navigate("/", { replace: true });
  };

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
    <div className="h-[100dvh] flex flex-col bg-background overflow-hidden safe-area-top safe-area-bottom" onPointerDownCapture={() => { unlockAudio(); if (isLive) askNotificationPermission(); }}>
      <GroupHeader group={activeGroup} onShareCode={handleShareCode} onSettings={() => setShowSettings(true)} onBack={isLive ? () => setShowProfile(true) : goHome} onProfile={isLive ? () => setShowProfile(true) : undefined} />

      <div className="flex-1 relative overflow-hidden">
        <SectionBoundary
          fallback={
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="absolute top-[116px] left-2 z-[5]"><AlertButton type="sos" onAlert={() => sendAlert('sos')} size="sm" /></div>
              <div className="glass-card p-4 max-w-xs text-center text-sm space-y-2">
                <p className="font-semibold">The map hit a problem</p>
                <p className="text-xs text-muted-foreground">Tracking, chat and SOS still work.</p>
                <button onClick={() => window.location.reload()} className="text-primary text-sm font-semibold">Reload map</button>
              </div>
            </div>
          }
        >
        <LiveMap 
          riders={activeRiders} 
          currentUserId={currentUserId} 
          followMode={followMode} 
          onToggleFollow={() => setFollowMode(!followMode)} 
          heading={geolocation.heading} 
          destination={destination} 
          destinationIsRider={!!followDest && destination === followDest}
          alternativeRoutes={showChooser ? routes.map((r, i) => ({ index: i, geometry: r.geometry })).filter(a => a.index !== selectedRoute) : undefined}
          routeChips={showChooser ? routeChips : undefined}
          onSelectAlternative={(i) => { selectRoute(i); setShowChooser(true); }}
          waypoints={mapWaypoints} 
          routeGeometry={route?.geometry ?? null}
          className="absolute inset-0"
          isLoadingLocation={geolocation.loading}
          navigating={navigating}
          accuracy={geolocation.accuracy}
          onPickPlace={setSelectedPlace}
          selectedPlace={selectedPlace}
          onUserGesture={enableCompass}
          hazards={hazards}
          leftSlot={<div className="mt-2 flex flex-col items-center"><AlertButton type="sos" onAlert={() => sendAlert('sos')} size="sm" /></div>}
        />
        </SectionBoundary>

        {/* Location error overlay */}
        {hasLocationError && geolocation.permissionState === 'denied' && !locPromptDismissed && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm p-4">
            <LocationPermissionPrompt
              error={geolocation.error}
              permissionState={geolocation.permissionState}
              onRetry={geolocation.retry}
            />
            <button onClick={() => setLocPromptDismissed(true)} className="text-sm text-muted-foreground underline">
              Continue without my location
            </button>
          </div>
        )}

        {/* Status row: GPS, sync, recording, gap — right side, under the top cards */}
        <div className="absolute top-[140px] right-2 sm:right-3 z-20 flex flex-col items-end gap-1.5 pointer-events-none">
          {hasLocationError && geolocation.permissionState !== 'denied' && (
            <button
              onClick={geolocation.retry}
              className="glass-card px-3 py-1.5 flex items-center gap-2 pointer-events-auto border border-warning/40"
            >
              <RefreshCw className="w-3 h-3 text-warning" />
              <span className="text-xs">GPS weak · tap to retry</span>
            </button>
          )}
          {geolocation.loading && !hasLocationError && (
            <div className="glass-card px-3 py-1.5 flex items-center gap-2 pointer-events-auto">
              <Loader2 className="w-3 h-3 animate-spin text-primary" />
              <span className="text-xs text-muted-foreground">Finding GPS…</span>
            </div>
          )}
          {isLive && syncStatus !== 'online' && (
            <div className="glass-card px-3 py-1.5 flex items-center gap-2 pointer-events-auto">
              {syncStatus === 'offline' ? <WifiOff className="w-3.5 h-3.5 text-warning" /> : <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />}
              <span className="text-xs">{syncStatus === 'offline' ? 'Offline' : 'Syncing'}{queuedPoints > 0 ? ` · ${queuedPoints} saved` : ''}</span>
            </div>
          )}
          {recording && !recExpanded && (
            <button
              onClick={() => { setRecExpanded(true); window.setTimeout(() => setRecExpanded(false), 6000); }}
              className="glass-card h-7 px-2 flex items-center gap-1.5 pointer-events-auto"
              aria-label="Show ride stats"
            >
              <span className={`w-2 h-2 rounded-full bg-destructive ${recorder.status === 'recording' ? 'animate-pulse' : 'opacity-40'}`} />
              <span className="text-[10px] font-bold tracking-wider text-muted-foreground">{recorder.status === 'recording' ? 'REC' : 'PAUSED'}</span>
            </button>
          )}
          {recording && recExpanded && (
            <div className="glass-card pl-3 pr-1 py-1 flex items-center gap-2 pointer-events-auto animate-fade-in">
              <span className={`w-2.5 h-2.5 rounded-full bg-destructive ${recorder.status === 'recording' ? 'animate-pulse' : 'opacity-40'}`} />
              <span className="text-xs font-semibold tabular-nums">
                {formatClock(recorder.live.elapsedS)} · {recorder.live.distanceKm.toFixed(1)} km
              </span>
              <button
                onClick={() => (recorder.status === 'recording' ? recorder.pause() : recorder.resume())}
                className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center"
                aria-label={recorder.status === 'recording' ? 'Pause recording' : 'Resume recording'}
              >
                {recorder.status === 'recording' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button onClick={() => setRecExpanded(false)} className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center" aria-label="Hide ride stats">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {packGap && (packGap.iAmFront ? packGap.spread >= 500 : packGap.myGap >= 300) && (() => {
            const m = packGap.iAmFront ? packGap.spread : packGap.myGap;
            const lvl = levelFor(m);
            const tone = lvl === "far" ? "bg-destructive text-destructive-foreground" : lvl === "warn" ? "bg-amber-500 text-black" : "bg-emerald-600 text-white";
            return (
              <button onClick={() => setPackOpen(o => !o)} className={`rounded-2xl px-3 py-1.5 shadow-lg pointer-events-auto text-left ${tone}`} aria-label="How far the pack is spread">
                <span className="font-display font-bold text-xl tabular-nums leading-none">{(m / 1000).toFixed(1)}</span>
                <span className="text-xs font-semibold ml-1">km {packGap.iAmFront ? "pack spread" : "behind"}</span>
                {packOpen && (
                  <span className="block text-[11px] mt-1 opacity-90">
                    {packGap.iAmFront ? `Last: ${packGap.lastRider?.name}` : `Front: ${packGap.frontName}`} · {packGap.counted} riders with signal
                  </span>
                )}
              </button>
            );
          })()}
          {hud.groupGap && gapInfo && (
            <div className="glass-card px-3 py-1.5 flex items-center gap-2 pointer-events-auto">
              <span className="font-display font-bold text-sm text-primary">P{gapInfo.pos}</span>
              <span className="text-xs tabular-nums">{gapInfo.text}</span>
            </div>
          )}
          {recording && settings.keepScreenOn && !wakeLock.supported && (
            <div className="glass-card px-3 py-1.5 flex items-center gap-2 pointer-events-auto max-w-[220px]">
              <Sun className="w-3.5 h-3.5 text-warning shrink-0" />
              <span className="text-[11px]">Keep the screen on — tracking pauses when the phone locks</span>
            </div>
          )}
        </div>

        {/* Top overlays - responsive */}
        <div className="absolute top-3 left-2 right-2 sm:left-3 sm:right-3 flex gap-1.5 sm:gap-2 z-10">
          {hud.speed && <SpeedDisplay speed={currentSpeed} speedLimit={settings.speedAlert || activeGroup.speedLimit} className="flex-shrink-0 w-[96px] sm:w-[112px]" />}
          {!hud.turnCard ? <div className="flex-1" /> : navigating && turnInstruction ? (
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
          {hud.weather && weather && <WeatherWidget weather={weather} className="hidden md:flex flex-shrink-0" />}
        </div>

        {/* Side buttons - repositioned for mobile */}
        <div className="absolute bottom-40 sm:bottom-32 right-2 sm:right-3 flex flex-col gap-1.5 sm:gap-2 z-10">
          <button onClick={() => setShowNavSearch(true)} aria-label="Search a destination" className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
            <Search className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button onClick={openChat} aria-label="Group chat" className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-secondary/90 backdrop-blur flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
            <MessageCircle className="w-4 h-4 sm:w-5 sm:h-5" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
          <button onClick={() => setShowMore(true)} aria-label="More: wait for me, hazard, crew, voice" className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-secondary/90 backdrop-blur flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
            <MoreHorizontal className="w-5 h-5" />
          </button>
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

      </div>

      {/* Bottom panel - mobile optimized */}
      <div className="relative z-20 safe-area-bottom">
        {hud.quickActions && <QuickActions onNavigate={() => setShowNavSearch(true)} onFindGas={() => findNearby("petrol pump")} onFindRest={() => findNearby("restaurant cafe rest stop")} onTakePhoto={() => (recording ? stopRecording() : startRecording())} recording={recording} onShareLocation={handleShareLocation} onAddWaypoint={() => setShowWaypoints(true)} className="px-2 sm:px-3 py-2 bg-background/90 backdrop-blur" />}

        <div className="absolute -top-12 sm:-top-10 left-1/2 -translate-x-1/2 flex gap-1.5 sm:gap-2 z-10">
          <button onClick={() => setShowCrew(true)} className="glass-card px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm active:scale-95 transition-transform touch-manipulation">
            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" /><span>{ridersOnline}/{activeRiders.length}</span>
            {showRiderList ? <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <ChevronUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>
          {destination && !followLeader && (
            <button onClick={() => setShowChooser(true)} className="glass-card px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 text-xs sm:text-sm font-medium active:scale-95 transition-transform touch-manipulation">
              <Route className="w-3.5 h-3.5" /> Routes
            </button>
          )}
          {isLive && !isLeader && (
            <button
              onClick={() => {
                const on = !followLeader;
                if (on && !leaderRider) { toast({ title: "Leader's location not available yet", description: "We'll start guiding you as soon as it arrives." }); }
                setFollowLeader(on);
                if (on) { setLocalDestination(null); setFollowMode(true); }
                toast({ title: on ? "Following the leader" : "Stopped following", description: on ? (activeGroup.destination ? "You'll ride the leader's road — via the leader, then their route to the destination." : "Directions now lead to the leader and update as they ride.") : "Pick your own destination any time." });
              }}
              aria-pressed={followLeader}
              className={`glass-card px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 text-xs sm:text-sm font-medium active:scale-95 transition-all touch-manipulation ${followLeader ? "bg-primary text-primary-foreground border-primary" : ""}`}
            >
              <Crown className="w-3.5 h-3.5" /> {followLeader ? "Following" : "Follow leader"}
            </button>
          )}
          {!recording && <button onClick={startRecording} className="glass-card px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-primary font-medium active:scale-95 transition-transform touch-manipulation" aria-label="Start recording ride">● REC</button>}
        </div>

        {hud.statsBar && <StatsBar eta={etaText} distance={Math.round(distanceKm * 10) / 10} ridersOnline={ridersOnline} totalRiders={activeRiders.length} weather={hud.weather ? weather ?? undefined : undefined} />}

        {showRiderList && (
          <div className="max-h-[35vh] sm:max-h-[40vh] overflow-y-auto p-2 sm:p-3 space-y-2 border-t border-border/50 bg-background/95 backdrop-blur animate-fade-in">
            {activeRiders.map((rider) => <RiderCard key={rider.id} rider={rider} isLeader={rider.id === activeGroup.leaderId} isCurrentUser={rider.id === currentUserId} />)}
          </div>
        )}
      </div>

      {/* Possible crash: ask first, then SOS automatically */}
      {crashCountdown != null && (
        <div className="fixed inset-0 z-[95] bg-black/95 text-white flex flex-col items-center justify-center p-6 text-center animate-fade-in" role="alertdialog" aria-label="Possible crash">
          <div className="text-6xl mb-3">🏍️💥</div>
          <p className="font-display text-3xl font-bold">Are you OK?</p>
          <p className="mt-2 text-base opacity-80">It looks like you may have crashed.</p>
          <p className="mt-6 font-display text-7xl font-bold tabular-nums text-destructive">{crashCountdown}</p>
          <p className="text-sm opacity-80">SOS goes to your crew automatically</p>
          <div className="mt-8 w-full max-w-xs space-y-3">
            <button onClick={() => setCrashCountdown(null)} className="w-full h-16 rounded-2xl bg-emerald-500 text-black font-bold text-xl">I'm OK</button>
            <button onClick={() => { setCrashCountdown(null); sendAlert('sos', "Crash — needs help!"); }} className="w-full h-12 rounded-2xl border border-white/40 font-semibold">Send SOS now</button>
          </div>
        </div>
      )}

      {/* Incoming SOS: full-screen alarm until someone acknowledges it */}
      {sosAlert && (
        <div className="fixed inset-0 z-[90] bg-destructive/95 text-destructive-foreground flex flex-col items-center justify-center p-6 text-center animate-fade-in" role="alertdialog" aria-label="SOS alert">
          <div className="text-6xl mb-3 animate-pulse">🚨</div>
          <p className="font-display text-3xl font-bold">SOS from {sosAlert.name}</p>
          {sosAlert.detail && <p className="mt-2 text-base opacity-90">{sosAlert.detail}</p>}
          <div className="mt-8 w-full max-w-xs space-y-3">
            {sosAlert.lat != null && sosAlert.lng != null && (
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${sosAlert.lat},${sosAlert.lng}`} target="_blank" rel="noopener noreferrer"
                className="block w-full h-14 rounded-2xl bg-white text-destructive font-bold text-lg leading-[3.5rem]">
                Go to {sosAlert.name}
              </a>
            )}
            <button onClick={() => setSosAlert(null)} className="w-full h-12 rounded-2xl border-2 border-white/80 font-semibold">I've seen it</button>
          </div>
        </div>
      )}

      {/* Arrived at the destination: offer to finish the ride */}
      {arrivePrompt && (
        <div className="fixed inset-x-3 bottom-28 z-40 glass-card p-4 border border-primary/40 shadow-2xl animate-slide-up" role="dialog" aria-label="Arrived">
          <p className="font-display text-lg font-bold">🏁 You've arrived</p>
          <p className="text-sm text-muted-foreground truncate">{arrivePrompt}</p>
          <div className="mt-3 flex gap-2">
            <button onClick={() => setArrivePrompt(null)} className="flex-1 h-11 rounded-xl bg-secondary font-medium">Keep riding</button>
            <button onClick={() => { setArrivePrompt(null); stopRecording(); }} className="flex-1 h-11 rounded-xl bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2">
              <Flag className="w-4 h-4" /> Finish ride
            </button>
          </div>
        </div>
      )}

      {showChooser && destination && !followLeader && (
        <RouteChooser
          routes={routes}
          selected={selectedRoute}
          destinationName={destination.address || "Destination"}
          avoidTolls={routeOpts.avoidTolls}
          avoidHighways={routeOpts.avoidHighways}
          loading={routeLoading}
          forGroup={isLive && isLeader}
          onSelect={selectRoute}
          onToggleAvoid={toggleAvoid}
          onEditStops={openPlanner}
          onStart={startChosenRoute}
          onClose={() => setShowChooser(false)}
        />
      )}
      {showPlanner && plannerDraft && (
        <RoutePlanner
          initial={plannerDraft}
          forGroup={isLive && isLeader}
          onAddStop={(current) => { setPickingStop(current); setShowPlanner(false); setShowNavSearch(true); }}
          onApply={applyPlan}
          onClose={() => { setShowPlanner(false); setPlannerDraft(null); }}
        />
      )}

      {/* "More" menu: everything that isn't needed every second, in one place */}
      {showMore && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setShowMore(false)} />
          <div className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(env(safe-area-inset-bottom),12px)] animate-slide-up" role="dialog" aria-label="More">
            <div className="rounded-3xl bg-background shadow-2xl border border-border/60 p-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { icon: <Hand className="w-6 h-6" />, label: "Wait for me", tone: "bg-amber-500/15 text-amber-500", on: () => sendAlert('wait_for_me') },
                  { icon: <TriangleAlert className="w-6 h-6" />, label: "Report hazard", tone: "bg-warning/15 text-warning", on: () => setShowHazard(true) },
                  { icon: isLeader ? <Crown className="w-6 h-6" /> : <Users className="w-6 h-6" />, label: "Crew", tone: "bg-secondary", on: () => setShowCrew(true) },
                  ...(voice.supported ? [{ icon: voice.enabled ? <Volume2 className="w-6 h-6" /> : <VolumeX className="w-6 h-6" />, label: voice.enabled ? "Voice on" : "Voice off", tone: "bg-secondary", on: voice.toggle }] : []),
                  { icon: <Share2 className="w-6 h-6" />, label: "Share my location", tone: "bg-secondary", on: handleShareLocation },
                ].map(b => (
                  <button key={b.label} onClick={() => { setShowMore(false); b.on(); }}
                    className="h-24 rounded-2xl flex flex-col items-center justify-center gap-2 text-xs font-medium active:scale-95 transition-transform bg-secondary/40">
                    <span className={`w-11 h-11 rounded-full flex items-center justify-center ${b.tone}`}>{b.icon}</span>
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modals */}
      {showNavSearch && <NavigationSearch onSelectDestination={handleSelectDestination} onGoToLocation={() => { toast({ title: "Centering..." }); setFollowMode(true); setShowNavSearch(false); }} onClose={() => setShowNavSearch(false)} userLocation={userPos} />}
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {showProfile && isLive && <ProfilePanel
        riderId={currentRiderId}
        groupId={groupId}
        rideName={activeGroup.name}
        rideCode={activeGroup.code}
        isLeader={isLeader}
        recording={recording}
        onClose={() => setShowProfile(false)}
        onShareCode={handleShareCode}
        onExit={exitRide}
      />}
      {showChat && <GroupChat
        riders={activeRiders}
        currentUserId={currentUserId}
        groupName={activeGroup.name}
        onClose={() => { setShowChat(false); markRead(); }}
        onShareLocation={handleShareLocation}
        messages={isLive ? messages : undefined}
        onSend={isLive ? (text) => send(text, 'text') : undefined}
        onGoTo={(p) => { setShowChat(false); markRead(); applyDestination({ lat: p.lat, lng: p.lng, address: p.label }, false); }}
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
      {showHistory && <RideHistory onClose={() => setShowHistory(false)} />}
      {showHazard && <HazardSheet onReport={reportHazard} onClose={() => setShowHazard(false)} />}
      {showCrew && (
        <CrewPanel
          riders={activeRiders}
          currentUserId={currentUserId}
          isLeader={isLive ? isLeader : true}
          isLive={isLive}
          groupName={activeGroup.name}
          groupCode={activeGroup.code}
          destination={destination}
          onCommand={sendCommand}
          onClose={() => setShowCrew(false)}
        />
      )}
      {finishing && (
        <div className="fixed inset-0 z-[65] bg-background/90 backdrop-blur flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="font-display text-lg font-semibold">Crunching sector times…</p>
          <p className="text-xs text-muted-foreground">Pulling everyone's track for the timing tower</p>
        </div>
      )}
      {summary && (
        <RideSummary
          summary={summary}
          autoWrapped={freshSummary && settings.wrapped}
          onClose={() => { setSummary(null); setFreshSummary(false); }}
          onRename={(name) => { void renameRide(summary.id, name); }}
        />
      )}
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
