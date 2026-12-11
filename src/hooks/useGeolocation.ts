import { useState, useEffect, useCallback, useRef } from 'react';

interface GeolocationState {
  latitude: number | null;
  longitude: number | null;
  /** km/h */
  speed: number | null;
  /** Best direction the rider is facing/travelling, degrees clockwise from north */
  heading: number | null;
  /** Direction of travel from GPS (null until moving) */
  courseHeading: number | null;
  /** Phone compass direction (null if unavailable / not granted) */
  compassHeading: number | null;
  accuracy: number | null;
  altitude: number | null;
  timestamp: number | null;
  error: string | null;
  loading: boolean;
  permissionState: PermissionState | null;
}

// Below this speed the GPS course is noise, so the phone compass wins
const MOVING_KMH = 6;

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

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number) {
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Smallest signed difference b - a in degrees (-180..180) */
function angleDiff(a: number, b: number) {
  return ((b - a + 540) % 360) - 180;
}

type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

export function useGeolocation(enableHighAccuracy = true) {
  const [state, setState] = useState<GeolocationState>({
    latitude: null,
    longitude: null,
    speed: null,
    heading: null,
    courseHeading: null,
    compassHeading: null,
    accuracy: null,
    altitude: null,
    timestamp: null,
    error: null,
    loading: true,
    permissionState: null,
  });
  const [isTracking, setIsTracking] = useState(false);
  const [compassNeedsPermission, setCompassNeedsPermission] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastFixRef = useRef<{ lat: number; lng: number; t: number } | null>(null);
  const positionHandlerRef = useRef<((p: GeolocationPosition) => void) | null>(null);
  const lastNativeRef = useRef(0);
  const courseRef = useRef<number | null>(null);
  const compassRef = useRef<number | null>(null);
  const speedRef = useRef<number>(0);

  /** Pick the best heading: GPS course while moving, compass when slow/stopped */
  const combine = useCallback(() => {
    if (speedRef.current >= MOVING_KMH && courseRef.current != null) return courseRef.current;
    return compassRef.current ?? courseRef.current;
  }, []);

  // ---------------------------------------------------------------- GPS
  const startTracking = useCallback(() => {
    if (!navigator.geolocation) {
      setState(prev => ({
        ...prev,
        error: 'Geolocation is not supported by your browser. Please use a modern browser.',
        loading: false,
      }));
      return;
    }

    if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    setState(prev => ({ ...prev, loading: true, error: null }));

    const onPosition = (position: GeolocationPosition) => {
        const { latitude, longitude, accuracy } = position.coords;
        const t = position.timestamp;
        const last = lastFixRef.current;
        const moved = last ? distanceM(last.lat, last.lng, latitude, longitude) : 0;
        const dt = last ? (t - last.t) / 1000 : 0;

        // Speed: trust the device if it reports one, else derive from movement
        let kmh: number;
        if (position.coords.speed != null && !Number.isNaN(position.coords.speed)) {
          kmh = position.coords.speed * 3.6;
        } else if (last && dt > 0.5 && moved > Math.max(3, (accuracy || 0) * 0.5)) {
          kmh = (moved / dt) * 3.6;
        } else {
          kmh = dt > 10 ? 0 : speedRef.current * 0.8; // decay when stationary
        }
        if (kmh > 300) kmh = speedRef.current; // GPS jump
        speedRef.current = kmh;

        // Course: device-reported heading (only meaningful while moving),
        // otherwise the bearing between fixes once we've moved far enough
        const gpsHeading = position.coords.heading;
        if (gpsHeading != null && !Number.isNaN(gpsHeading) && kmh >= 2) {
          courseRef.current = gpsHeading;
        } else if (last && moved >= Math.max(8, accuracy || 0)) {
          courseRef.current = bearingDeg(last.lat, last.lng, latitude, longitude);
        }

        // Only move the reference point once we've travelled a bit, so the
        // bearing between fixes isn't dominated by GPS jitter
        if (!last || moved >= 8 || dt > 15) {
          lastFixRef.current = { lat: latitude, lng: longitude, t };
        }

        setState(prev => ({
          ...prev,
          latitude,
          longitude,
          speed: Math.round(kmh * 10) / 10,
          courseHeading: courseRef.current,
          heading: combine(),
          accuracy,
          altitude: position.coords.altitude ?? null,
          timestamp: t,
          error: null,
          loading: false,
          permissionState: 'granted',
        }));
      };
    positionHandlerRef.current = onPosition;

    const id = navigator.geolocation.watchPosition(
      onPosition,
      (error) => {
        // inside the Android app the native GPS keeps feeding us, so ignore web GPS hiccups
        if (Date.now() - lastNativeRef.current < 15000) return;
        setState(prev => ({
          ...prev,
          error: getErrorMessage(error),
          loading: false,
          permissionState: error.code === error.PERMISSION_DENIED ? 'denied' : prev.permissionState,
        }));
      },
      { enableHighAccuracy, timeout: 15000, maximumAge: 2000 }
    );

    watchIdRef.current = id;
    setIsTracking(true);
  }, [enableHighAccuracy, combine]);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setIsTracking(false);
    }
  }, []);

  useEffect(() => {
    startTracking();
    return () => stopTracking();
  }, [startTracking, stopTracking]);

  // Inside the Ride Together Android app, the phone's native GPS (which keeps running with the
  // screen off) sends fixes as "native-location" events — feed them through the same pipeline.
  useEffect(() => {
    const onNative = (e: Event) => {
      const d = (e as CustomEvent).detail as { lat: number; lng: number; accuracy?: number; speed?: number | null; heading?: number | null; altitude?: number | null; time?: number };
      if (!d || typeof d.lat !== "number") return;
      lastNativeRef.current = Date.now();
      positionHandlerRef.current?.({
        coords: {
          latitude: d.lat, longitude: d.lng, accuracy: d.accuracy ?? 10,
          speed: d.speed ?? null, heading: d.heading ?? null, altitude: d.altitude ?? null,
          altitudeAccuracy: null,
        },
        timestamp: d.time ?? Date.now(),
      } as unknown as GeolocationPosition);
    };
    window.addEventListener("native-location", onNative);
    return () => window.removeEventListener("native-location", onNative);
  }, []);

  // Follow permission changes (e.g. user grants in browser settings)
  useEffect(() => {
    let status: PermissionStatus | null = null;
    const onChange = () => {
      if (!status) return;
      setState(prev => ({ ...prev, permissionState: status!.state }));
      if (status.state === 'granted') startTracking();
    };
    if ('permissions' in navigator) {
      navigator.permissions.query({ name: 'geolocation' }).then((result) => {
        status = result;
        setState(prev => ({ ...prev, permissionState: result.state }));
        result.addEventListener('change', onChange);
      }).catch(() => { /* Permissions API not available */ });
    }
    return () => status?.removeEventListener('change', onChange);
  }, [startTracking]);

  // ---------------------------------------------------------------- Compass
  const compassListening = useRef(false);

  const attachCompass = useCallback(() => {
    if (compassListening.current || typeof window === 'undefined') return;
    compassListening.current = true;

    let lastEmit = 0;
    const handler = (e: Event) => {
      const ev = e as CompassEvent;
      let raw: number | null = null;
      if (typeof ev.webkitCompassHeading === 'number') {
        raw = ev.webkitCompassHeading; // iOS: already clockwise from north
      } else if (ev.absolute && ev.alpha != null) {
        raw = 360 - ev.alpha; // Android absolute: alpha is counter-clockwise
      }
      if (raw == null || Number.isNaN(raw)) return;

      // Correct for landscape screen rotation
      const screenAngle = (window.screen?.orientation?.angle ?? 0) as number;
      raw = (raw + screenAngle + 360) % 360;

      // Low-pass filter (handles the 359° → 0° wrap)
      const prev = compassRef.current;
      const smoothed = prev == null ? raw : (prev + angleDiff(prev, raw) * 0.25 + 360) % 360;
      compassRef.current = smoothed;

      const now = performance.now();
      if (now - lastEmit < 150) return; // ~6 updates/sec is plenty
      lastEmit = now;
      setState(p => {
        const h = combine();
        if (p.compassHeading != null && Math.abs(angleDiff(p.compassHeading, smoothed)) < 1.5 && p.heading === h) return p;
        return { ...p, compassHeading: Math.round(smoothed), heading: h == null ? null : Math.round(h) };
      });
    };

    // Chrome/Android fires an absolute (north-referenced) variant
    const orientationEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(orientationEvent, handler as EventListener, true);
  }, [combine]);

  useEffect(() => {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === 'function') {
      // iOS 13+: must be requested from a user tap
      setCompassNeedsPermission(true);
    } else if (DOE) {
      attachCompass();
    }
  }, [attachCompass]);

  /** Call from a tap handler (needed on iPhone) */
  const requestCompass = useCallback(async () => {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    try {
      if (DOE?.requestPermission) {
        const res = await DOE.requestPermission();
        if (res !== 'granted') return false;
      }
      setCompassNeedsPermission(false);
      attachCompass();
      return true;
    } catch {
      return false;
    }
  }, [attachCompass]);

  return {
    ...state,
    startTracking,
    stopTracking,
    isTracking,
    retry: startTracking,
    compassNeedsPermission,
    requestCompass,
  };
}
