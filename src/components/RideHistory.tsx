import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  X,
  Calendar,
  Route,
  Clock,
  Gauge,
  TrendingUp,
  Users,
  MapPin,
  ChevronRight,
  Download,
  Share2,
  Trash2
} from "lucide-react";

interface RideRecord {
  id: string;
  date: Date;
  name: string;
  duration: number; // seconds
  distance: number; // km
  avgSpeed: number;
  maxSpeed: number;
  elevation: number;
  riders: number;
  startLocation: string;
  endLocation: string;
}

interface RideHistoryProps {
  onClose: () => void;
  onViewRide: (ride: RideRecord) => void;
  className?: string;
}

const mockRides: RideRecord[] = [
  {
    id: "1",
    date: new Date(Date.now() - 86400000),
    name: "Mountain Peak Adventure",
    duration: 7200,
    distance: 125.5,
    avgSpeed: 62,
    maxSpeed: 95,
    elevation: 1250,
    riders: 5,
    startLocation: "Downtown Meetup",
    endLocation: "Mountain Peak Cafe"
  },
  {
    id: "2",
    date: new Date(Date.now() - 172800000),
    name: "Coastal Highway Cruise",
    duration: 5400,
    distance: 98.2,
    avgSpeed: 65,
    maxSpeed: 88,
    elevation: 320,
    riders: 3,
    startLocation: "Beach Parking",
    endLocation: "Sunset Point"
  },
  {
    id: "3",
    date: new Date(Date.now() - 604800000),
    name: "Weekend Canyon Run",
    duration: 10800,
    distance: 210.8,
    avgSpeed: 70,
    maxSpeed: 110,
    elevation: 2100,
    riders: 8,
    startLocation: "City Center",
    endLocation: "Canyon Lodge"
  }
];

export function RideHistory({
  onClose,
  onViewRide,
  className
}: RideHistoryProps) {
  const [rides] = useState<RideRecord[]>(mockRides);
  const [selectedRide, setSelectedRide] = useState<RideRecord | null>(null);

  const formatDuration = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  };

  const formatDate = (date: Date) => {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }
    return date.toLocaleDateString(undefined, { 
      weekday: 'short', 
      month: 'short', 
      day: 'numeric' 
    });
  };

  // Stats summary
  const totalRides = rides.length;
  const totalDistance = rides.reduce((sum, r) => sum + r.distance, 0);
  const totalDuration = rides.reduce((sum, r) => sum + r.duration, 0);

  return (
    <div className={cn(
      "fixed inset-0 z-50 bg-background flex flex-col animate-fade-in",
      className
    )}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border safe-area-top">
        <h2 className="font-display font-semibold text-lg">Ride History</h2>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-5 h-5" />
        </Button>
      </div>

      {/* Stats summary */}
      <div className="px-4 py-4 border-b border-border/50">
        <div className="grid grid-cols-3 gap-3">
          <StatCard
            icon={<Route className="w-4 h-4" />}
            label="Total Distance"
            value={`${totalDistance.toFixed(0)} km`}
          />
          <StatCard
            icon={<Clock className="w-4 h-4" />}
            label="Ride Time"
            value={formatDuration(totalDuration)}
          />
          <StatCard
            icon={<Calendar className="w-4 h-4" />}
            label="Rides"
            value={totalRides.toString()}
          />
        </div>
      </div>

      {/* Rides list */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {rides.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Route className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p className="font-medium">No rides recorded yet</p>
            <p className="text-sm">Start a ride to see your history</p>
          </div>
        ) : (
          rides.map(ride => (
            <RideCard
              key={ride.id}
              ride={ride}
              formatDuration={formatDuration}
              formatDate={formatDate}
              onClick={() => setSelectedRide(ride)}
            />
          ))
        )}
      </div>

      {/* Ride detail modal */}
      {selectedRide && (
        <RideDetail
          ride={selectedRide}
          formatDuration={formatDuration}
          formatDate={formatDate}
          onClose={() => setSelectedRide(null)}
          onViewOnMap={() => {
            onViewRide(selectedRide);
            onClose();
          }}
        />
      )}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="glass-card p-3 text-center">
      <div className="flex justify-center text-primary mb-1">{icon}</div>
      <p className="text-lg font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function RideCard({
  ride,
  formatDuration,
  formatDate,
  onClick
}: {
  ride: RideRecord;
  formatDuration: (seconds: number) => string;
  formatDate: (date: Date) => string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full glass-card p-4 text-left group hover:border-primary/50 transition-colors"
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs text-muted-foreground">
              {formatDate(ride.date)}
            </span>
            <span className="text-xs text-muted-foreground">•</span>
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Users className="w-3 h-3" />
              {ride.riders}
            </span>
          </div>
          <h3 className="font-semibold truncate">{ride.name}</h3>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {ride.startLocation} → {ride.endLocation}
          </p>
        </div>
        <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
      </div>

      <div className="flex items-center gap-4 mt-3 pt-3 border-t border-border/50">
        <div className="flex items-center gap-1 text-xs">
          <Route className="w-3 h-3 text-primary" />
          <span>{ride.distance.toFixed(1)} km</span>
        </div>
        <div className="flex items-center gap-1 text-xs">
          <Clock className="w-3 h-3 text-muted-foreground" />
          <span>{formatDuration(ride.duration)}</span>
        </div>
        <div className="flex items-center gap-1 text-xs">
          <Gauge className="w-3 h-3 text-muted-foreground" />
          <span>{ride.avgSpeed} km/h avg</span>
        </div>
      </div>
    </button>
  );
}

function RideDetail({
  ride,
  formatDuration,
  formatDate,
  onClose,
  onViewOnMap
}: {
  ride: RideRecord;
  formatDuration: (seconds: number) => string;
  formatDate: (date: Date) => string;
  onClose: () => void;
  onViewOnMap: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] bg-background/80 backdrop-blur flex items-end animate-fade-in">
      <div className="w-full bg-background rounded-t-3xl p-6 animate-slide-up safe-area-bottom">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-semibold text-lg">{ride.name}</h3>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="w-5 h-5" />
          </Button>
        </div>

        <p className="text-sm text-muted-foreground mb-4">
          {formatDate(ride.date)} • {ride.riders} riders
        </p>

        {/* Route */}
        <div className="flex items-center gap-3 mb-4">
          <div className="flex flex-col items-center">
            <div className="w-3 h-3 rounded-full bg-primary" />
            <div className="w-0.5 h-8 bg-border" />
            <div className="w-3 h-3 rounded-full bg-accent" />
          </div>
          <div className="flex-1 space-y-2">
            <p className="text-sm">{ride.startLocation}</p>
            <p className="text-sm">{ride.endLocation}</p>
          </div>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          <DetailStat icon={<Route />} label="Distance" value={`${ride.distance.toFixed(1)} km`} />
          <DetailStat icon={<Clock />} label="Duration" value={formatDuration(ride.duration)} />
          <DetailStat icon={<Gauge />} label="Avg Speed" value={`${ride.avgSpeed} km/h`} />
          <DetailStat icon={<TrendingUp />} label="Max Speed" value={`${ride.maxSpeed} km/h`} />
          <DetailStat icon={<MapPin />} label="Elevation" value={`+${ride.elevation} m`} />
          <DetailStat icon={<Users />} label="Riders" value={ride.riders.toString()} />
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1 gap-2">
            <Share2 className="w-4 h-4" />
            Share
          </Button>
          <Button variant="outline" className="flex-1 gap-2">
            <Download className="w-4 h-4" />
            Export
          </Button>
          <Button variant="glow" className="flex-1 gap-2" onClick={onViewOnMap}>
            <MapPin className="w-4 h-4" />
            View Map
          </Button>
        </div>
      </div>
    </div>
  );
}

function DetailStat({
  icon,
  label,
  value
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 p-3 bg-secondary/50 rounded-lg">
      <div className="text-muted-foreground w-4 h-4">{icon}</div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-semibold">{value}</p>
      </div>
    </div>
  );
}
