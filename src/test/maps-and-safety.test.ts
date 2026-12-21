import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { computePackGaps, levelFor, usePackGap, BEHIND_M } from "@/hooks/usePackGap";
import { useCrashDetection } from "@/hooks/useCrashDetection";
import { routeChipsFor, fmtRouteTime } from "@/lib/routeChips";
import { distanceKm, formatKm, searchText, placeTypeFor, CATEGORIES } from "@/lib/placeSearch";
import { getCurrentRide, setCurrentRide, clearCurrentRide } from "@/lib/currentRide";

// jsdom has no DeviceMotionEvent; phones do
if (!("DeviceMotionEvent" in window)) Object.defineProperty(window, "DeviceMotionEvent", { value: class extends Event {}, configurable: true });

// ~111 m per 0.001° of latitude
const rider = (id: string, lat: number, ageMs = 0, now = 1_000_000_000_000) => ({
  id, name: id.toUpperCase(), location: { lat, lng: 77.5, timestamp: now - ageMs },
});
const NOW = 1_000_000_000_000;

describe("pack gap", () => {
  const dest = { lat: 13.0, lng: 77.5 };

  it("measures how far each rider is behind the front, towards the destination", () => {
    const gaps = computePackGaps([rider("a", 12.99), rider("b", 12.98), rider("c", 12.97)], "b", "a", dest, NOW)!;
    expect(gaps.map(g => g.r.id)).toEqual(["a", "b", "c"]);
    expect(gaps[0].gap).toBe(0);
    expect(gaps[1].gap).toBeGreaterThan(1050);
    expect(gaps[1].gap).toBeLessThan(1180);
    expect(gaps[2].gap).toBeGreaterThan(2150);
  });

  it("uses distance from the leader when there is no destination", () => {
    const gaps = computePackGaps([rider("lead", 12.9), rider("me", 12.88)], "me", "lead", null, NOW)!;
    expect(gaps[0].r.id).toBe("lead");
    expect(gaps[1].gap).toBeGreaterThan(2100);
  });

  it("ignores riders with no signal for 2+ minutes (not 'behind', just offline)", () => {
    const gaps = computePackGaps([rider("a", 12.99), rider("me", 12.99), rider("lost", 12.5, 5 * 60_000)], "me", "a", dest, NOW)!;
    expect(gaps.map(g => g.r.id)).not.toContain("lost");
  });

  it("needs at least two riders", () => {
    expect(computePackGaps([rider("me", 12.9)], "me", "me", dest, NOW)).toBeNull();
  });

  it("colour levels: green < 500 m, amber, red from 1.5 km", () => {
    expect(levelFor(200)).toBe("ok");
    expect(levelFor(800)).toBe("warn");
    expect(levelFor(BEHIND_M)).toBe("far");
  });

  it("alerts once when someone drops back, and once when they catch up", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const onDropped = vi.fn();
    const onCaughtUp = vi.fn();
    const props = (laggard: number) => ({
      riders: [rider("a", 12.99), rider("me", 12.99), rider("v", laggard)],
      meId: "me", leaderId: "a", destination: dest, enabled: true, onDropped, onCaughtUp,
    });
    const { rerender } = renderHook(p => usePackGap(p), { initialProps: props(12.985) });
    expect(onDropped).not.toHaveBeenCalled();
    rerender(props(12.97));                       // ~2.2 km back
    rerender(props(12.969));                      // still far: no second alert
    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(onDropped.mock.calls[0][0]).toMatchObject({ id: "v", isMe: false });
    rerender(props(12.988));                      // ~0.2 km: caught up
    expect(onCaughtUp).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("crash detection", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const jolt = (g: number) => {
    const e = new Event("devicemotion") as DeviceMotionEvent;
    Object.defineProperty(e, "accelerationIncludingGravity", { value: { x: g, y: 0, z: 0 } });
    window.dispatchEvent(e);
  };

  it("fires after a hard jolt at speed followed by stopping", () => {
    const onCrash = vi.fn();
    const { rerender } = renderHook(({ v }) => useCrashDetection(true, v, onCrash), { initialProps: { v: 45 } });
    act(() => jolt(60));
    rerender({ v: 0 });
    act(() => { vi.advanceTimersByTime(6000); });
    expect(onCrash).toHaveBeenCalledTimes(1);
  });

  it("ignores a pothole: jolt but the rider keeps going", () => {
    const onCrash = vi.fn();
    const { rerender } = renderHook(({ v }) => useCrashDetection(true, v, onCrash), { initialProps: { v: 45 } });
    act(() => jolt(60));
    rerender({ v: 42 });
    act(() => { vi.advanceTimersByTime(30000); });
    expect(onCrash).not.toHaveBeenCalled();
  });

  it("ignores a dropped phone while standing still", () => {
    const onCrash = vi.fn();
    renderHook(() => useCrashDetection(true, 0, onCrash));
    act(() => jolt(80));
    act(() => { vi.advanceTimersByTime(30000); });
    expect(onCrash).not.toHaveBeenCalled();
  });

  it("does nothing when switched off", () => {
    const onCrash = vi.fn();
    const { rerender } = renderHook(({ v }) => useCrashDetection(false, v, onCrash), { initialProps: { v: 45 } });
    act(() => jolt(60));
    rerender({ v: 0 });
    act(() => { vi.advanceTimersByTime(10000); });
    expect(onCrash).not.toHaveBeenCalled();
  });
});

describe("route options", () => {
  const line = (lng: number): [number, number][] => Array.from({ length: 50 }, (_, i) => [12.9 + i * 0.001, lng + (i > 5 && i < 45 ? 0.02 : 0)]);

  it("no labels for a single route", () => {
    expect(routeChipsFor([{ geometry: line(77.5), duration: 600, distance: 5000 }], 0)).toBeUndefined();
  });

  it("labels each route with time + distance and marks the chosen one", () => {
    const chips = routeChipsFor([
      { geometry: line(77.5), duration: 3720, distance: 61000 },
      { geometry: line(77.6), duration: 1500, distance: 8200 },
    ], 1)!;
    expect(chips).toHaveLength(2);
    expect(chips[0]).toMatchObject({ label: "1 h 2 min", sub: "61 km", selected: false });
    expect(chips[1]).toMatchObject({ label: "25 min", sub: "8.2 km", selected: true });
  });

  it("formats whole hours without '0 min'", () => {
    expect(fmtRouteTime(7200)).toBe("2 h");
  });
});

describe("place search", () => {
  const photon = (features: { name: string; lat: number; lng: number; value?: string }[]) => ({
    features: features.map(f => ({ geometry: { coordinates: [f.lng, f.lat] }, properties: { name: f.name, osm_value: f.value, city: "Bengaluru" } })),
  });
  const ok = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as unknown as Response);
  afterEach(() => vi.restoreAllMocks());

  it("puts the nearby match first and labels its type", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => String(url).includes("photon")
      ? ok(photon([{ name: "KR Market", lat: 28.6, lng: 77.2, value: "marketplace" }, { name: "K.R Market", lat: 12.963, lng: 77.577, value: "marketplace" }]))
      : ok([]));
    const r = await searchText("K r market", { lat: 12.97, lng: 77.59 });
    expect(r[0].lat).toBeCloseTo(12.963, 2);
    expect(r[0].kind).toBe("Market");
  });

  it("expands rider nicknames ('dd hills')", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(() => ok(photon([{ name: "Devarayanadurga", lat: 13.37, lng: 77.2 }])));
    await searchText("dd hills", null);
    expect(String(f.mock.calls[0][0])).toContain("Devarayanadurga");
  });

  it("answers a repeated search from cache without going online", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(() => ok(photon([{ name: "Lalbagh", lat: 12.95, lng: 77.58 }])));
    await searchText("lalbagh", { lat: 12.97, lng: 77.59 });
    const calls = f.mock.calls.length;
    await searchText("lalbagh", { lat: 12.971, lng: 77.591 }); // moved a few metres
    expect(f.mock.calls.length).toBe(calls);
  });

  it("reports offline instead of an empty list", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(searchText("cubbon park", { lat: 1, lng: 1 })).rejects.toThrow("offline");
  });

  it("knows 'airport', 'petrol near me' and 'bus stand' mean the nearest one, not a place named that", () => {
    expect(placeTypeFor("Airport")).not.toBeNull();
    expect(placeTypeFor("petrol near me")).not.toBeNull();
    expect(placeTypeFor("nearest bus stand")).not.toBeNull();
    expect(placeTypeFor("dd hills")).toBeNull();
    expect(placeTypeFor("Kempegowda airport road")).toBeNull();
  });

  it("'Airport' gives the real nearest airport first and drops far villages called Airport", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("overpass")) return ok({ elements: [
        { lat: 11.14, lon: 75.95, tags: { aeroway: "aerodrome", iata: "CCJ", name: "Calicut International Airport" } },
        { lat: 13.199, lon: 77.706, tags: { aeroway: "aerodrome", iata: "BLR", name: "Kempegowda International Airport" } },
        { lat: 12.95, lon: 77.668, tags: { aeroway: "aerodrome", iata: "HAL", name: "HAL Airport" } },
      ] });
      if (u.includes("photon")) return ok(photon([{ name: "Airport", lat: 21.09, lng: 79.05, value: "station" }, { name: "Airport", lat: 28.27, lng: 83.6, value: "village" }]));
      return ok([]);
    });
    const r = await searchText("Airport", { lat: 12.97, lng: 77.59 });
    expect(r[0].name).toBe("HAL Airport");
    expect(r[1].name).toBe("Kempegowda International Airport");
    expect(r[0].kind).toBe("Airport");
    expect(r.some(x => x.name === "Airport")).toBe(false);
  });

  it("looks near you first: asks for a nearby box as well as a wide search", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(() => ok(photon([])));
    await searchText("cubbon park gate", { lat: 12.97, lng: 77.59 });
    const urls = f.mock.calls.map(c => String(c[0]));
    expect(urls.some(u => u.includes("photon") && u.includes("bbox="))).toBe(true);
    expect(urls.some(u => u.includes("nominatim") && u.includes("bounded=1"))).toBe(true);
  });

  it("formats distances like Google", () => {
    expect(formatKm(0.34)).toBe("340 m");
    expect(formatKm(7.46)).toBe("7.5 km");
    expect(formatKm(61.4)).toBe("61 km");
    expect(distanceKm({ lat: 12.97, lng: 77.59 }, { lat: 13.37, lng: 77.68 })).toBeGreaterThan(44);
  });

  it("every category has search tags", () => {
    for (const c of CATEGORIES) { expect(c.osm.length).toBeGreaterThan(0); expect(c.photon.length).toBeGreaterThan(0); }
  });
});

describe("current ride (stay locked in a ride)", () => {
  beforeEach(() => clearCurrentRide());

  it("remembers the ride and keeps the first join time", () => {
    setCurrentRide({ groupId: "g1", code: "ABC123" });
    const first = getCurrentRide()!;
    setCurrentRide({ groupId: "g1", name: "Sunday ride" });
    expect(getCurrentRide()).toMatchObject({ groupId: "g1", code: "ABC123", name: "Sunday ride", joinedAt: first.joinedAt });
  });

  it("forgets rides older than 2 days", () => {
    setCurrentRide({ groupId: "old", joinedAt: Date.now() - 3 * 24 * 3600 * 1000 });
    expect(getCurrentRide()).toBeNull();
  });
});
