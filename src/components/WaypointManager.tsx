import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  X,
  Plus,
  GripVertical,
  Fuel,
  Coffee,
  Camera,
  MapPin,
  Navigation,
  Trash2,
  Edit2,
  Check
} from "lucide-react";

interface Waypoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: 'fuel' | 'rest' | 'scenic' | 'custom';
  distance?: number;
  eta?: string;
}

interface WaypointManagerProps {
  waypoints: Waypoint[];
  destination: { lat: number; lng: number; address: string } | null;
  onAddWaypoint: (waypoint: Omit<Waypoint, 'id'>) => void;
  onRemoveWaypoint: (id: string) => void;
  onReorderWaypoints: (waypoints: Waypoint[]) => void;
  onNavigateToWaypoint: (waypoint: Waypoint) => void;
  onClose: () => void;
  className?: string;
}

const waypointTypes = [
  { type: 'fuel' as const, icon: Fuel, label: 'Gas Station', color: 'text-warning' },
  { type: 'rest' as const, icon: Coffee, label: 'Rest Stop', color: 'text-accent' },
  { type: 'scenic' as const, icon: Camera, label: 'Scenic Point', color: 'text-primary' },
  { type: 'custom' as const, icon: MapPin, label: 'Custom', color: 'text-muted-foreground' },
];

export function WaypointManager({
  waypoints,
  destination,
  onAddWaypoint,
  onRemoveWaypoint,
  onReorderWaypoints,
  onNavigateToWaypoint,
  onClose,
  className
}: WaypointManagerProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWaypointName, setNewWaypointName] = useState("");
  const [newWaypointType, setNewWaypointType] = useState<Waypoint['type']>('custom');
  const [editingId, setEditingId] = useState<string | null>(null);

  const handleAddWaypoint = () => {
    if (!newWaypointName.trim()) return;
    
    onAddWaypoint({
      name: newWaypointName,
      lat: 34.05 + Math.random() * 0.01,
      lng: -118.24 + Math.random() * 0.01,
      type: newWaypointType,
      distance: Math.random() * 10 + 2,
      eta: `${Math.floor(Math.random() * 20) + 5} min`
    });
    
    setNewWaypointName("");
    setShowAddForm(false);
  };

  const getWaypointIcon = (type: Waypoint['type']) => {
    const config = waypointTypes.find(t => t.type === type);
    return config || waypointTypes[3];
  };

  return (
    <div className={cn(
      "fixed inset-0 z-50 bg-background flex flex-col animate-fade-in",
      className
    )}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border safe-area-top">
        <h2 className="font-display font-semibold text-lg">Route & Waypoints</h2>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-5 h-5" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Destination */}
        {destination && (
          <div className="p-4 border-b border-border/50">
            <div className="flex items-center gap-2 text-primary mb-2">
              <Navigation className="w-4 h-4" />
              <span className="text-sm font-medium">Final Destination</span>
            </div>
            <div className="glass-card p-3 flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
                <Navigation className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1">
                <p className="font-medium">{destination.address}</p>
                <p className="text-xs text-muted-foreground">
                  {destination.lat.toFixed(4)}, {destination.lng.toFixed(4)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Waypoints list */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-muted-foreground">
              Waypoints ({waypoints.length})
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAddForm(true)}
              className="gap-1"
            >
              <Plus className="w-4 h-4" />
              Add
            </Button>
          </div>

          {/* Add form */}
          {showAddForm && (
            <div className="glass-card p-4 mb-4 space-y-3 animate-fade-in">
              <Input
                value={newWaypointName}
                onChange={(e) => setNewWaypointName(e.target.value)}
                placeholder="Waypoint name..."
                autoFocus
              />
              
              <div className="flex gap-2">
                {waypointTypes.map(({ type, icon: Icon, label, color }) => (
                  <button
                    key={type}
                    onClick={() => setNewWaypointType(type)}
                    className={cn(
                      "flex-1 flex flex-col items-center gap-1 p-2 rounded-lg transition-all",
                      newWaypointType === type
                        ? "bg-primary/20 border border-primary"
                        : "bg-secondary hover:bg-secondary/80"
                    )}
                  >
                    <Icon className={cn("w-4 h-4", color)} />
                    <span className="text-xs">{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setShowAddForm(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="glow"
                  className="flex-1"
                  onClick={handleAddWaypoint}
                  disabled={!newWaypointName.trim()}
                >
                  Add Waypoint
                </Button>
              </div>
            </div>
          )}

          {/* Waypoints */}
          {waypoints.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <MapPin className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No waypoints added yet</p>
              <p className="text-xs">Add stops along your route</p>
            </div>
          ) : (
            <div className="space-y-2">
              {waypoints.map((waypoint, index) => {
                const config = getWaypointIcon(waypoint.type);
                const Icon = config.icon;

                return (
                  <div
                    key={waypoint.id}
                    className="glass-card p-3 flex items-center gap-3 group"
                  >
                    <div className="cursor-grab text-muted-foreground">
                      <GripVertical className="w-4 h-4" />
                    </div>
                    
                    <div className="flex items-center justify-center w-8 h-8 rounded-full bg-secondary">
                      <span className="text-xs font-bold text-muted-foreground">
                        {index + 1}
                      </span>
                    </div>

                    <div className={cn(
                      "w-10 h-10 rounded-full flex items-center justify-center",
                      waypoint.type === 'fuel' && "bg-warning/20",
                      waypoint.type === 'rest' && "bg-accent/20",
                      waypoint.type === 'scenic' && "bg-primary/20",
                      waypoint.type === 'custom' && "bg-secondary"
                    )}>
                      <Icon className={cn("w-5 h-5", config.color)} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{waypoint.name}</p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {waypoint.distance && <span>{waypoint.distance.toFixed(1)} km</span>}
                        {waypoint.eta && <span>• {waypoint.eta}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="w-8 h-8"
                        onClick={() => onNavigateToWaypoint(waypoint)}
                      >
                        <Navigation className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="w-8 h-8 text-destructive"
                        onClick={() => onRemoveWaypoint(waypoint.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick add buttons */}
        <div className="p-4 border-t border-border/50">
          <p className="text-xs text-muted-foreground mb-3">Quick Add Nearby</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="gap-2 justify-start">
              <Fuel className="w-4 h-4 text-warning" />
              Nearest Gas
            </Button>
            <Button variant="outline" className="gap-2 justify-start">
              <Coffee className="w-4 h-4 text-accent" />
              Nearest Rest
            </Button>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-border safe-area-bottom">
        <Button variant="glow" className="w-full gap-2">
          <Navigation className="w-4 h-4" />
          Start Navigation
        </Button>
      </div>
    </div>
  );
}
