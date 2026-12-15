import { useState, useEffect, useCallback, useRef } from "react";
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
  Locate,
  Loader2,
  Hospital,
  Car
} from "lucide-react";
import { useGeocoding, calculateDistance } from "@/hooks/useGeocoding";
import type { NavigationPoint } from "@/types";

interface NavigationSearchProps {
  onSelectDestination: (point: NavigationPoint) => void;
  onGoToLocation: () => void;
  onClose: () => void;
  userLocation?: { lat: number; lng: number } | null;
  className?: string;
  /** start with this text already searched (e.g. a category chip) */
  initialQuery?: string;
}

// Load recent searches from localStorage
function getRecentSearches(): NavigationPoint[] {
  try {
    const stored = localStorage.getItem('recentSearches');
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Save recent search to localStorage
function saveRecentSearch(point: NavigationPoint) {
  try {
    const existing = getRecentSearches();
    // Remove duplicates and add to front
    const filtered = existing.filter(p => 
      !(Math.abs(p.lat - point.lat) < 0.0001 && Math.abs(p.lng - point.lng) < 0.0001)
    );
    const updated = [point, ...filtered].slice(0, 10); // Keep last 10
    localStorage.setItem('recentSearches', JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function NavigationSearch({ 
  onSelectDestination, 
  onGoToLocation,
  onClose,
  userLocation,
  className,
  initialQuery = "",
}: NavigationSearchProps) {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<'search' | 'recent' | 'nearby'>('search');
  const [searchResults, setSearchResults] = useState<NavigationPoint[]>([]);
  const [recentSearches, setRecentSearches] = useState<NavigationPoint[]>([]);
  const [nearbyPlaces, setNearbyPlaces] = useState<{
    fuel: NavigationPoint[];
    cafe: NavigationPoint[];
    hospital: NavigationPoint[];
  }>({ fuel: [], cafe: [], hospital: [] });
  const [nearbyLoading, setNearbyLoading] = useState(false);

  const { searchPlaces, searchNearbyPlaces, loading, error } = useGeocoding();

  // Load recent searches on mount
  useEffect(() => {
    setRecentSearches(getRecentSearches());
  }, []);

  // Debounced search; ignores answers that arrive after a newer search started
  const searchSeq = useRef(0);
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const seq = ++searchSeq.current;
    const timer = setTimeout(async () => {
      const results = await searchPlaces(searchQuery, userLocation || undefined);
      if (seq !== searchSeq.current) return;
      setSearchResults(results.map(r => {
        const distance = userLocation
          ? calculateDistance(userLocation.lat, userLocation.lng, r.lat, r.lng)
          : undefined;
        const short = r.displayName.split(',').slice(1, 4).map(x => x.trim()).filter(Boolean).join(', ');
        return {
          lat: r.lat,
          lng: r.lng,
          name: r.name,
          address: short || undefined,
          distance,
          eta: distance ? `~${Math.max(1, Math.round((distance / 45) * 60))} min` : undefined,
        };
      }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, searchPlaces, userLocation?.lat, userLocation?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load nearby places when tab is selected
  useEffect(() => {
    if (activeTab === 'nearby' && userLocation && nearbyPlaces.fuel.length === 0) {
      loadNearbyPlaces();
    }
  }, [activeTab, userLocation]);

  const loadNearbyPlaces = useCallback(async () => {
    if (!userLocation) return;
    
    setNearbyLoading(true);
    
    try {
      const [fuelResults, cafeResults, hospitalResults] = await Promise.all([
        searchNearbyPlaces('fuel', userLocation, 15),
        searchNearbyPlaces('cafe', userLocation, 10),
        searchNearbyPlaces('hospital', userLocation, 20)
      ]);

      const mapResults = (results: { lat: number; lng: number; name: string }[]): NavigationPoint[] => 
        results.slice(0, 3).map(r => ({
          lat: r.lat,
          lng: r.lng,
          name: r.name,
          distance: calculateDistance(userLocation.lat, userLocation.lng, r.lat, r.lng),
          eta: `~${Math.round(calculateDistance(userLocation.lat, userLocation.lng, r.lat, r.lng) * 2)} min`
        }));

      setNearbyPlaces({
        fuel: mapResults(fuelResults),
        cafe: mapResults(cafeResults),
        hospital: mapResults(hospitalResults)
      });
    } catch (err) {
      console.error('Failed to load nearby places:', err);
    } finally {
      setNearbyLoading(false);
    }
  }, [userLocation, searchNearbyPlaces]);

  const handleSelect = (place: NavigationPoint) => {
    saveRecentSearch(place);
    onSelectDestination(place);
  };

  const filteredRecent = recentSearches.filter(p => 
    !searchQuery || p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className={cn(
      "fixed inset-0 z-50 bg-background/95 backdrop-blur-xl animate-fade-in",
      className
    )}>
      {/* Header */}
      <div className="safe-area-top p-3 sm:p-4 border-b border-border/50">
        <div className="flex items-center gap-2 sm:gap-3">
          <Button variant="ghost" size="icon" onClick={onClose} className="shrink-0">
            <X className="w-5 h-5" />
          </Button>
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search address, city, or place..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); if (activeTab !== 'search') setActiveTab('search'); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && searchResults[0]) handleSelect(searchResults[0]); }}
              enterKeyHint="search"
              autoComplete="off"
              className="pl-10 bg-secondary/50"
              autoFocus
            />
            {loading && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground animate-spin" />
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 sm:gap-2 mt-3 sm:mt-4 overflow-x-auto">
          {(['search', 'recent', 'nearby'] as const).map((tab) => (
            <Button
              key={tab}
              variant={activeTab === tab ? "default" : "ghost"}
              size="sm"
              onClick={() => setActiveTab(tab)}
              className="capitalize shrink-0 text-xs sm:text-sm"
            >
              {tab === 'search' && <Search className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />}
              {tab === 'recent' && <Clock className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />}
              {tab === 'nearby' && <MapPin className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />}
              {tab}
            </Button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2">
        {/* Go to my location button */}
        <button
          onClick={onGoToLocation}
          className="w-full glass-card p-3 sm:p-4 flex items-center gap-3 hover:bg-primary/10 transition-colors touch-manipulation"
        >
          <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
            <Locate className="w-5 h-5 text-primary" />
          </div>
          <div className="flex-1 text-left min-w-0">
            <p className="font-medium text-foreground">Go to My Location</p>
            <p className="text-sm text-muted-foreground truncate">Center map on your position</p>
          </div>
          <Navigation2 className="w-5 h-5 text-primary shrink-0" />
        </button>

        {/* Error message */}
        {error && (
          <div className="glass-card p-3 bg-destructive/10 border-destructive/20">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {/* Search Results */}
        {activeTab === 'search' && searchQuery.length >= 2 && (
          <div className="space-y-2">
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : searchResults.length > 0 ? (
              searchResults.map((place, index) => (
                <PlaceCard key={index} place={place} onSelect={handleSelect} />
              ))
            ) : (
              <div className="text-center text-muted-foreground py-8 space-y-1">
                <p>No places found for "{searchQuery}"</p>
                <p className="text-xs">Try the full name or add the town, e.g. "Devarayanadurga, Tumakuru".</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'search' && searchQuery.length < 2 && (
          <p className="text-center text-muted-foreground py-8 text-sm">
            Type at least 2 characters to search
          </p>
        )}

        {/* Recent Searches */}
        {activeTab === 'recent' && (
          <div className="space-y-2">
            <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-3">
              Recent Destinations
            </h3>
            {filteredRecent.length > 0 ? (
              filteredRecent.map((place, index) => (
                <PlaceCard key={index} place={place} onSelect={handleSelect} showStar />
              ))
            ) : (
              <p className="text-center text-muted-foreground py-8 text-sm">
                No recent searches yet
              </p>
            )}
          </div>
        )}

        {/* Nearby Places */}
        {activeTab === 'nearby' && (
          <div className="space-y-4">
            {nearbyLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                <span className="ml-2 text-muted-foreground">Finding nearby places...</span>
              </div>
            ) : !userLocation ? (
              <p className="text-center text-muted-foreground py-8 text-sm">
                Enable location to find nearby places
              </p>
            ) : (
              <>
                <NearbySection
                  title="Gas Stations"
                  icon={<Fuel className="w-4 h-4" />}
                  places={nearbyPlaces.fuel}
                  onSelect={handleSelect}
                  iconType="fuel"
                />
                <NearbySection
                  title="Cafes & Rest Stops"
                  icon={<Coffee className="w-4 h-4" />}
                  places={nearbyPlaces.cafe}
                  onSelect={handleSelect}
                  iconType="rest"
                />
                <NearbySection
                  title="Hospitals"
                  icon={<Hospital className="w-4 h-4" />}
                  places={nearbyPlaces.hospital}
                  onSelect={handleSelect}
                  iconType="hospital"
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface NearbySectionProps {
  title: string;
  icon: React.ReactNode;
  places: NavigationPoint[];
  onSelect: (place: NavigationPoint) => void;
  iconType: 'fuel' | 'rest' | 'hospital';
}

function NearbySection({ title, icon, places, onSelect, iconType }: NearbySectionProps) {
  if (places.length === 0) {
    return (
      <div>
        <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
          {icon} {title}
        </h3>
        <p className="text-sm text-muted-foreground pl-6">No {title.toLowerCase()} found nearby</p>
      </div>
    );
  }

  return (
    <div>
      <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
        {icon} {title}
      </h3>
      <div className="space-y-2">
        {places.map((place, index) => (
          <PlaceCard key={index} place={place} onSelect={onSelect} icon={iconType} />
        ))}
      </div>
    </div>
  );
}

interface PlaceCardProps {
  place: NavigationPoint;
  onSelect: (place: NavigationPoint) => void;
  showStar?: boolean;
  icon?: 'fuel' | 'rest' | 'hospital';
}

function PlaceCard({ place, onSelect, showStar, icon }: PlaceCardProps) {
  const IconComponent = icon === 'fuel' ? Fuel : icon === 'rest' ? Coffee : icon === 'hospital' ? Hospital : MapPin;
  
  return (
    <button
      onClick={() => onSelect(place)}
      className="w-full glass-card p-3 sm:p-4 flex items-center gap-3 hover:bg-secondary/80 transition-colors text-left touch-manipulation"
    >
      <div className={cn(
        "w-10 h-10 rounded-full flex items-center justify-center shrink-0",
        icon === 'fuel' ? "bg-warning/20" : 
        icon === 'rest' ? "bg-success/20" : 
        icon === 'hospital' ? "bg-destructive/20" :
        "bg-primary/20"
      )}>
        <IconComponent className={cn(
          "w-5 h-5",
          icon === 'fuel' ? "text-warning" : 
          icon === 'rest' ? "text-success" : 
          icon === 'hospital' ? "text-destructive" :
          "text-primary"
        )} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-foreground truncate">{place.name}</p>
        {place.address && <p className="text-xs text-muted-foreground truncate">{place.address}</p>}
        <p className="text-sm text-muted-foreground truncate">
          {place.distance !== undefined ? `${place.distance.toFixed(1)} km away` : 'Distance unknown'}
          {place.eta && ` • ${place.eta}`}
        </p>
      </div>
      {showStar && <Star className="w-4 h-4 text-accent shrink-0" />}
      <Navigation2 className="w-4 h-4 text-muted-foreground shrink-0" />
    </button>
  );
}
