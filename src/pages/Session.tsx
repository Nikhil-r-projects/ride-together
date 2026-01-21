import { useState } from "react";
import { useSearchParams } from "react-router-dom";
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
import { TurnByTurnCompact } from "@/components/TurnByTurn";
import { LocationPermissionPrompt } from "@/components/LocationPermissionPrompt";
import { useToast } from "@/hooks/use-toast";
import { ChevronUp, ChevronDown, Users, Mic, MessageCircle, History, Route, Loader2 } from "lucide-react";
import type { Group, WeatherData, NavigationPoint } from "@/types";

const mockWeather: WeatherData = { temp: 24, condition: "clear", humidity: 45, windSpeed: 12, windDirection: 180 };
const mockTurnInstruction = { id: "1", type: "right" as const, instruction: "Turn right onto Mountain Rd", distance: "500m", isNext: true };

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
  const { group, riders, currentRiderId, loading, error, geolocation } = useGroup();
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
  const [localWaypoints, setLocalWaypoints] = useState<Group['waypoints']>([]);
  const { toast } = useToast();

  // Create mock group with user's actual location
  const mockGroup = createMockGroup(geolocation.latitude, geolocation.longitude);

  // Use real data or fallback to mock for demo
  const activeGroup = group || mockGroup;
  
  // Update mock riders with user's actual location
  const activeRiders = riders.length > 0 ? riders : mockGroup.riders.map((rider, index) => {
    if (index === 0 && geolocation.latitude && geolocation.longitude) {
      return {
        ...rider,
        location: {
          ...rider.location,
          lat: geolocation.latitude,
          lng: geolocation.longitude,
          speed: geolocation.speed || 0,
          heading: geolocation.heading || 0,
        }
      };
    }
    return rider;
  });
  
  const currentUserId = currentRiderId || "1";
  const currentSpeed = geolocation.speed || 0;
  const ridersOnline = activeRiders.filter(r => r.stats.isOnline).length;
  
  const hasLocationError = geolocation.error && !geolocation.latitude;

  const handleSOS = () => toast({ title: "🚨 SOS Alert Sent!", description: "All group members have been notified.", variant: "destructive" });
  const handleWaitForMe = () => toast({ title: "✋ Wait Alert Sent", description: "The group leader has been notified." });
  const handleShareCode = () => { navigator.clipboard?.writeText(activeGroup.code); toast({ title: "Code Copied!", description: `Share "${activeGroup.code}" with riders.` }); };
  const handleSelectDestination = (point: NavigationPoint) => { toast({ title: "Destination Set", description: point.name }); setShowNavSearch(false); };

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

  if (error && !group) {
    // Show demo mode if there's an error (likely not authenticated)
    console.log('Session error, using demo mode:', error);
  }

  const waypoints = activeGroup.waypoints || localWaypoints || [];

  return (
    <div className="h-[100dvh] flex flex-col bg-background overflow-hidden safe-area-top safe-area-bottom">
      <GroupHeader group={activeGroup} onShareCode={handleShareCode} onSettings={() => setShowSettings(true)} onBack={() => window.location.href = "/"} />

      <div className="flex-1 relative overflow-hidden">
        <LiveMap 
          riders={activeRiders} 
          currentUserId={currentUserId} 
          followMode={followMode} 
          onToggleFollow={() => setFollowMode(!followMode)} 
          heading={geolocation.heading || 0} 
          destination={activeGroup.destination} 
          waypoints={waypoints} 
          className="absolute inset-0"
          isLoadingLocation={geolocation.loading}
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
          {showNavigation && <TurnByTurnCompact currentInstruction={mockTurnInstruction} distanceToTurn="500m" className="flex-1 min-w-0" />}
          <WeatherWidget weather={mockWeather} className="hidden md:flex flex-shrink-0" />
        </div>

        {/* Recording indicator */}
        {isRecording && (
          <div className="absolute top-16 sm:top-20 left-2 right-2 sm:left-3 sm:right-3 z-10">
            <RideRecorder isRecording={isRecording} isPaused={isPaused} onStart={() => setIsRecording(true)} onPause={() => setIsPaused(true)} onResume={() => setIsPaused(false)} onStop={() => { setIsRecording(false); setIsPaused(false); }} onTakePhoto={() => toast({ title: "Photo saved!" })} currentSpeed={currentSpeed} />
          </div>
        )}

        {/* Side buttons - repositioned for mobile */}
        <div className="absolute bottom-40 sm:bottom-32 right-2 sm:right-3 flex flex-col gap-1.5 sm:gap-2 z-10">
          <button onClick={() => setShowChat(true)} className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-secondary/90 backdrop-blur flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
            <MessageCircle className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button onClick={() => setShowVoiceChat(!showVoiceChat)} className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation ${showVoiceChat ? 'bg-primary text-primary-foreground' : 'bg-secondary/90 backdrop-blur'}`}>
            <Mic className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button onClick={() => setShowWaypoints(true)} className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-secondary/90 backdrop-blur flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation">
            <Route className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <AlertButton type="wait" onAlert={handleWaitForMe} size="sm" />
          <AlertButton type="sos" onAlert={handleSOS} size="sm" />
        </div>

        {showVoiceChat && <VoiceChat riders={activeRiders} currentUserId={currentUserId} className="absolute bottom-40 sm:bottom-32 left-2 right-14 sm:left-3 sm:right-16 z-10" />}
      </div>

      {/* Bottom panel - mobile optimized */}
      <div className="relative z-20 safe-area-bottom">
        <QuickActions onNavigate={() => setShowNavSearch(true)} onFindGas={() => toast({ title: "Finding gas stations..." })} onFindRest={() => toast({ title: "Finding rest stops..." })} onTakePhoto={() => toast({ title: "Camera opening..." })} onShareLocation={handleShareCode} onAddWaypoint={() => setShowWaypoints(true)} className="px-2 sm:px-3 py-2 bg-background/90 backdrop-blur" />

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

        <StatsBar eta="25 min" distance={12.5} ridersOnline={ridersOnline} totalRiders={activeRiders.length} weather={mockWeather} />

        {showRiderList && (
          <div className="max-h-[35vh] sm:max-h-[40vh] overflow-y-auto p-2 sm:p-3 space-y-2 border-t border-border/50 bg-background/95 backdrop-blur animate-fade-in">
            {activeRiders.map((rider) => <RiderCard key={rider.id} rider={rider} isLeader={rider.id === activeGroup.leaderId} isCurrentUser={rider.id === currentUserId} />)}
          </div>
        )}
      </div>

      {/* Modals */}
      {showNavSearch && <NavigationSearch onSelectDestination={handleSelectDestination} onGoToLocation={() => { toast({ title: "Centering..." }); setFollowMode(true); setShowNavSearch(false); }} onClose={() => setShowNavSearch(false)} userLocation={geolocation.latitude && geolocation.longitude ? { lat: geolocation.latitude, lng: geolocation.longitude } : null} />}
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {showChat && <GroupChat riders={activeRiders} currentUserId={currentUserId} groupName={activeGroup.name} onClose={() => setShowChat(false)} onShareLocation={handleShareCode} />}
      {showWaypoints && <WaypointManager 
        waypoints={waypoints} 
        destination={activeGroup.destination} 
        onAddWaypoint={(wp) => setLocalWaypoints(prev => [...(prev || []), { ...wp, id: Date.now().toString() }])} 
        onRemoveWaypoint={(id) => setLocalWaypoints(prev => prev?.filter(w => w.id !== id))} 
        onReorderWaypoints={() => {}} 
        onNavigateToWaypoint={() => toast({ title: "Navigating..." })} 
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
