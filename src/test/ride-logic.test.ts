import { describe, it, expect } from "vitest";
import { routeProgress, spokenInstruction } from "@/lib/navigation";
import { computeStats, simplifyTrack, acceptPoint, type TrackPoint } from "@/lib/rideTrack";
import { computeSectors } from "@/lib/sectors";

// a ~4 km road: north, then north-east
const road: [number, number][] = [];
for (let i = 0; i <= 300; i++) road.push([12.9 + i * 0.0001, 77.5 + (i > 150 ? (i - 150) * 0.0001 : 0)]);

function ride(speeds: number[], start: number): TrackPoint[] {
  const out: TrackPoint[] = [];
  let t = start;
  road.forEach((p, i) => {
    const v = speeds[Math.min(2, Math.floor(i / 100))];
    if (i > 0) t += ((11.1 * (i > 150 ? 1.414 : 1)) / (v / 3.6)) * 1000;
    out.push([p[0], p[1], t, v, 900]);
  });
  return out;
}

describe("ride stats", () => {
  it("computes distance, speeds and duration", () => {
    const s = computeStats(ride([40, 50, 60], 0));
    expect(s.distanceKm).toBeGreaterThan(3.9);
    expect(s.distanceKm).toBeLessThan(4.1);
    expect(s.maxSpeed).toBe(60);
    expect(s.avgSpeed).toBeGreaterThan(45);
    expect(s.avgSpeed).toBeLessThan(52);
  });

  it("rejects GPS jumps and poor-accuracy fixes", () => {
    const a: TrackPoint = [12.9, 77.5, 0, 30, null];
    expect(acceptPoint(a, [13.5, 77.5, 1000, 0, null], 5)).toBe(false);
    expect(acceptPoint(a, [12.9005, 77.5, 5000, 30, null], 80)).toBe(false);
    expect(acceptPoint(a, [12.9005, 77.5, 5000, 30, null], 10)).toBe(true);
  });

  it("simplifies straight lines to few points", () => {
    expect(simplifyTrack(ride([40, 40, 40], 0)).length).toBeLessThan(10);
  });
});

describe("F1 sectors", () => {
  it("times sectors and marks the fastest purple", () => {
    const me = ride([40, 50, 60], 0);
    const friend = ride([45, 40, 70], 5000);
    const res = computeSectors(road, [
      { id: "me", name: "Me", track: me },
      { id: "f", name: "Friend", track: friend },
    ]);
    expect(res[0].sectors.every(s => s != null)).toBe(true);
    expect(res[1].colors[0]).toBe("purple"); // friend faster in S1
    expect(res[0].colors[1]).toBe("purple"); // me faster in S2
    expect(res.find(r => r.position === 1)).toBeDefined();
  });

  it("marks riders who stopped early as DNF", () => {
    const short = ride([30, 30, 30], 0).slice(0, 150);
    const res = computeSectors(road, [{ id: "a", name: "A", track: ride([40, 40, 40], 0) }, { id: "b", name: "B", track: short }]);
    expect(res[1].total).toBeNull();
    expect(res[1].position).toBeNull();
  });

  it("handles out-and-back rides without snapping to the outbound leg", () => {
    const back = [...road, ...road.slice().reverse()];
    const track: TrackPoint[] = back.map((p, i) => [p[0], p[1], i * 1000, 40, null]);
    const [r] = computeSectors(back, [{ id: "a", name: "A", track }]);
    expect(r.sectors.every(s => s != null)).toBe(true);
  });
});

describe("navigation progress", () => {
  const geometry: [number, number][] = [];
  for (let i = 0; i <= 10; i++) geometry.push([12.97 + i * 0.0009, 77.59]);
  for (let i = 1; i <= 10; i++) geometry.push([12.979, 77.59 + i * 0.00092]);
  const route = {
    distance: 2000, duration: 200, geometry,
    steps: [
      { instruction: "Head north", distance: 1000, duration: 100, maneuver: { type: "depart", location: [12.97, 77.59] as [number, number] } },
      { instruction: "Turn right onto MG Road", distance: 1000, duration: 100, maneuver: { type: "turn", modifier: "right", location: [12.979, 77.59] as [number, number] } },
      { instruction: "You have arrived", distance: 0, duration: 0, maneuver: { type: "arrive", location: [12.979, 77.5992] as [number, number] } },
    ],
  };

  it("snaps the rider to the route and finds the next turn", () => {
    const p = routeProgress(route, { lat: 12.9745, lng: 77.5901 })!;
    expect(p.step.instruction).toContain("MG Road");
    expect(Math.round(p.distanceToTurn / 10) * 10).toBe(500);
    expect(p.offRoute).toBeLessThan(20);
  });

  it("detects going off route", () => {
    expect(routeProgress(route, { lat: 12.9745, lng: 77.5911 })!.offRoute).toBeGreaterThan(100);
  });

  it("builds natural voice prompts", () => {
    const p = routeProgress(route, { lat: 12.9745, lng: 77.5901 })!;
    expect(spokenInstruction(p.step, p.distanceToTurn)).toBe("In 500 metres, turn right onto MG Road");
  });
});
