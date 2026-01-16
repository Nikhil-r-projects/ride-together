import { useState } from "react";
import { GroupHeader } from "@/components/GroupHeader";
import { MapPlaceholder } from "@/components/MapPlaceholder";
import { SpeedDisplay } from "@/components/SpeedDisplay";
import { StatsBar } from "@/components/StatsBar";
import { RiderCard } from "@/components/RiderCard";
import { AlertButton } from "@/components/AlertButton";
import { Button } from "@/components/ui/button";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useToast } from "@/hooks/use-toast";
import { ChevronUp, ChevronDown, List } from "lucide-react";
import type { Group, Rider } from "@/types";

// Mock data for demo
const mockGroup: Group = {
  id: "1",
  name: "Weekend Warriors",
  code: "RIDE42",
  leaderId: "1",
  destination: {
    lat: 34.0522,
    lng: -118.2437,
    address: "Mountain Peak Cafe"
  },
  speedLimit: 80,
  status: "active",
  riders: [
    {
      id: "1",
      name: "Alex",
      location: { lat: 34.05, lng: -118.24, speed: 65, heading: 45, accuracy: 10, timestamp: Date.now() },
      stats: { eta: "25 min", distanceToDest: 12.5, isOnline: true, batteryLevel: 85 },
      breadcrumbs: []
    },
    {
      id: "2", 
      name: "Jordan",
      location: { lat: 34.048, lng: -118.238, speed: 58, heading: 42, accuracy: 15, timestamp: Date.now() },
      stats: { eta: "28 min", distanceToDest: 13.2, isOnline: true, batteryLevel: 62 },
      breadcrumbs: []
    },
    {
      id: "3",
      name: "Sam",
      location: { lat: 34.046, lng: -118.235, speed: 72, heading: 48, accuracy: 12, timestamp: Date.now() },
      stats: { eta: "22 min", distanceToDest: 11.8, isOnline: true, batteryLevel: 34 },
      breadcrumbs: []
    },
    {
      id: "4",
      name: "Riley",
      location: { lat: 34.044, lng: -118.232, speed: 0, heading: 0, accuracy: 20, timestamp: Date.now() - 60000 },
      stats: { eta: "--", distanceToDest: 14.5, isOnline: false, batteryLevel: 15 },
      breadcrumbs: []
    }
  ],
  createdAt: Date.now()
};

const Session = () => {
  const [group] = useState<Group>(mockGroup);
  const [followMode, setFollowMode] = useState(true);
  const [showRiderList, setShowRiderList] = useState(false);
  const { toast } = useToast();
  const geo = useGeolocation();

  const currentUserId = "2"; // Simulating current user
  const currentSpeed = geo.speed || 58;

  const handleSOS = () => {
    toast({
      title: "🚨 SOS Alert Sent!",
      description: "All group members have been notified of your location.",
      variant: "destructive",
    });
  };

  const handleWaitForMe = () => {
    toast({
      title: "✋ Wait Alert Sent",
      description: "The group leader has been notified.",
    });
  };

  const handleShareCode = () => {
    navigator.clipboard?.writeText(group.code);
    toast({
      title: "Code Copied!",
      description: `Share "${group.code}" with your riders.`,
    });
  };

  const handleSettings = () => {
    toast({
      title: "Settings",
      description: "Group settings coming soon...",
    });
  };

  const ridersOnline = group.riders.filter(r => r.stats.isOnline).length;

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      {/* Header */}
      <GroupHeader 
        group={group}
        onShareCode={handleShareCode}
        onSettings={handleSettings}
      />

      {/* Map Area */}
      <div className="flex-1 relative">
        <MapPlaceholder
          riders={group.riders}
          currentUserId={currentUserId}
          followMode={followMode}
          onToggleFollow={() => setFollowMode(!followMode)}
          className="absolute inset-0"
        />

        {/* Speed Display Overlay */}
        <div className="absolute top-4 left-4 right-4">
          <SpeedDisplay 
            speed={currentSpeed} 
            speedLimit={group.speedLimit}
            className="max-w-xs"
          />
        </div>

        {/* Alert Buttons */}
        <div className="absolute bottom-24 right-4 flex flex-col gap-4">
          <AlertButton type="wait" onAlert={handleWaitForMe} />
          <AlertButton type="sos" onAlert={handleSOS} />
        </div>
      </div>

      {/* Bottom Panel */}
      <div className="relative">
        {/* Toggle Button */}
        <button
          onClick={() => setShowRiderList(!showRiderList)}
          className="absolute -top-10 left-1/2 -translate-x-1/2 glass-card px-4 py-2 flex items-center gap-2 text-sm"
        >
          <List className="w-4 h-4" />
          <span>Riders</span>
          {showRiderList ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronUp className="w-4 h-4" />
          )}
        </button>

        {/* Stats Bar */}
        <StatsBar
          eta="25 min"
          distance={12.5}
          ridersOnline={ridersOnline}
          totalRiders={group.riders.length}
        />

        {/* Expandable Rider List */}
        {showRiderList && (
          <div className="max-h-64 overflow-y-auto p-4 space-y-3 border-t border-border/50 bg-background/95 backdrop-blur animate-slide-up">
            {group.riders.map((rider) => (
              <RiderCard
                key={rider.id}
                rider={rider}
                isLeader={rider.id === group.leaderId}
                isCurrentUser={rider.id === currentUserId}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Session;
