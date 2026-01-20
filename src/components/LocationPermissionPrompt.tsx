import { useState } from "react";
import { MapPin, AlertTriangle, RefreshCw, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface LocationPermissionPromptProps {
  error: string | null;
  permissionState: PermissionState | null;
  onRetry: () => void;
  className?: string;
}

export function LocationPermissionPrompt({
  error,
  permissionState,
  onRetry,
  className
}: LocationPermissionPromptProps) {
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetry = async () => {
    setIsRetrying(true);
    onRetry();
    setTimeout(() => setIsRetrying(false), 1000);
  };

  const getErrorInfo = () => {
    if (permissionState === 'denied') {
      return {
        title: "Location Access Denied",
        description: "Please enable location access in your browser/device settings to see your position on the map.",
        icon: <AlertTriangle className="w-8 h-8 text-warning" />,
        tips: [
          "Open your browser settings",
          "Find 'Site Settings' or 'Permissions'",
          "Enable Location for this site",
          "Refresh the page"
        ]
      };
    }

    if (error?.includes('timeout')) {
      return {
        title: "Location Request Timed Out",
        description: "We couldn't get your location in time. This may be due to GPS signal or network issues.",
        icon: <RefreshCw className="w-8 h-8 text-muted-foreground" />,
        tips: [
          "Move to an area with better GPS signal",
          "Ensure you're connected to the internet",
          "Try enabling High Accuracy mode"
        ]
      };
    }

    if (error?.includes('unavailable')) {
      return {
        title: "Location Unavailable",
        description: "Your device couldn't determine your location. Make sure GPS is enabled.",
        icon: <MapPin className="w-8 h-8 text-destructive" />,
        tips: [
          "Enable GPS/Location Services on your device",
          "Check if you're indoors - move near a window",
          "Restart your browser"
        ]
      };
    }

    return {
      title: "Location Error",
      description: error || "We couldn't access your location. Please check your settings.",
      icon: <MapPin className="w-8 h-8 text-muted-foreground" />,
      tips: [
        "Allow location access when prompted",
        "Check your device's location settings"
      ]
    };
  };

  const info = getErrorInfo();

  return (
    <div className={cn(
      "glass-card p-4 sm:p-6 max-w-sm mx-auto animate-fade-in",
      className
    )}>
      <div className="flex flex-col items-center text-center gap-4">
        <div className="w-16 h-16 rounded-full bg-secondary/50 flex items-center justify-center">
          {info.icon}
        </div>
        
        <div>
          <h3 className="text-lg font-semibold mb-2">{info.title}</h3>
          <p className="text-sm text-muted-foreground">{info.description}</p>
        </div>

        <div className="w-full text-left bg-secondary/30 rounded-lg p-3">
          <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
            <Settings className="w-3 h-3" /> How to fix:
          </p>
          <ul className="text-xs space-y-1">
            {info.tips.map((tip, i) => (
              <li key={i} className="text-muted-foreground">
                {i + 1}. {tip}
              </li>
            ))}
          </ul>
        </div>

        <Button 
          onClick={handleRetry} 
          className="w-full"
          disabled={isRetrying}
        >
          {isRetrying ? (
            <>
              <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
              Retrying...
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4 mr-2" />
              Try Again
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
