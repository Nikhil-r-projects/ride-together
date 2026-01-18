import { useState } from "react";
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
import { TurnByTurnCompact } from "@/components/TurnByTurn";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useToast } from "@/hooks/use-toast";
import { ChevronUp, ChevronDown, Users, Mic, MessageCircle, History, Route } from "lucide-react";
import type { Group, WeatherData, NavigationPoint } from "@/types";

const mockGroup: Group = {
  id: "1",
  name: "Weekend Warriors",
  code: "RIDE42",
  leaderId: "1",
  destination: { lat: 34.0522, lng: -118.2437, address: "Mountain Peak Cafe" },
  speedLimit: 80,
  status: "active",
  riders: [
    { id: "1", name: "Alex", location: { lat: 34.05, lng: -118.24, speed: 65, heading: 45, accuracy: 10, timestamp: Date.now() }, stats: { eta: "25 min", distanceToDest: 12.5, isOnline: true, batteryLevel: 85 }, breadcrumbs: [] },
    { id: "2", name: "Jordan", location: { lat: 34.048, lng: -118.238, speed: 58, heading: 42, accuracy: 15, timestamp: Date.now() }, stats: { eta: "28 min", distanceToDest: 13.2, isOnline: true, batteryLevel: 62 }, breadcrumbs: [] },
    { id: "3", name: "Sam", location: { lat: 34.046, lng: -118.235, speed: 72, heading: 48, accuracy: 12, timestamp: Date.now() }, stats: { eta: "22 min", distanceToDest: 11.8, isOnline: true, batteryLevel: 34 }, breadcrumbs: [] },
    { id: "4", name: "Riley", location: { lat: 34.044, lng: -118.232, speed: 0, heading: 0, accuracy: 20, timestamp: Date.now() - 60000 }, stats: { eta: "--", distanceToDest: 14.5, isOnline: false, batteryLevel: 15 }, breadcrumbs: [] }
  ],
  createdAt: Date.now(),
  waypoints: []
};

const mockWeather: WeatherData = { temp: 24, condition: "clear", humidity: 45, windSpeed: 12, windDirection: 180 };
const mockTurnInstruction = { id: "1", type: "right" as const, instruction: "Turn right onto Mountain Rd", distance: "500m", isNext: true };

const Session = () => {
  const [group, setGroup] = useState<Group>(mockGroup);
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
  const [showNavigation, setShowNavigation] = useState(true);
  const { toast } = useToast();
  const geo = useGeolocation();

  const currentUserId = "2";
  const currentSpeed = geo.speed || 58;
  const ridersOnline = group.riders.filter(r => r.stats.isOnline).length;

  const handleSOS = () => toast({ title: "🚨 SOS Alert Sent!", description: "All group members have been notified.", variant: "destructive" });
  const handleWaitForMe = () => toast({ title: "✋ Wait Alert Sent", description: "The group leader has been notified." });
  const handleShareCode = () => { navigator.clipboard?.writeText(group.code); toast({ title: "Code Copied!", description: `Share "${group.code}" with riders.` }); };
  const handleSelectDestination = (point: NavigationPoint) => { toast({ title: "Destination Set", description: point.name }); setShowNavSearch(false); };

  return (
    <div className="h-[100dvh] flex flex-col bg-background overflow-hidden">
      <GroupHeader group={group} onShareCode={handleShareCode} onSettings={() => setShowSettings(true)} onBack={() => window.location.href = "/"} />

      <div className="flex-1 relative overflow-hidden">
        <LiveMap riders={group.riders} currentUserId={currentUserId} followMode={followMode} onToggleFollow={() => setFollowMode(!followMode)} heading={geo.heading || 45} destination={group.destination} waypoints={group.waypoints} className="absolute inset-0" />

        {/* Top overlays */}
        <div className="absolute top-3 left-3 right-3 flex gap-2 z-10">
          <SpeedDisplay speed={currentSpeed} speedLimit={group.speedLimit} className="flex-1 max-w-[120px]" />
          {showNavigation && <TurnByTurnCompact currentInstruction={mockTurnInstruction} distanceToTurn="500m" className="flex-1" />}
          <WeatherWidget weather={mockWeather} className="hidden sm:flex" />
        </div>

        {/* Recording indicator */}
        {isRecording && (
          <div className="absolute top-20 left-3 right-3 z-10">
            <RideRecorder isRecording={isRecording} isPaused={isPaused} onStart={() => setIsRecording(true)} onPause={() => setIsPaused(true)} onResume={() => setIsPaused(false)} onStop={() => { setIsRecording(false); setIsPaused(false); }} onTakePhoto={() => toast({ title: "Photo saved!" })} currentSpeed={currentSpeed} />
          </div>
        )}

        {/* Side buttons */}
        <div className="absolute bottom-32 right-3 flex flex-col gap-2 z-10">
          <button onClick={() => setShowChat(true)} className="w-11 h-11 rounded-full bg-secondary/80 flex items-center justify-center"><MessageCircle className="w-5 h-5" /></button>
          <button onClick={() => setShowVoiceChat(!showVoiceChat)} className={`w-11 h-11 rounded-full flex items-center justify-center ${showVoiceChat ? 'bg-primary text-primary-foreground' : 'bg-secondary/80'}`}><Mic className="w-5 h-5" /></button>
          <button onClick={() => setShowWaypoints(true)} className="w-11 h-11 rounded-full bg-secondary/80 flex items-center justify-center"><Route className="w-5 h-5" /></button>
          <AlertButton type="wait" onAlert={handleWaitForMe} size="sm" />
          <AlertButton type="sos" onAlert={handleSOS} size="md" />
        </div>

        {showVoiceChat && <VoiceChat riders={group.riders} currentUserId={currentUserId} className="absolute bottom-32 left-3 right-16 z-10" />}
      </div>

      {/* Bottom panel */}
      <div className="relative z-20">
        <QuickActions onNavigate={() => setShowNavSearch(true)} onFindGas={() => toast({ title: "Finding gas stations..." })} onFindRest={() => toast({ title: "Finding rest stops..." })} onTakePhoto={() => toast({ title: "Camera opening..." })} onShareLocation={handleShareCode} onAddWaypoint={() => setShowWaypoints(true)} className="px-3 py-2 bg-background/80 backdrop-blur" />

        <div className="absolute -top-10 left-1/2 -translate-x-1/2 flex gap-2 z-10">
          <button onClick={() => setShowRiderList(!showRiderList)} className="glass-card px-3 py-2 flex items-center gap-2 text-sm">
            <Users className="w-4 h-4" /><span>{ridersOnline}/{group.riders.length}</span>
            {showRiderList ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          <button onClick={() => setShowHistory(true)} className="glass-card px-3 py-2 flex items-center gap-2 text-sm"><History className="w-4 h-4" /></button>
          {!isRecording && <button onClick={() => setIsRecording(true)} className="glass-card px-3 py-2 text-sm text-primary font-medium">● REC</button>}
        </div>

        <StatsBar eta="25 min" distance={12.5} ridersOnline={ridersOnline} totalRiders={group.riders.length} weather={mockWeather} />

        {showRiderList && (
          <div className="max-h-[40vh] overflow-y-auto p-3 space-y-2 border-t border-border/50 bg-background/95 backdrop-blur animate-fade-in">
            {group.riders.map((rider) => <RiderCard key={rider.id} rider={rider} isLeader={rider.id === group.leaderId} isCurrentUser={rider.id === currentUserId} />)}
          </div>
        )}
      </div>

      {/* Modals */}
      {showNavSearch && <NavigationSearch onSelectDestination={handleSelectDestination} onGoToLocation={() => { toast({ title: "Centering..." }); setShowNavSearch(false); }} onClose={() => setShowNavSearch(false)} />}
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {showChat && <GroupChat riders={group.riders} currentUserId={currentUserId} groupName={group.name} onClose={() => setShowChat(false)} onShareLocation={handleShareCode} />}
      {showWaypoints && <WaypointManager waypoints={group.waypoints || []} destination={group.destination} onAddWaypoint={(wp) => setGroup(g => ({ ...g, waypoints: [...(g.waypoints || []), { ...wp, id: Date.now().toString() }] }))} onRemoveWaypoint={(id) => setGroup(g => ({ ...g, waypoints: g.waypoints?.filter(w => w.id !== id) }))} onReorderWaypoints={() => {}} onNavigateToWaypoint={() => toast({ title: "Navigating..." })} onClose={() => setShowWaypoints(false)} />}
      {showHistory && <RideHistory onClose={() => setShowHistory(false)} onViewRide={() => {}} />}
    </div>
  );
};

export default Session;
