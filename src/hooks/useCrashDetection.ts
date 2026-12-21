import { useEffect, useRef } from "react";

/**
 * Possible crash = a hard jolt (≥ ~4 g) while you were riding (> 20 km/h in the last 8 s),
 * followed by being stopped (< 5 km/h) 5–25 s later. Potholes give a jolt but you keep
 * moving, so they don't count. The screen then asks "Are you OK?" before any SOS goes out.
 */
const JOLT = 40;        // m/s² (≈ 4 g, gravity included)
const FAST_KMH = 20;
const STOPPED_KMH = 5;

export function useCrashDetection(enabled: boolean, speedKmh: number | null, onCrash: () => void) {
  const speed = useRef(0);
  const lastFast = useRef(0);
  const joltAt = useRef(0);
  const fire = useRef(onCrash);
  fire.current = onCrash;

  useEffect(() => {
    speed.current = speedKmh ?? 0;
    if ((speedKmh ?? 0) > FAST_KMH) lastFast.current = Date.now();
  }, [speedKmh]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !("DeviceMotionEvent" in window)) return;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null || a.z == null) return;
      const g = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
      if (g >= JOLT && Date.now() - lastFast.current < 8000 && !joltAt.current) joltAt.current = Date.now();
    };
    window.addEventListener("devicemotion", onMotion);
    const t = setInterval(() => {
      if (!joltAt.current) return;
      const since = Date.now() - joltAt.current;
      if (since > 25_000) { joltAt.current = 0; return; }          // kept riding → it was a bump
      if (since >= 5000 && speed.current < STOPPED_KMH) {
        joltAt.current = 0;
        fire.current();
      } else if (speed.current > FAST_KMH && since > 3000) {
        joltAt.current = 0;                                          // riding normally again
      }
    }, 1000);
    return () => { window.removeEventListener("devicemotion", onMotion); clearInterval(t); };
  }, [enabled]);
}
