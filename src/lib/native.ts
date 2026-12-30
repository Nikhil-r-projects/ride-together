/** Bridge to the Ride Together Android app (present only inside the app). */
interface RideNativeBridge {
  startTracking(rideName: string): void;
  stopTracking(): void;
  openExternal(url: string): void;
  notify?(title: string, body: string, urgent: boolean): void;
  appBuild?(): number;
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

/** Real Android notification (chat, SOS) — only inside the app. Returns false on the web. */
export function nativeNotify(title: string, body: string, urgent: boolean): boolean {
  const b = bridge();
  if (!b?.notify) return false;
  try { b.notify(title, body, urgent); return true; } catch { return false; }
}

/** Build number of the installed APK (0 on the web). */
export function nativeAppBuild(): number {
  try { return bridge()?.appBuild?.() ?? 0; } catch { return 0; }
}

/** The app's own packaged screens are served from this address inside the APK. */
export const isPackagedApp = () => typeof location !== "undefined" && location.hostname === "appassets.androidplatform.net";

/** Where new APKs are published (public GitHub release). */
export const APK_RELEASE_API = "https://api.github.com/repos/Nikhil-r-projects/ride-together/releases/tags/android-latest";
export const APK_DOWNLOAD_URL = "https://github.com/Nikhil-r-projects/ride-together/releases/download/android-latest/mapz.apk";
