import { useEffect, useRef, useState } from "react";

type WakeLockSentinelLike = { release: () => Promise<void>; addEventListener: (t: string, cb: () => void) => void };

/**
 * Keeps the screen on while riding. Browsers stop GPS when the phone locks,
 * so this is what keeps tracking alive in a web app. Re-acquired automatically
 * when the rider comes back to the tab (browsers release it on hide).
 */
export function useWakeLock(enabled: boolean) {
  const sentinel = useRef<WakeLockSentinelLike | null>(null);
  const [active, setActive] = useState(false);
  const supported = typeof navigator !== "undefined" && "wakeLock" in navigator;

  useEffect(() => {
    if (!supported || !enabled) return;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || sentinel.current) return;
      try {
        const wl = await (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<WakeLockSentinelLike> } })
          .wakeLock.request("screen");
        if (cancelled) { await wl.release(); return; }
        sentinel.current = wl;
        setActive(true);
        wl.addEventListener("release", () => {
          sentinel.current = null;
          setActive(false);
        });
      } catch {
        setActive(false); // e.g. low battery mode
      }
    };

    const onVisible = () => { if (document.visibilityState === "visible") void acquire(); };
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      sentinel.current?.release().catch(() => {});
      sentinel.current = null;
      setActive(false);
    };
  }, [enabled, supported]);

  return { active, supported };
}
