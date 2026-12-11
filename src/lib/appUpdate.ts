import { useCallback, useEffect, useState } from "react";

const CHECK_EVERY_MS = 5 * 60 * 1000;

/**
 * Detects a newer deploy: every build writes its id to /version.json and bakes the
 * same id into the code. When they differ, a new version is live and the app offers
 * a one-tap update — riders never need to reinstall or get a new link.
 */
export function useAppUpdate() {
  const [updateReady, setUpdateReady] = useState(false);

  const check = useCallback(async () => {
    if (import.meta.env.DEV || !navigator.onLine) return;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const { version } = (await res.json()) as { version?: string };
      if (version && version !== __APP_VERSION__) setUpdateReady(true);
    } catch { /* offline or blocked — try later */ }
  }, []);

  useEffect(() => {
    void check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
    };
  }, [check]);

  const applyUpdate = useCallback(async () => {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch { /* no service worker */ }
    // a ride being recorded is saved on the phone and resumes after the reload
    window.location.reload();
  }, []);

  return { updateReady, applyUpdate, version: __APP_VERSION__ };
}
