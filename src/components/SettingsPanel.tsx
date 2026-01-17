import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import {
  X,
  Bell,
  MapPin,
  Gauge,
  Battery,
  Volume2,
  Vibrate,
  Moon,
  Map,
  Navigation,
  Shield,
  Wifi,
  Download,
  ChevronRight
} from "lucide-react";

interface SettingsPanelProps {
  onClose: () => void;
  className?: string;
}

interface SettingsState {
  notifications: {
    sosAlerts: boolean;
    speedWarnings: boolean;
    riderUpdates: boolean;
    sound: boolean;
    vibrate: boolean;
  };
  map: {
    autoFollow: boolean;
    showBreadcrumbs: boolean;
    showSpeedOverlay: boolean;
    mapStyle: 'standard' | 'satellite' | 'terrain';
    offlineMode: boolean;
  };
  ride: {
    speedLimit: number;
    adaptiveTracking: boolean;
    batteryOptimization: boolean;
    autoRecording: boolean;
  };
  display: {
    darkMode: boolean;
    keepScreenOn: boolean;
    units: 'metric' | 'imperial';
  };
}

export function SettingsPanel({ onClose, className }: SettingsPanelProps) {
  const [settings, setSettings] = useState<SettingsState>({
    notifications: {
      sosAlerts: true,
      speedWarnings: true,
      riderUpdates: true,
      sound: true,
      vibrate: true
    },
    map: {
      autoFollow: true,
      showBreadcrumbs: true,
      showSpeedOverlay: true,
      mapStyle: 'standard',
      offlineMode: false
    },
    ride: {
      speedLimit: 80,
      adaptiveTracking: true,
      batteryOptimization: true,
      autoRecording: true
    },
    display: {
      darkMode: true,
      keepScreenOn: true,
      units: 'metric'
    }
  });

  const updateSetting = <K extends keyof SettingsState>(
    category: K,
    key: keyof SettingsState[K],
    value: SettingsState[K][keyof SettingsState[K]]
  ) => {
    setSettings(prev => ({
      ...prev,
      [category]: { ...prev[category], [key]: value }
    }));
  };

  return (
    <div className={cn(
      "fixed inset-0 z-50 bg-background flex flex-col animate-fade-in",
      className
    )}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border safe-area-top">
        <h2 className="font-display font-semibold text-lg">Settings</h2>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-5 h-5" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
        {/* Notifications Section */}
        <SettingsSection title="Notifications" icon={<Bell className="w-4 h-4" />}>
          <SettingToggle
            label="SOS Alerts"
            description="Critical emergency notifications"
            checked={settings.notifications.sosAlerts}
            onCheckedChange={(v) => updateSetting('notifications', 'sosAlerts', v)}
          />
          <SettingToggle
            label="Speed Warnings"
            description="Alert when riders exceed limit"
            checked={settings.notifications.speedWarnings}
            onCheckedChange={(v) => updateSetting('notifications', 'speedWarnings', v)}
          />
          <SettingToggle
            label="Rider Updates"
            description="Join/leave notifications"
            checked={settings.notifications.riderUpdates}
            onCheckedChange={(v) => updateSetting('notifications', 'riderUpdates', v)}
          />
          <div className="flex gap-4 pt-2">
            <SettingToggle
              label="Sound"
              icon={<Volume2 className="w-4 h-4" />}
              checked={settings.notifications.sound}
              onCheckedChange={(v) => updateSetting('notifications', 'sound', v)}
              compact
            />
            <SettingToggle
              label="Vibrate"
              icon={<Vibrate className="w-4 h-4" />}
              checked={settings.notifications.vibrate}
              onCheckedChange={(v) => updateSetting('notifications', 'vibrate', v)}
              compact
            />
          </div>
        </SettingsSection>

        {/* Map Section */}
        <SettingsSection title="Map" icon={<Map className="w-4 h-4" />}>
          <SettingToggle
            label="Auto Follow"
            description="Keep map centered on you"
            checked={settings.map.autoFollow}
            onCheckedChange={(v) => updateSetting('map', 'autoFollow', v)}
          />
          <SettingToggle
            label="Show Breadcrumbs"
            description="Display rider trails"
            checked={settings.map.showBreadcrumbs}
            onCheckedChange={(v) => updateSetting('map', 'showBreadcrumbs', v)}
          />
          <SettingToggle
            label="Speed Overlay"
            description="Show speeds on markers"
            checked={settings.map.showSpeedOverlay}
            onCheckedChange={(v) => updateSetting('map', 'showSpeedOverlay', v)}
          />
          
          <div className="pt-2">
            <p className="text-sm font-medium mb-2">Map Style</p>
            <div className="flex gap-2">
              {(['standard', 'satellite', 'terrain'] as const).map(style => (
                <button
                  key={style}
                  onClick={() => updateSetting('map', 'mapStyle', style)}
                  className={cn(
                    "flex-1 py-2 px-3 rounded-lg text-xs font-medium capitalize transition-all",
                    settings.map.mapStyle === style
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                  )}
                >
                  {style}
                </button>
              ))}
            </div>
          </div>

          <SettingToggle
            label="Offline Maps"
            description="Download maps for offline use"
            icon={<Download className="w-4 h-4" />}
            checked={settings.map.offlineMode}
            onCheckedChange={(v) => updateSetting('map', 'offlineMode', v)}
          />
        </SettingsSection>

        {/* Ride Section */}
        <SettingsSection title="Ride" icon={<Navigation className="w-4 h-4" />}>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Speed Limit</p>
                <p className="text-xs text-muted-foreground">
                  {settings.ride.speedLimit} km/h
                </p>
              </div>
              <Gauge className="w-4 h-4 text-muted-foreground" />
            </div>
            <Slider
              value={[settings.ride.speedLimit]}
              onValueChange={([v]) => updateSetting('ride', 'speedLimit', v)}
              min={30}
              max={150}
              step={5}
              className="w-full"
            />
          </div>

          <SettingToggle
            label="Adaptive Tracking"
            description="Reduce updates when stationary"
            checked={settings.ride.adaptiveTracking}
            onCheckedChange={(v) => updateSetting('ride', 'adaptiveTracking', v)}
          />
          <SettingToggle
            label="Battery Optimization"
            description="Reduce tracking at low battery"
            icon={<Battery className="w-4 h-4" />}
            checked={settings.ride.batteryOptimization}
            onCheckedChange={(v) => updateSetting('ride', 'batteryOptimization', v)}
          />
          <SettingToggle
            label="Auto Recording"
            description="Start recording when ride begins"
            checked={settings.ride.autoRecording}
            onCheckedChange={(v) => updateSetting('ride', 'autoRecording', v)}
          />
        </SettingsSection>

        {/* Display Section */}
        <SettingsSection title="Display" icon={<Moon className="w-4 h-4" />}>
          <SettingToggle
            label="Dark Mode"
            description="Optimized for outdoor visibility"
            checked={settings.display.darkMode}
            onCheckedChange={(v) => updateSetting('display', 'darkMode', v)}
          />
          <SettingToggle
            label="Keep Screen On"
            description="Prevent screen from sleeping"
            checked={settings.display.keepScreenOn}
            onCheckedChange={(v) => updateSetting('display', 'keepScreenOn', v)}
          />
          
          <div className="pt-2">
            <p className="text-sm font-medium mb-2">Units</p>
            <div className="flex gap-2">
              {(['metric', 'imperial'] as const).map(unit => (
                <button
                  key={unit}
                  onClick={() => updateSetting('display', 'units', unit)}
                  className={cn(
                    "flex-1 py-2 px-3 rounded-lg text-xs font-medium capitalize transition-all",
                    settings.display.units === unit
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                  )}
                >
                  {unit === 'metric' ? 'Metric (km/h)' : 'Imperial (mph)'}
                </button>
              ))}
            </div>
          </div>
        </SettingsSection>

        {/* Safety Section */}
        <SettingsSection title="Safety & Privacy" icon={<Shield className="w-4 h-4" />}>
          <SettingAction
            label="Emergency Contacts"
            description="Manage emergency contacts"
          />
          <SettingAction
            label="Location Sharing"
            description="Control who can see you"
          />
          <SettingAction
            label="Data & Privacy"
            description="Manage your data"
          />
        </SettingsSection>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-border safe-area-bottom">
        <Button variant="outline" className="w-full" onClick={onClose}>
          Save & Close
        </Button>
      </div>
    </div>
  );
}

function SettingsSection({ 
  title, 
  icon, 
  children 
}: { 
  title: string; 
  icon: React.ReactNode; 
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-primary">
        {icon}
        <h3 className="font-display font-semibold text-sm">{title}</h3>
      </div>
      <div className="glass-card p-4 space-y-4">
        {children}
      </div>
    </div>
  );
}

function SettingToggle({
  label,
  description,
  icon,
  checked,
  onCheckedChange,
  compact = false
}: {
  label: string;
  description?: string;
  icon?: React.ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-sm">{label}</span>
        <Switch checked={checked} onCheckedChange={onCheckedChange} />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        {icon && <div className="text-muted-foreground">{icon}</div>}
        <div>
          <p className="text-sm font-medium">{label}</p>
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function SettingAction({
  label,
  description
}: {
  label: string;
  description: string;
}) {
  return (
    <button className="w-full flex items-center justify-between py-1 group">
      <div>
        <p className="text-sm font-medium text-left">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
    </button>
  );
}
