/**
 * Renders shareable ride images on a canvas (1080×1350, Instagram portrait).
 * No map tiles are drawn, so there are no CORS or licence problems and it works offline.
 */
import type { RideSummaryData, Award } from "./ridesApi";
import { formatDuration, formatLap } from "./rideTrack";
import { SECTOR_HEX } from "./sectors";

const W = 1080;
const H = 1350;
const DISPLAY = "Rajdhani, 'Exo 2', system-ui, sans-serif";
const BODY = "'Exo 2', system-ui, sans-serif";
const ACCENT = "#f59e0b";

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  return [c, ctx];
}

function background(ctx: CanvasRenderingContext2D, accent = ACCENT) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0b0b10");
  g.addColorStop(1, "#15151d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // carbon-fibre weave
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  for (let x = -H; x < W; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + H, H);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // accent glow
  const r = ctx.createRadialGradient(W * 0.85, 120, 10, W * 0.85, 120, 700);
  r.addColorStop(0, hexA(accent, 0.25));
  r.addColorStop(1, hexA(accent, 0));
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
  // racing stripe
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 10);
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function brand(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = ACCENT;
  ctx.font = `700 30px ${DISPLAY}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText("RIDE TOGETHER", 60, 76);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `400 24px ${BODY}`;
  ctx.textAlign = "right";
  ctx.fillText("ride with your crew", W - 60, H - 48);
  ctx.textAlign = "left";
}

function speedColor(v: number, max: number) {
  const t = Math.max(0, Math.min(1, v / Math.max(max, 1)));
  // cool blue → amber → hot red
  const stops: [number, [number, number, number]][] = [[0, [56, 189, 248]], [0.55, [245, 158, 11]], [1, [239, 68, 68]]];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
      const f = (t - t0) / (t1 - t0);
      return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * f)).join(",")})`;
    }
  }
  return "rgb(239,68,68)";
}

function truncate(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

function drawTrack(ctx: CanvasRenderingContext2D, s: RideSummaryData, box: { x: number; y: number; w: number; h: number }) {
  const all = [...s.track.map(p => [p[0], p[1]] as [number, number]), ...Object.values(s.others).flat()];
  if (all.length < 2) {
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.font = `500 32px ${BODY}`;
    ctx.fillText("Not enough GPS points for a map", box.x + 40, box.y + box.h / 2);
    return;
  }
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [la, ln] of all) {
    minLat = Math.min(minLat, la); maxLat = Math.max(maxLat, la);
    minLng = Math.min(minLng, ln); maxLng = Math.max(maxLng, ln);
  }
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxLng - minLng) * kx, 1e-6), spanY = Math.max(maxLat - minLat, 1e-6);
  const scale = Math.min(box.w / spanX, box.h / spanY);
  const ox = box.x + (box.w - spanX * scale) / 2, oy = box.y + (box.h - spanY * scale) / 2;
  const P = (la: number, ln: number): [number, number] => [ox + (ln - minLng) * kx * scale, oy + (maxLat - la) * scale];

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // friends' lines, faint
  for (const line of Object.values(s.others)) {
    if (line.length < 2) continue;
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    line.forEach(([la, ln], i) => { const [x, y] = P(la, ln); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke();
  }

  // my line: glow pass + speed-coloured pass
  const t = s.track;
  if (t.length >= 2) {
    ctx.shadowColor = hexA(ACCENT, 0.7);
    ctx.shadowBlur = 28;
    ctx.strokeStyle = hexA(ACCENT, 0.35);
    ctx.lineWidth = 16;
    ctx.beginPath();
    t.forEach((p, i) => { const [x, y] = P(p[0], p[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke();
    ctx.shadowBlur = 0;

    const max = Math.max(s.stats.maxSpeed, 1);
    ctx.lineWidth = 9;
    for (let i = 1; i < t.length; i++) {
      const [x0, y0] = P(t[i - 1][0], t[i - 1][1]), [x1, y1] = P(t[i][0], t[i][1]);
      ctx.strokeStyle = speedColor((t[i - 1][3] + t[i][3]) / 2, max);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // start / finish
    const [sx, sy] = P(t[0][0], t[0][1]);
    const [fx, fy] = P(t[t.length - 1][0], t[t.length - 1][1]);
    ctx.fillStyle = "#22c55e";
    ctx.beginPath(); ctx.arc(sx, sy, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.stroke();
    // chequered finish
    const sq = 8;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 ? "#111" : "#fff";
      ctx.fillRect(fx - 2 * sq + c * sq, fy - 2 * sq + r * sq, sq, sq);
    }
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3;
    ctx.strokeRect(fx - 2 * sq, fy - 2 * sq, 4 * sq, 4 * sq);
  }
}

function stat(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, value: string, unit = "") {
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = `600 24px ${BODY}`;
  ctx.fillText(label.toUpperCase(), x, y);
  ctx.fillStyle = "#fff";
  ctx.font = `700 64px ${DISPLAY}`;
  ctx.fillText(value, x, y + 66);
  if (unit) {
    const w = ctx.measureText(value).width;
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `600 28px ${DISPLAY}`;
    ctx.fillText(unit, x + w + 8, y + 66);
  }
}

async function ready() {
  try { await (document as Document & { fonts?: FontFaceSet }).fonts?.ready; } catch { /* ignore */ }
}

function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error("Could not create image"))), "image/png"));
}

export async function renderRideImage(s: RideSummaryData): Promise<Blob> {
  await ready();
  const [c, ctx] = canvas();
  background(ctx);
  brand(ctx);

  ctx.fillStyle = "#fff";
  ctx.font = `700 72px ${DISPLAY}`;
  ctx.fillText(truncate(ctx, s.name, W - 120), 60, 160);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = `400 28px ${BODY}`;
  const d = new Date(s.startedAt);
  ctx.fillText(
    `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`,
    60, 205
  );

  drawTrack(ctx, s, { x: 70, y: 250, w: W - 140, h: 560 });

  // sector strip
  const me = s.results.find(r => r.id === s.myId);
  if (me && me.sectors.some(x => x != null)) {
    const y = 850, gap = 12, w = (W - 120 - gap * (me.sectors.length - 1)) / me.sectors.length;
    me.sectors.forEach((sec, i) => {
      const x = 60 + i * (w + gap);
      ctx.fillStyle = SECTOR_HEX[me.colors[i]];
      ctx.fillRect(x, y, w, 10);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = `600 22px ${BODY}`;
      ctx.fillText(`S${i + 1}`, x, y + 44);
      ctx.fillStyle = "#fff";
      ctx.font = `700 36px ${DISPLAY}`;
      ctx.fillText(sec != null ? formatLap(sec) : "—", x + 46, y + 46);
    });
  }

  const st = s.stats;
  const col = [60, 400, 740];
  stat(ctx, col[0], 950, "Distance", st.distanceKm.toFixed(1), "km");
  stat(ctx, col[1], 950, "Moving time", formatDuration(st.movingTimeS));
  stat(ctx, col[2], 950, "Avg speed", String(Math.round(st.avgSpeed)), "km/h");
  stat(ctx, col[0], 1100, "Top speed", String(Math.round(st.maxSpeed)), "km/h");
  stat(ctx, col[1], 1100, "Climb", String(st.elevationGain), "m");
  if (s.results.length > 1) {
    stat(ctx, col[2], 1100, "Finish", me?.position ? `P${me.position}` : "DNF", `of ${s.results.length}`);
  } else {
    stat(ctx, col[2], 1100, "Stops", String(st.stops));
  }
  return toBlob(c);
}

const AWARD_COLORS: Record<string, string> = {
  rabbit: "#38bdf8", pole: "#f59e0b", purple: "#a855f7", tortoise: "#22c55e", smooth: "#facc15",
  goat: "#84cc16", wait: "#fb923c", chai: "#d97706", distance: "#60a5fa",
};

export function awardColor(id: string) {
  return AWARD_COLORS[id] || ACCENT;
}

export async function renderAwardImage(a: Award, rideName: string): Promise<Blob> {
  await ready();
  const [c, ctx] = canvas();
  const accent = awardColor(a.id);
  background(ctx, accent);
  brand(ctx);
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  ctx.font = `280px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  ctx.fillText(a.emoji, W / 2, 560);
  ctx.fillStyle = accent;
  ctx.font = `700 54px ${DISPLAY}`;
  ctx.fillText(a.title.toUpperCase(), W / 2, 700);
  ctx.fillStyle = "#fff";
  ctx.font = `700 110px ${DISPLAY}`;
  ctx.fillText(truncate(ctx, a.riderName, W - 120), W / 2, 830);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = `700 64px ${DISPLAY}`;
  ctx.fillText(a.value, W / 2, 930);
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = `400 34px ${BODY}`;
  wrap(ctx, a.blurb, W / 2, 1020, W - 200, 46);
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = `500 26px ${BODY}`;
  ctx.fillText(truncate(ctx, rideName, W - 200), W / 2, 1200);
  ctx.textAlign = "left";
  return toBlob(c);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(" ");
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = w;
      y += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
}

/** Opens the phone's share sheet with the image (WhatsApp, Instagram…), or downloads it. */
export async function shareImage(blob: Blob, filename: string, text: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], filename, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "Ride Together", text });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // fall through to download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
}
