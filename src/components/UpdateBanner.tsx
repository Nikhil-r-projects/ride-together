import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { useAppUpdate, useApkUpdate } from "@/lib/appUpdate";
import { nativeOpenExternal } from "@/lib/native";

/** Small floating banner when a new version of the app has been deployed. */
export function UpdateBanner() {
  const { updateReady, applyUpdate } = useAppUpdate();
  const apk = useApkUpdate();
  const [dismissed, setDismissed] = useState(false);

  let riding = false;
  try { riding = !!localStorage.getItem("ride-together:active-ride"); } catch { /* ignore */ }

  // Not recording a ride? Update straight away so every phone in the crew runs the same version.
  useEffect(() => {
    if (!updateReady) return;
    if (!riding) { void applyUpdate(); return; }
    // During a ride: update the next time the app comes back on screen (the recording
    // is saved on the phone and resumes), so no phone in the crew stays on an old version.
    const onVisible = () => { if (document.visibilityState === "visible") void applyUpdate(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [updateReady, riding, applyUpdate]);

  // Android app: a newer APK is out → one tap downloads it; it installs over this one
  if (apk.newerBuild && !dismissed) {
    return (
      <div className="fixed top-[max(8px,env(safe-area-inset-top))] inset-x-0 z-[80] flex justify-center px-3 pointer-events-none">
        <div className="pointer-events-auto glass-card border border-primary/40 shadow-2xl px-3 py-2 flex items-center gap-3 max-w-sm w-full animate-slide-up" role="status">
          <RefreshCw className="w-4 h-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">New version of mapz</p>
            <p className="text-[11px] text-muted-foreground">Download, then tap it to install. Your rides and login stay.</p>
          </div>
          <button onClick={() => nativeOpenExternal(apk.downloadUrl)} className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold shrink-0">
            Update
          </button>
          <button onClick={() => setDismissed(true)} aria-label="Later" className="text-muted-foreground shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  if (!updateReady || dismissed || !riding) return null;

  return (
    <div className="fixed top-[max(8px,env(safe-area-inset-top))] inset-x-0 z-[80] flex justify-center px-3 pointer-events-none">
      <div className="pointer-events-auto glass-card border border-primary/40 shadow-2xl px-3 py-2 flex items-center gap-3 max-w-sm w-full animate-slide-up" role="status">
        <RefreshCw className="w-4 h-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">New version available</p>
          <p className="text-[11px] text-muted-foreground">{riding ? "Your ride recording is kept." : "Takes a second."}</p>
        </div>
        <button onClick={applyUpdate} className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold shrink-0">
          Update
        </button>
        <button onClick={() => setDismissed(true)} aria-label="Later" className="text-muted-foreground shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
