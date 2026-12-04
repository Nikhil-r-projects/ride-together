import { useCallback, useEffect, useRef, useState } from "react";
import { spokenInstruction, type RouteProgress } from "@/lib/navigation";

const STORAGE_KEY = "ride-together:voice";

/** Spoken turn-by-turn prompts using the browser's built-in speech (free, works offline on most phones). */
export function useVoiceGuidance(progress: RouteProgress | null, routeId: string | null) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) !== "off"; } catch { return true; }
  });
  const spoken = useRef(new Set<string>());

  const speak = useCallback((text: string, force = false) => {
    if (!supported || (!enabled && !force)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1;
      u.lang = navigator.language || "en-IN";
      window.speechSynthesis.speak(u);
    } catch { /* ignore */ }
  }, [enabled, supported]);

  const toggle = useCallback(() => {
    setEnabled(v => {
      const next = !v;
      try { localStorage.setItem(STORAGE_KEY, next ? "on" : "off"); } catch { /* ignore */ }
      if (!next && supported) window.speechSynthesis.cancel();
      return next;
    });
  }, [supported]);

  // new route → forget what we've said
  useEffect(() => { spoken.current.clear(); }, [routeId]);

  useEffect(() => {
    if (!progress || !enabled) return;
    const { stepIndex, step, distanceToTurn, nextStep } = progress;
    const say = (key: string, text: string) => {
      const k = `${routeId}:${stepIndex}:${key}`;
      if (spoken.current.has(k)) return;
      spoken.current.add(k);
      speak(text);
    };

    if (step.maneuver.type === "arrive") {
      if (distanceToTurn <= 40) say("now", "You have arrived at your destination");
      else if (distanceToTurn <= 300) say("near", spokenInstruction(step, distanceToTurn));
      return;
    }

    if (distanceToTurn <= 40) {
      // Google-style chaining when the next turn comes right after
      const then = nextStep && nextStep.distance < 150 && nextStep.maneuver.type !== "arrive"
        ? `, then ${spokenInstruction(nextStep, null).toLowerCase()}`
        : "";
      say("now", spokenInstruction(step, null) + then);
    } else if (distanceToTurn <= 250) {
      say("near", spokenInstruction(step, distanceToTurn));
    } else if (distanceToTurn <= 1200) {
      say("far", spokenInstruction(step, distanceToTurn));
    } else {
      say("far", `Continue for ${Math.round(distanceToTurn / 100) / 10} kilometres`);
    }
  }, [progress?.stepIndex, progress ? Math.round(progress.distanceToTurn / 10) : null, enabled, routeId]); // eslint-disable-line react-hooks/exhaustive-deps

  return { enabled, toggle, speak, supported };
}
