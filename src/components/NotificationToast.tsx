import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Bell,
  UserPlus,
  UserMinus,
  Gauge,
  Battery,
  Navigation,
  X,
  MapPin
} from "lucide-react";
import type { Alert } from "@/types";

interface NotificationToastProps {
  alert: Alert;
  onDismiss: () => void;
  onAcknowledge?: () => void;
  className?: string;
}

const alertConfigs = {
  sos: {
    icon: AlertTriangle,
    color: 'bg-destructive',
    textColor: 'text-destructive',
    title: 'SOS Alert!',
    vibrate: [200, 100, 200, 100, 200]
  },
  wait_for_me: {
    icon: Bell,
    color: 'bg-warning',
    textColor: 'text-warning',
    title: 'Wait Request',
    vibrate: [200, 100, 200]
  },
  speed_exceeded: {
    icon: Gauge,
    color: 'bg-orange-500',
    textColor: 'text-orange-500',
    title: 'Speed Warning',
    vibrate: [100, 50, 100]
  },
  deviation: {
    icon: Navigation,
    color: 'bg-accent',
    textColor: 'text-accent',
    title: 'Route Deviation',
    vibrate: [100]
  },
  fuel_low: {
    icon: Battery,
    color: 'bg-warning',
    textColor: 'text-warning',
    title: 'Low Fuel Alert',
    vibrate: [100, 50, 100]
  },
  rest_suggestion: {
    icon: MapPin,
    color: 'bg-primary',
    textColor: 'text-primary',
    title: 'Rest Suggested',
    vibrate: [100]
  }
};

export function NotificationToast({
  alert,
  onDismiss,
  onAcknowledge,
  className
}: NotificationToastProps) {
  const [isVisible, setIsVisible] = useState(false);
  const config = alertConfigs[alert.type];
  const Icon = config.icon;

  useEffect(() => {
    // Trigger vibration
    if ('vibrate' in navigator) {
      navigator.vibrate(config.vibrate);
    }

    // Animate in
    setIsVisible(true);

    // Auto-dismiss after 5 seconds for non-critical alerts
    if (alert.type !== 'sos') {
      const timeout = setTimeout(() => {
        setIsVisible(false);
        setTimeout(onDismiss, 300);
      }, 5000);
      return () => clearTimeout(timeout);
    }
  }, [alert.type, onDismiss]);

  return (
    <div className={cn(
      "fixed top-4 left-4 right-4 z-[100] transition-all duration-300 safe-area-top",
      isVisible ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0",
      className
    )}>
      <div className={cn(
        "glass-card p-4 border-l-4",
        alert.type === 'sos' && "border-destructive bg-destructive/10",
        alert.type === 'wait_for_me' && "border-warning bg-warning/10",
        alert.type === 'speed_exceeded' && "border-orange-500 bg-orange-500/10",
        alert.type !== 'sos' && alert.type !== 'wait_for_me' && alert.type !== 'speed_exceeded' && "border-primary bg-primary/10"
      )}>
        <div className="flex items-start gap-3">
          {/* Icon */}
          <div className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center shrink-0",
            config.color
          )}>
            <Icon className="w-5 h-5 text-white" />
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <h4 className={cn("font-semibold", config.textColor)}>
                {config.title}
              </h4>
              <button
                onClick={() => {
                  setIsVisible(false);
                  setTimeout(onDismiss, 300);
                }}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              {alert.riderName}: {alert.message}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {new Date(alert.timestamp).toLocaleTimeString()}
            </p>
          </div>
        </div>

        {/* Action buttons for SOS */}
        {alert.type === 'sos' && onAcknowledge && (
          <div className="flex gap-2 mt-3">
            <button
              onClick={onAcknowledge}
              className="flex-1 py-2 rounded-lg bg-destructive text-destructive-foreground text-sm font-medium"
            >
              Acknowledge
            </button>
            <button
              onClick={() => {
                // Open map to location
                window.open(
                  `https://maps.google.com?q=${alert.location.lat},${alert.location.lng}`,
                  '_blank'
                );
              }}
              className="flex-1 py-2 rounded-lg bg-secondary text-foreground text-sm font-medium"
            >
              Navigate
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Notification stack for multiple alerts
export function NotificationStack({
  alerts,
  onDismiss,
  onAcknowledge
}: {
  alerts: Alert[];
  onDismiss: (id: string) => void;
  onAcknowledge?: (id: string) => void;
}) {
  // Show only latest 3 notifications
  const visibleAlerts = alerts.slice(-3);

  return (
    <div className="fixed top-4 left-4 right-4 z-[100] space-y-2 safe-area-top">
      {visibleAlerts.map((alert, index) => (
        <div
          key={alert.id}
          className="animate-slide-down"
          style={{ 
            animationDelay: `${index * 100}ms`,
            zIndex: 100 - index
          }}
        >
          <NotificationToast
            alert={alert}
            onDismiss={() => onDismiss(alert.id)}
            onAcknowledge={onAcknowledge ? () => onAcknowledge(alert.id) : undefined}
          />
        </div>
      ))}
    </div>
  );
}
