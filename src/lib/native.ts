/** Bridge to the Ride Together Android app (present only inside the app). */
interface RideNativeBridge {
  startTracking(rideName: string): void;
  stopTracking(): void;
  openExternal(url: string): void;
}

function bridge(): RideNativeBridge | null {
  return (window as unknown as { RideNative?: RideNativeBridge }).RideNative ?? null;
}

export const isNativeApp = () => !!bridge() || /RideTogetherApp/.test(navigator.userAgent);

/** Keep GPS running with the screen off (Android foreground service + notification). */
export function nativeStartTracking(rideName: string) {
  try { bridge()?.startTracking(rideName); } catch { /* not in the app */ }
}
export function nativeStopTracking() {
  try { bridge()?.stopTracking(); } catch { /* not in the app */ }
}
export function nativeOpenExternal(url: string): boolean {
  const b = bridge();
  if (!b) return false;
  try { b.openExternal(url); return true; } catch { return false; }
}

/** Where Google sends the rider back after signing in inside the Android app. */
export const NATIVE_AUTH_REDIRECT = "ridetogether://auth-callback";
