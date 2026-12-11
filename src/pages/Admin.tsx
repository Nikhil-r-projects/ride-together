import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ArrowLeft, Crown, Flag, MapPin, MessageSquare, RefreshCw, ShieldAlert, Users, Radio, LogOut, Phone, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount, signInWithGoogle, signOut } from "@/lib/authProviders";
import { Button } from "@/components/ui/button";

// ---------------------------------------------------------------- data shapes
interface GroupRow {
  id: string; name: string; code: string; status: string; created_at: string;
  destination_address: string | null; destination_lat: number | null; destination_lng: number | null;
  leader: string | null; members: number; live_now: number; sos_24h: number; last_activity: string | null;
}
interface Member {
  membership_id: string; rider_id: string; role: string; joined_at: string; name: string | null;
  bike: string | null; blood_group: string | null; emergency_name: string | null; emergency_phone: string | null;
  battery: number | null; is_leader: boolean;
  last: { lat: number; lng: number; speed: number | null; heading: number | null; accuracy: number | null; recorded_at: string } | null;
  trail: [number, number][];
}
interface Detail {
  group: { id: string; name: string; code: string; status: string; created_at: string; speed_limit: number | null;
    destination_address: string | null; destination_lat: number | null; destination_lng: number | null } | null;
  members: Member[];
  waypoints: { id: string; name: string; lat: number; lng: number; type: string }[];
  messages: { id: string; type: string; content: string; lat: number | null; lng: number | null; created_at: string; rider: string | null }[];
}

// admin functions aren't in the generated types; call them untyped
const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase.rpc as unknown as (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(fn, args);

const COLORS = ["#f97316", "#3b82f6", "#22c55e", "#a855f7", "#ec4899", "#14b8a6", "#eab308", "#ef4444", "#6366f1", "#84cc16"];
const ago = (iso: string | null | undefined) => {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.round(s)} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
const isLive = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 120_000;

// ---------------------------------------------------------------- page
export default function Admin() {
  const { account } = useAccount();
  const [checked, setChecked] = useState<"loading" | "yes" | "no">("loading");
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [filter, setFilter] = useState<"all" | "live" | "active" | "completed">("all");
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(location.search).get("ride"));
  const [error, setError] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => { supabase.auth.getSession().then(() => setSessionReady(true)); }, []);

  useEffect(() => {
    if (!sessionReady) return;
    if (!account) { setChecked("no"); return; }
    rpc("admin_whoami").then(({ data, error }) => setChecked(!error && data === true ? "yes" : "no"));
  }, [account, sessionReady]);

  const loadGroups = useCallback(async () => {
    const { data, error } = await rpc("admin_list_groups");
    if (error) { setError(error.message); return; }
    setError(null);
    setGroups((data as GroupRow[]) || []);
  }, []);

  useEffect(() => {
    if (checked !== "yes") return;
    loadGroups();
    const t = setInterval(loadGroups, 15000);
    return () => clearInterval(t);
  }, [checked, loadGroups]);

  // keep ?ride= in the address so a refresh/back keeps you on the same ride
  const open = (id: string | null) => {
    setOpenId(id);
    const u = new URL(location.href);
    if (id) u.searchParams.set("ride", id); else u.searchParams.delete("ride");
    history.replaceState(null, "", u.toString());
  };

  if (!sessionReady || checked === "loading") {
    return <Shell><p className="text-muted-foreground text-sm">Checking access…</p></Shell>;
  }
  if (!account) {
    return (
      <Shell>
        <div className="glass-card p-6 max-w-sm w-full space-y-4 text-center">
          <ShieldAlert className="w-10 h-10 mx-auto text-primary" />
          <h1 className="text-xl font-bold">Admin</h1>
          <p className="text-sm text-muted-foreground">Sign in with the Google account that owns Ride Together.</p>
          <Button className="w-full" onClick={() => signInWithGoogle("/admin")}>Sign in with Google</Button>
          <Link to="/" className="block text-sm text-muted-foreground underline">Back to the app</Link>
        </div>
      </Shell>
    );
  }
  if (checked === "no") {
    return (
      <Shell>
        <div className="glass-card p-6 max-w-sm w-full space-y-3 text-center">
          <ShieldAlert className="w-10 h-10 mx-auto text-destructive" />
          <h1 className="text-xl font-bold">No access</h1>
          <p className="text-sm text-muted-foreground">{account.email} isn't an admin.</p>
          <Button variant="outline" className="w-full" onClick={() => signOut()}>Use another account</Button>
          <Link to="/" className="block text-sm text-muted-foreground underline">Back to the app</Link>
        </div>
      </Shell>
    );
  }

  if (openId) return <RideView id={openId} onBack={() => { open(null); loadGroups(); }} />;

  const shown = groups.filter(g =>
    filter === "all" ? true : filter === "live" ? g.live_now > 0 : g.status === filter || (filter === "active" && g.status === "waiting"));
  const totals = {
    rides: groups.length,
    live: groups.filter(g => g.live_now > 0).length,
    riders: groups.reduce((n, g) => n + g.live_now, 0),
    sos: groups.reduce((n, g) => n + g.sos_24h, 0),
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 bg-background/90 backdrop-blur border-b border-border px-4 py-3 flex items-center gap-3">
        <Link to="/" aria-label="Back to the app"><img src="/logo.svg" alt="" className="w-8 h-8" /></Link>
        <div className="flex-1 min-w-0">
          <h1 className="font-bold leading-tight">Admin</h1>
          <p className="text-xs text-muted-foreground truncate">{account.email}</p>
        </div>
        <Button size="icon" variant="ghost" onClick={loadGroups} aria-label="Refresh"><RefreshCw className="w-4 h-4" /></Button>
        <Button size="icon" variant="ghost" onClick={() => signOut()} aria-label="Sign out"><LogOut className="w-4 h-4" /></Button>
      </header>

      <main className="max-w-3xl mx-auto p-4 space-y-4">
        <div className="grid grid-cols-4 gap-2">
          <Stat label="Rides" value={totals.rides} />
          <Stat label="Live rides" value={totals.live} accent />
          <Stat label="Riders live" value={totals.riders} />
          <Stat label="SOS 24 h" value={totals.sos} danger={totals.sos > 0} />
        </div>

        <div className="flex gap-2 overflow-x-auto">
          {(["all", "live", "active", "completed"] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-full text-sm border capitalize whitespace-nowrap ${filter === f ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>
              {f === "live" ? "Live now" : f}
            </button>
          ))}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {shown.length === 0 && <p className="text-sm text-muted-foreground py-8 text-center">No rides here.</p>}

        <ul className="space-y-2">
          {shown.map(g => (
            <li key={g.id}>
              <button onClick={() => open(g.id)} className="w-full text-left glass-card p-4 active:scale-[0.99] transition-transform">
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold truncate">{g.name}</span>
                      {g.live_now > 0
                        ? <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-500/15 text-green-500 flex items-center gap-1"><Radio className="w-3 h-3" />LIVE</span>
                        : <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground uppercase">{g.status}</span>}
                      {g.sos_24h > 0 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-destructive/15 text-destructive">SOS</span>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 font-mono">{g.code}</p>
                    {g.destination_address && <p className="text-sm mt-1 truncate flex items-center gap-1"><Flag className="w-3.5 h-3.5 shrink-0" />{g.destination_address}</p>}
                  </div>
                  <div className="text-right text-xs text-muted-foreground shrink-0 space-y-0.5">
                    <p className="flex items-center gap-1 justify-end"><Users className="w-3.5 h-3.5" />{g.live_now}/{g.members}</p>
                    <p className="flex items-center gap-1 justify-end"><Crown className="w-3.5 h-3.5" />{g.leader || "—"}</p>
                    <p>{ago(g.last_activity)}</p>
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">{children}</div>;
}
function Stat({ label, value, accent, danger }: { label: string; value: number; accent?: boolean; danger?: boolean }) {
  return (
    <div className="glass-card p-3 text-center">
      <p className={`text-xl font-bold ${danger ? "text-destructive" : accent ? "text-primary" : ""}`}>{value}</p>
      <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
    </div>
  );
}

// ---------------------------------------------------------------- one ride on the map
function RideView({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"riders" | "plan" | "chat">("riders");
  const [mapReady, setMapReady] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const fitted = useRef(false);

  const load = useCallback(async () => {
    const { data, error } = await rpc("admin_group_detail", { gid: id });
    if (error) { setErr(error.message); return; }
    setErr(null);
    setD(data as Detail);
  }, [id]);

  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  const colorOf = useMemo(() => {
    const m = new Map<string, string>();
    d?.members.forEach((x, i) => m.set(x.membership_id, COLORS[i % COLORS.length]));
    return m;
  }, [d?.members]);

  // map setup
  useEffect(() => {
    if (!mapEl.current) return;
    const m = new maplibregl.Map({
      container: mapEl.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [77.59, 12.97], zoom: 10, attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => {
      m.addSource("trails", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addSource("plan", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "plan", type: "line", source: "plan", paint: { "line-color": "#2563eb", "line-width": 3, "line-dasharray": [2, 1.5], "line-opacity": 0.8 } });
      m.addLayer({ id: "trails", type: "line", source: "trails", layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 4, "line-opacity": 0.85 } });
      setMapReady(true);
    });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(mapEl.current);
    map.current = m;
    return () => { ro.disconnect(); markers.current.forEach(k => k.remove()); m.remove(); map.current = null; };
  }, []);

  // draw riders, trails, plan
  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady || !d) return;
    markers.current.forEach(k => k.remove());
    markers.current = [];
    const bounds = new maplibregl.LngLatBounds();

    (m.getSource("trails") as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: d.members.filter(x => x.trail.length > 1).map(x => ({
        type: "Feature", properties: { color: colorOf.get(x.membership_id) },
        geometry: { type: "LineString", coordinates: x.trail.map(([la, ln]) => [ln, la]) },
      })),
    });

    // the plan: stops in order, then the destination
    const g = d.group;
    const planPts: [number, number][] = d.waypoints.map(w => [w.lng, w.lat]);
    if (g?.destination_lat != null && g.destination_lng != null) planPts.push([g.destination_lng, g.destination_lat]);
    const leader = d.members.find(x => x.is_leader && x.last);
    const planLine = leader?.last ? [[leader.last.lng, leader.last.lat] as [number, number], ...planPts] : planPts;
    (m.getSource("plan") as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: planLine.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: planLine } }] : [],
    });

    const addMarker = (el: HTMLElement, lng: number, lat: number, popup?: string) => {
      const mk = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]);
      if (popup) { const p = new maplibregl.Popup({ offset: 18 }); p.setText(popup); mk.setPopup(p); }
      mk.addTo(m);
      markers.current.push(mk);
      bounds.extend([lng, lat]);
    };

    d.waypoints.forEach((w, i) => {
      if (w.name === "Via (chosen road)") return;
      const el = document.createElement("div");
      el.className = "rt-admin-stop";
      el.textContent = String.fromCharCode(65 + i);
      addMarker(el, w.lng, w.lat, w.name);
    });
    if (g?.destination_lat != null && g.destination_lng != null) {
      const el = document.createElement("div");
      el.className = "rt-admin-dest";
      el.textContent = "🏁";
      addMarker(el, g.destination_lng, g.destination_lat, g.destination_address || "Destination");
    }
    d.members.forEach(x => {
      if (!x.last) return;
      const el = document.createElement("div");
      el.className = `rt-admin-rider${isLive(x.last.recorded_at) ? "" : " rt-admin-stale"}`;
      el.style.background = colorOf.get(x.membership_id) || "#f97316";
      el.textContent = (x.name || "?").trim().charAt(0).toUpperCase() + (x.is_leader ? "👑" : "");
      const spd = x.last.speed != null ? ` · ${Math.round(x.last.speed * 3.6)} km/h` : "";
      addMarker(el, x.last.lng, x.last.lat, `${x.name || "Rider"}${x.is_leader ? " (leader)" : ""} — ${ago(x.last.recorded_at)}${spd}`);
    });

    if (!fitted.current && !bounds.isEmpty()) {
      fitted.current = true;
      m.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 });
    }
  }, [d, mapReady, colorOf]);

  const flyTo = (lat: number, lng: number) => map.current?.flyTo({ center: [lng, lat], zoom: 15 });
  const fitAll = () => { fitted.current = false; setD(x => (x ? { ...x } : x)); };

  const endRide = async () => {
    if (!confirm("End this ride for everyone? Riders will be told the ride is over.")) return;
    const { error } = await rpc("admin_end_group", { gid: id });
    if (error) alert(error.message); else load();
  };
  const removeRider = async (mem: Member) => {
    if (!confirm(`Remove ${mem.name || "this rider"} from the ride?`)) return;
    const { error } = await rpc("admin_remove_member", { membership: mem.membership_id });
    if (error) alert(error.message); else load();
  };

  const g = d?.group;
  const liveCount = d?.members.filter(x => isLive(x.last?.recorded_at)).length ?? 0;
  const sos = d?.messages.filter(x => x.type === "sos" && Date.now() - new Date(x.created_at).getTime() < 86400000) ?? [];

  return (
    <div className="h-[100dvh] flex flex-col bg-background text-foreground">
      <header className="z-10 bg-background/95 border-b border-border px-3 py-2 flex items-center gap-2">
        <Button size="icon" variant="ghost" onClick={onBack} aria-label="Back to rides"><ArrowLeft className="w-5 h-5" /></Button>
        <div className="flex-1 min-w-0">
          <p className="font-semibold truncate">{g?.name ?? "Loading…"}</p>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">{g?.code}</span> · {liveCount}/{d?.members.length ?? 0} live · {g?.status}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={fitAll}>Show all</Button>
        {g && g.status !== "completed" && <Button size="sm" variant="destructive" onClick={endRide}>End</Button>}
      </header>

      {err && <p className="text-sm text-destructive px-4 py-2">{err}</p>}
      {sos.length > 0 && (
        <button onClick={() => sos[sos.length - 1].lat != null && flyTo(sos[sos.length - 1].lat!, sos[sos.length - 1].lng!)}
          className="bg-destructive text-destructive-foreground text-sm font-semibold px-4 py-2 text-left">
          🚨 SOS from {sos[sos.length - 1].rider || "a rider"} · {ago(sos[sos.length - 1].created_at)} — tap to see where
        </button>
      )}

      <div ref={mapEl} className="relative flex-[1.2] min-h-[42vh]" />

      <div className="flex-1 min-h-0 flex flex-col border-t border-border">
        <div className="flex">
          {([["riders", Users, "Riders"], ["plan", MapPin, "Plan"], ["chat", MessageSquare, "Chat"]] as const).map(([k, Icon, label]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`flex-1 py-2.5 text-sm flex items-center justify-center gap-1.5 border-b-2 ${tab === k ? "border-primary text-primary font-semibold" : "border-transparent text-muted-foreground"}`}>
              <Icon className="w-4 h-4" />{label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {tab === "riders" && d?.members.map(x => (
            <div key={x.membership_id} className="glass-card p-3 flex items-start gap-3">
              <button onClick={() => x.last && flyTo(x.last.lat, x.last.lng)} disabled={!x.last}
                className="w-9 h-9 rounded-full text-white font-bold shrink-0 flex items-center justify-center disabled:opacity-40"
                style={{ background: colorOf.get(x.membership_id) }} aria-label={`Show ${x.name} on map`}>
                {(x.name || "?").charAt(0).toUpperCase()}
              </button>
              <div className="flex-1 min-w-0 text-sm">
                <p className="font-medium flex items-center gap-1.5">
                  {x.name || "Rider"} {x.is_leader && <Crown className="w-3.5 h-3.5 text-primary" />}
                  <span className={`w-2 h-2 rounded-full ${isLive(x.last?.recorded_at) ? "bg-green-500" : "bg-muted-foreground/40"}`} />
                </p>
                <p className="text-xs text-muted-foreground">
                  {x.last ? `GPS ${ago(x.last.recorded_at)}${x.last.speed != null ? ` · ${Math.round(x.last.speed * 3.6)} km/h` : ""}${x.last.accuracy ? ` · ±${Math.round(x.last.accuracy)} m` : ""}` : "No GPS yet"}
                  {x.battery != null ? ` · 🔋${x.battery}%` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[x.bike && `🏍️ ${x.bike}`, x.blood_group && `🩸 ${x.blood_group}`].filter(Boolean).join(" · ")}
                </p>
                {x.emergency_phone && (
                  <a href={`tel:${x.emergency_phone.replace(/\s/g, "")}`} className="text-xs text-primary flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3" />{x.emergency_name || "Emergency"}: {x.emergency_phone}
                  </a>
                )}
              </div>
              {!x.is_leader && (
                <button onClick={() => removeRider(x)} className="text-muted-foreground p-1" aria-label={`Remove ${x.name}`}><X className="w-4 h-4" /></button>
              )}
            </div>
          ))}

          {tab === "plan" && (
            <ol className="space-y-2">
              {d?.waypoints.filter(w => w.name !== "Via (chosen road)").map((w, i) => (
                <li key={w.id}>
                  <button onClick={() => flyTo(w.lat, w.lng)} className="glass-card p-3 w-full text-left flex items-center gap-3 text-sm">
                    <span className="rt-admin-stop static">{String.fromCharCode(65 + i)}</span>{w.name}
                  </button>
                </li>
              ))}
              {d?.waypoints.some(w => w.name === "Via (chosen road)") && (
                <li className="text-xs text-muted-foreground px-1">The leader picked a specific road (not the default).</li>
              )}
              {g?.destination_lat != null ? (
                <li>
                  <button onClick={() => flyTo(g.destination_lat!, g.destination_lng!)} className="glass-card p-3 w-full text-left flex items-center gap-3 text-sm">
                    <span className="text-lg">🏁</span>{g.destination_address || "Destination"}
                  </button>
                </li>
              ) : <li className="text-sm text-muted-foreground text-center py-6">No destination set yet.</li>}
            </ol>
          )}

          {tab === "chat" && (
            d && d.messages.length > 0 ? d.messages.slice().reverse().map(msg => (
              <div key={msg.id} className={`glass-card p-2.5 text-sm ${msg.type === "sos" ? "border-destructive" : ""}`}>
                <p className="text-xs text-muted-foreground">{msg.rider || "System"} · {ago(msg.created_at)} {msg.type !== "text" ? `· ${msg.type}` : ""}</p>
                <p className="break-words">{msg.content}</p>
                {msg.lat != null && msg.lng != null && (
                  <button onClick={() => flyTo(msg.lat!, msg.lng!)} className="text-xs text-primary mt-1">Show on map</button>
                )}
              </div>
            )) : <p className="text-sm text-muted-foreground text-center py-6">No messages.</p>
          )}
        </div>
      </div>
    </div>
  );
}
