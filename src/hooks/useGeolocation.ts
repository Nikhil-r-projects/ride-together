import { useState, useEffect, useCallback } from 'react';

interface GeolocationState {
  latitude: number | null;
  longitude: number | null;
  speed: number | null;
  heading: number | null;
  accuracy: number | null;
  timestamp: number | null;
  error: string | null;
  loading: boolean;
  permissionState: PermissionState | null;
}

// Get user-friendly error message from GeolocationPositionError
function getErrorMessage(error: GeolocationPositionError): string {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return "Location permission was denied. Please enable location access in your browser settings.";
    case error.POSITION_UNAVAILABLE:
      return "Location information is unavailable. Please check if GPS is enabled on your device.";
    case error.TIMEOUT:
      return "Location request timed out. Please try again or move to an area with better GPS signal.";
    default:
      return error.message || "An unknown error occurred while getting your location.";
  }
}

export function useGeolocation(enableHighAccuracy = true) {
  const [state, setState] = useState<GeolocationState>({
    latitude: null,
    longitude: null,
    speed: null,
    heading: null,
    accuracy: null,
    timestamp: null,
    error: null,
    loading: true,
    permissionState: null,
  });

  const [watchId, setWatchId] = useState<number | null>(null);

  // Check permission status
  useEffect(() => {
    if ('permissions' in navigator) {
      navigator.permissions.query({ name: 'geolocation' }).then((result) => {
        setState(prev => ({ ...prev, permissionState: result.state }));
        
        // Listen for permission changes
        result.addEventListener('change', () => {
          setState(prev => ({ ...prev, permissionState: result.state }));
          if (result.state === 'granted') {
            startTracking();
          }
        });
      }).catch(() => {
        // Permissions API not available, will rely on geolocation API directly
      });
    }
  }, []);

  const startTracking = useCallback(() => {
    if (!navigator.geolocation) {
      setState(prev => ({
        ...prev,
        error: 'Geolocation is not supported by your browser. Please use a modern browser.',
        loading: false,
      }));
      return;
    }

    setState(prev => ({ ...prev, loading: true, error: null }));

    const id = navigator.geolocation.watchPosition(
      (position) => {
        setState({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          speed: position.coords.speed ? position.coords.speed * 3.6 : 0, // Convert m/s to km/h
          heading: position.coords.heading || 0,
          accuracy: position.coords.accuracy,
          timestamp: position.timestamp,
          error: null,
          loading: false,
          permissionState: 'granted',
        });
      },
      (error) => {
        setState(prev => ({
          ...prev,
          error: getErrorMessage(error),
          loading: false,
          permissionState: error.code === error.PERMISSION_DENIED ? 'denied' : prev.permissionState,
        }));
      },
      {
        enableHighAccuracy,
        timeout: 15000, // Increased timeout for slower devices
        maximumAge: 5000, // Allow slightly cached positions
      }
    );

    setWatchId(id);
  }, [enableHighAccuracy]);

  const stopTracking = useCallback(() => {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      setWatchId(null);
    }
  }, [watchId]);

  useEffect(() => {
    startTracking();
    return () => stopTracking();
  }, []);

  return { 
    ...state, 
    startTracking, 
    stopTracking, 
    isTracking: watchId !== null,
    retry: startTracking 
  };
}
