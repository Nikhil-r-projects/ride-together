import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { 
  Search, 
  MapPin, 
  Navigation2, 
  Fuel, 
  Coffee, 
  X,
  Clock,
  Star,
  Locate
} from "lucide-react";
import type { NavigationPoint } from "@/types";

interface NavigationSearchProps {
  onSelectDestination: (point: NavigationPoint) => void;
  onGoToLocation: () => void;
  onClose: () => void;
  className?: string;
}

const recentSearches: NavigationPoint[] = [
  { lat: 34.0522, lng: -118.2437, name: "Mountain Peak Cafe", distance: 12.5, eta: "25 min" },
  { lat: 34.0195, lng: -118.4912, name: "Santa Monica Pier", distance: 28.3, eta: "45 min" },
  { lat: 34.1184, lng: -118.3004, name: "Griffith Observatory", distance: 15.2, eta: "32 min" },
];

const nearbyPlaces: NavigationPoint[] = [
  { lat: 34.05, lng: -118.24, name: "Shell Gas Station", distance: 2.1 },
  { lat: 34.048, lng: -118.238, name: "Starbucks Drive-Thru", distance: 3.4 },
  { lat: 34.052, lng: -118.243, name: "Rest Area Mile 42", distance: 5.8 },
];

export function NavigationSearch({ 
  onSelectDestination, 
  onGoToLocation,
  onClose, 
  className 
}: NavigationSearchProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<'search' | 'recent' | 'nearby'>('search');

  const filteredRecent = recentSearches.filter(p => 
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className={cn(
      "fixed inset-0 z-50 bg-background/95 backdrop-blur-xl animate-fade-in",
      className
    )}>
      {/* Header */}
      <div className="safe-area-top p-4 border-b border-border/50">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="w-5 h-5" />
          </Button>
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search destination..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 bg-secondary/50"
              autoFocus
            />
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mt-4">
          {(['search', 'recent', 'nearby'] as const).map((tab) => (
            <Button
              key={tab}
              variant={activeTab === tab ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setActiveTab(tab)}
              className="capitalize"
            >
              {tab === 'search' && <Search className="w-4 h-4 mr-1" />}
              {tab === 'recent' && <Clock className="w-4 h-4 mr-1" />}
              {tab === 'nearby' && <MapPin className="w-4 h-4 mr-1" />}
              {tab}
            </Button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {/* Go to my location button */}
        <button
          onClick={onGoToLocation}
          className="w-full glass-card p-4 flex items-center gap-3 hover:bg-primary/10 transition-colors"
        >
          <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
            <Locate className="w-5 h-5 text-primary" />
          </div>
          <div className="flex-1 text-left">
            <p className="font-medium text-foreground">Go to My Location</p>
            <p className="text-sm text-muted-foreground">Center map on your position</p>
          </div>
          <Navigation2 className="w-5 h-5 text-primary" />
        </button>

        {/* Results */}
        {activeTab === 'search' && searchQuery && (
          <div className="space-y-2">
            {filteredRecent.map((place, index) => (
              <PlaceCard key={index} place={place} onSelect={onSelectDestination} />
            ))}
            {filteredRecent.length === 0 && (
              <p className="text-center text-muted-foreground py-8">No results found</p>
            )}
          </div>
        )}

        {activeTab === 'recent' && (
          <div className="space-y-2">
            <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-3">
              Recent Destinations
            </h3>
            {recentSearches.map((place, index) => (
              <PlaceCard key={index} place={place} onSelect={onSelectDestination} showStar />
            ))}
          </div>
        )}

        {activeTab === 'nearby' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <Fuel className="w-4 h-4" /> Gas Stations
              </h3>
              {nearbyPlaces.filter((_, i) => i === 0).map((place, index) => (
                <PlaceCard key={index} place={place} onSelect={onSelectDestination} icon="fuel" />
              ))}
            </div>
            <div>
              <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <Coffee className="w-4 h-4" /> Rest Stops
              </h3>
              {nearbyPlaces.filter((_, i) => i > 0).map((place, index) => (
                <PlaceCard key={index} place={place} onSelect={onSelectDestination} icon="rest" />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface PlaceCardProps {
  place: NavigationPoint;
  onSelect: (place: NavigationPoint) => void;
  showStar?: boolean;
  icon?: 'fuel' | 'rest';
}

function PlaceCard({ place, onSelect, showStar, icon }: PlaceCardProps) {
  const Icon = icon === 'fuel' ? Fuel : icon === 'rest' ? Coffee : MapPin;
  
  return (
    <button
      onClick={() => onSelect(place)}
      className="w-full glass-card p-4 flex items-center gap-3 hover:bg-secondary/80 transition-colors text-left"
    >
      <div className={cn(
        "w-10 h-10 rounded-full flex items-center justify-center",
        icon === 'fuel' ? "bg-warning/20" : icon === 'rest' ? "bg-success/20" : "bg-primary/20"
      )}>
        <Icon className={cn(
          "w-5 h-5",
          icon === 'fuel' ? "text-warning" : icon === 'rest' ? "text-success" : "text-primary"
        )} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-foreground truncate">{place.name}</p>
        <p className="text-sm text-muted-foreground">
          {place.distance?.toFixed(1)} km away
          {place.eta && ` • ${place.eta}`}
        </p>
      </div>
      {showStar && <Star className="w-4 h-4 text-accent" />}
      <Navigation2 className="w-4 h-4 text-muted-foreground" />
    </button>
  );
}
