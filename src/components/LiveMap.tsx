import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import maplibregl, { type StyleSpecification, type GeoJSONSource, type MapGeoJSONFeature } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type * as GeoJSON from "geojson";
import { cn } from "@/lib/utils";
import { Layers, Users, Plus, Minus, LocateFixed, Locate, Navigation2, Box, Route as RouteIcon, X, Crosshair } from "lucide-react";
import type { Rider, Waypoint } from "@/types";
import { tileUrls, padBounds, downloadTiles, type Bounds } from "@/lib/offlineMap";

export interface PickedPlace {
  lat: number;
  lng: number;
  name?: string;
  kind?: string;
}

interface LiveMapProps {
  /** extra buttons at the bottom of the left control column (e.g. SOS) */
  leftSlot?: ReactNode;
  /** other road options (grey); tap one to pick it */
  alternativeRoutes?: { index: number; geometry: [number, number][] }[];
  onSelectAlternative?: (index: number) => void;
  /** time labels drawn on each route option; tapping an unselected one picks it */
  routeChips?: { index: number; lat: number; lng: number; label: string; sub?: string; selected: boolean }[];
  /** on your own (home map): no "show whole group" button */
  solo?: boolean;
  /** px from the bottom for the blue re-centre button (to clear a bottom sheet) */
  recenterBottom?: number;
  /** px from the top for the left button column */
  controlsTop?: number;
  /** the destination is a rider (follow mode) — their own marker is the target, so no pin */
  destinationIsRider?: boolean;
  riders: Rider[];
  currentUserId: string;
  followMode: boolean;
  onToggleFollow: () => void;
  /** Direction the current rider is facing (degrees from north) */
  heading?: number | null;
  destination?: { lat: number; lng: number; address: string } | null;
  waypoints?: Waypoint[];
  className?: string;
  isLoadingLocation?: boolean;
  /** Road-following route ([lat, lng] pairs). Falls back to dashed straight lines. */
  routeGeometry?: [number, number][] | null;
  /** True while turn-by-turn is active: heading-up, tilted, zoomed-in camera like Google Maps */
  navigating?: boolean;
  /** GPS accuracy in metres for the blue halo */
  accuracy?: number | null;
  /** Long-press / right-click on the map, or tap on a named place */
  onPickPlace?: (place: PickedPlace) => void;
  selectedPlace?: PickedPlace | null;
  /** Called on the first locate/compass tap (lets iPhone ask for compass permission) */
  onUserGesture?: () => void;
  /** Hazards reported by the group (pothole, police…) */
  hazards?: { id: string; lat: number; lng: number; label: string; emoji: string; by: string; at: number }[];
}

type MapType = "standard" | "streets" | "light" | "satellite" | "terrain";
type Orientation = "north" | "heading";

// ---------------------------------------------------------------------------
// Free map styles (no API keys)
// ---------------------------------------------------------------------------
function rasterStyle(sources: { id: string; tiles: string[]; maxzoom?: number; attribution: string }[]): StyleSpecification {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: Object.fromEntries(
      sources.map(s => [s.id, { type: "raster", tiles: s.tiles, tileSize: 256, maxzoom: s.maxzoom ?? 19, attribution: s.attribution }])
    ),
    layers: sources.map(s => ({ id: s.id, type: "raster", source: s.id })),
  } as StyleSpecification;
}

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const MAP_STYLES: Record<MapType, { label: string; style: string | StyleSpecification; vector: boolean }> = {
  standard: { label: "Default", style: "https://tiles.openfreemap.org/styles/liberty", vector: true },
  streets: {
    label: "Lite",
    vector: false,
    style: rasterStyle([
      { id: "streets", tiles: [`${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`], attribution: "© Esri, HERE, Garmin, © OpenStreetMap contributors" },
    ]),
  },
  light: { label: "Light", style: "https://tiles.openfreemap.org/styles/positron", vector: true },
  satellite: {
    label: "Satellite",
    vector: false,
    style: rasterStyle([
      { id: "imagery", tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`], attribution: "Imagery © Esri, Maxar, Earthstar Geographics" },
      { id: "roads", tiles: [`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`], attribution: "© Esri" },
      { id: "labels", tiles: [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`], attribution: "© Esri" },
    ]),
  },
  terrain: {
    label: "Terrain",
    vector: false,
    style: rasterStyle([
      {
        id: "topo",
        tiles: ["a", "b", "c"].map(s => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
        maxzoom: 17,
        attribution: "© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)",
      },
    ]),
  },
};

const INDIA_CENTER: [number, number] = [78.9629, 20.5937];

// Older / low-memory phones struggle with 3D buildings and vector maps
const LOW_END = typeof navigator !== "undefined" &&
  ((navigator.hardwareConcurrency || 8) <= 4 || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8) <= 3);
const MAP_TYPE_KEY = "ride-together:map-type";
function initialMapType(): MapType {
  try {
    const saved = localStorage.getItem(MAP_TYPE_KEY) as MapType | null;
    if (saved && saved in MAP_STYLES) return saved;
  } catch { /* ignore */ }
  return LOW_END ? "streets" : "standard";
}
const NAV_PITCH = 55;
const TILT_PITCH = 50;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const hasLocation = (r: Rider) => r.location.lat !== 0 || r.location.lng !== 0;

function circlePolygon(lat: number, lng: number, radiusM: number, points = 48): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const dLat = radiusM / 110540;
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } };
}

function lineFeature(points: [number, number][]): GeoJSON.Feature<GeoJSON.LineString> {
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points.map(([lat, lng]) => [lng, lat]) } };
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function riderElement(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "rt-rider";
  el.innerHTML = `<div class="rt-beam"></div><div class="rt-arrow"></div><div class="rt-dot"></div><div class="rt-label"></div>`;
  return el;
}

function pinElement(color: string, inner = ""): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "rt-pin";
  el.innerHTML = `
    <svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true">
      <path d="M17 43s14-15.4 14-26A14 14 0 0 0 3 17c0 10.6 14 26 14 26z" fill="${color}" stroke="white" stroke-width="2"/>
      <circle cx="17" cy="17" r="5.5" fill="white"/>
    </svg>${inner}`;
  return el;
}

const WAYPOINT_COLORS: Record<string, string> = { fuel: "#2563eb", rest: "#16a34a", scenic: "#9333ea", custom: "#475569" };

/** MapLibre needs WebGL. Some phones/browsers have it switched off (battery saver, old GPU, hardware acceleration off). */
function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl"));
  } catch {
    return false;
  }
}

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, toRad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------------------------------------------------------------------------
export function LiveMap({
  leftSlot,
  alternativeRoutes,
  onSelectAlternative,
  routeChips,
  solo = false,
  recenterBottom = 92,
  controlsTop = 116,
  destinationIsRider,
  riders,
  currentUserId,
  followMode,
  onToggleFollow,
  heading = 0,
  destination,
  waypoints = [],
  className,
  isLoadingLocation = false,
  routeGeometry = null,
  navigating = false,
  accuracy = null,
  onPickPlace,
  selectedPlace = null,
  onUserGesture,
  hazards = [],
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const riderMarkers = useRef(new Map<string, maplibregl.Marker>());
  const staticMarkers = useRef<maplibregl.Marker[]>([]);
  const placeMarker = useRef<maplibregl.Marker | null>(null);
  const hazardMarkers = useRef<maplibregl.Marker[]>([]);
  const centeredOnce = useRef(false);

  const [mapType, setMapType] = useState<MapType>(initialMapType);
  const [offline, setOffline] = useState<{ done: number; total: number; saved?: number } | null>(null);
  const [orientation, setOrientation] = useState<Orientation>("north");
  const [is3D, setIs3D] = useState(false);
  const [showRoute, setShowRoute] = useState(true);
  const [showLayers, setShowLayers] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [styleVersion, setStyleVersion] = useState(0); // bumps on every style (re)load
  const [mapFailed, setMapFailed] = useState(false);

  // keep latest callbacks/values for map event handlers
  const live = useRef({ followMode, onToggleFollow, onPickPlace, heading: heading ?? 0, orientation, mapType });
  live.current = { followMode, onToggleFollow, onPickPlace, heading: heading ?? 0, orientation, mapType };

  const currentUser = riders.find(r => r.id === currentUserId);
  const userLoc = currentUser && hasLocation(currentUser)
    ? { lat: currentUser.location.lat, lng: currentUser.location.lng }
    : null;

  // ------------------------------------------------------------- create map
  useEffect(() => {
    if (!containerRef.current) return;
    if (!hasWebGL()) { setMapFailed(true); return; }
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLES[initialMapType()].style,
        center: INDIA_CENTER,
        zoom: 4,
        attributionControl: { compact: true },
        maxPitch: 70,
        dragRotate: true,
        pitchWithRotate: true,
      });
    } catch (err) {
      console.error("Map failed to start", err);
      setMapFailed(true);
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.enableRotation();
    map.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 90 }), "bottom-left");

    // If the detailed map doesn't load within 10 s (slow network / weak phone), switch to the lite map
    let styleLoaded = false;
    const watchdog = setTimeout(() => {
      if (!styleLoaded && MAP_STYLES[live.current.mapType]?.vector) {
        try { localStorage.setItem(MAP_TYPE_KEY, "streets"); } catch { /* ignore */ }
        setMapType("streets");
      }
    }, 10000);
    map.on("style.load", () => {
      styleLoaded = true;
      clearTimeout(watchdog);
      // 3D buildings are the heaviest part of the map — drop them on low-end phones
      if (LOW_END) {
        for (const l of map.getStyle().layers || []) {
          if (l.type === "fill-extrusion") { try { map.setLayoutProperty(l.id, "visibility", "none"); } catch { /* ignore */ } }
        }
      }
      setStyleVersion(v => v + 1);
    });
    map.on("error", (e) => {
      // style or tile server unreachable before the map ever loaded → lite map
      if (!styleLoaded && MAP_STYLES[live.current.mapType]?.vector) {
        console.warn("Map style failed, using lite map", e?.error?.message);
        clearTimeout(watchdog);
        setMapType("streets");
      }
    });
    map.on("rotate", () => setBearing(map.getBearing()));
    // name tags only when zoomed in enough to read them — zoomed out they pile on top of each other
    const syncLabels = () => map.getContainer().classList.toggle("rt-far", map.getZoom() < 14);
    map.on("zoom", syncLabels);
    map.on("load", syncLabels);

    // A user gesture (not our own camera moves) stops following, like Google Maps
    map.on("dragstart", (e) => {
      if (e.originalEvent && live.current.followMode) live.current.onToggleFollow();
    });
    map.on("rotatestart", (e) => {
      if (e.originalEvent && live.current.orientation === "heading") setOrientation("north");
    });

    // ---- long-press (touch) / right-click (mouse) drops a pin
    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    let pressStart: maplibregl.Point | null = null;
    const cancelPress = () => { if (pressTimer) clearTimeout(pressTimer); pressTimer = null; pressStart = null; };
    map.on("touchstart", (e) => {
      cancelPress();
      if (e.points.length !== 1) return;
      pressStart = e.point;
      const ll = e.lngLat;
      pressTimer = setTimeout(() => {
        try { navigator.vibrate?.(30); } catch { /* unsupported */ }
        live.current.onPickPlace?.({ lat: ll.lat, lng: ll.lng, name: "Dropped pin" });
        pressTimer = null;
      }, 550);
    });
    map.on("touchmove", (e) => { if (pressStart && e.point.dist(pressStart) > 10) cancelPress(); });
    map.on("touchend", cancelPress);
    map.on("touchcancel", cancelPress);
    map.on("contextmenu", (e) => live.current.onPickPlace?.({ lat: e.lngLat.lat, lng: e.lngLat.lng, name: "Dropped pin" }));

    // ---- tap a shop / landmark / place label → place card
    const PLACE_LAYERS = new Set(["poi", "aerodrome_label", "mountain_peak", "place"]);
    map.on("click", (e) => {
      if (!live.current.onPickPlace) return;
      const hit = map
        .queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]])
        .find((f: MapGeoJSONFeature) => f.sourceLayer && PLACE_LAYERS.has(f.sourceLayer) && (f.properties?.["name:en"] || f.properties?.name));
      if (!hit) return;
      const p = hit.properties || {};
      const coords = hit.geometry.type === "Point" ? (hit.geometry.coordinates as [number, number]) : [e.lngLat.lng, e.lngLat.lat];
      live.current.onPickPlace({
        lat: coords[1],
        lng: coords[0],
        name: String(p["name:en"] || p.name),
        kind: p.subclass || p.class ? String(p.subclass || p.class).replace(/_/g, " ") : undefined,
      });
    });
    map.on("mousemove", (e) => {
      const over = map
        .queryRenderedFeatures(e.point)
        .some((f: MapGeoJSONFeature) => f.sourceLayer && PLACE_LAYERS.has(f.sourceLayer));
      map.getCanvas().style.cursor = over ? "pointer" : "";
    });

    // The map area changes size whenever panels above/below it appear or hide (turn card,
    // "Then…" chip, stats bar). MapLibre only notices window resizes, so without this the
    // canvas gets stretched while markers keep the old size — riders then look misplaced,
    // more and more as you zoom out. Resize the map every time its box changes.
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);

    const markers = riderMarkers.current;
    return () => {
      ro.disconnect();
      cancelPress();
      markers.forEach(m => m.remove());
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ------------------------------------------------ overlay sources/layers
  // Added on every style load (switching map type wipes custom layers)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;

    // Draw the route above every road, bridge, flyover and 3D building, and only under the
    // place/road name labels. (Using the style's *first* label layer put it under bridges —
    // the route then looked broken wherever it crossed a flyover.)
    const layers = map.getStyle().layers || [];
    let lastGeom = -1;
    layers.forEach((l, i) => { if ((l.type === "line" || l.type === "fill" || l.type === "fill-extrusion") && !l.id.startsWith("rt-")) lastGeom = i; });
    const firstSymbol = layers.slice(lastGeom + 1).find(l => l.type === "symbol" && !l.id.startsWith("rt-"))?.id;
    const add = (layer: maplibregl.AddLayerObject) => { if (!map.getLayer(layer.id)) map.addLayer(layer, firstSymbol); };

    for (const id of ["rt-accuracy", "rt-route", "rt-route-straight", "rt-route-alt"]) {
      if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: EMPTY });
    }
    add({ id: "rt-accuracy-fill", type: "fill", source: "rt-accuracy", paint: { "fill-color": "#3b82f6", "fill-opacity": 0.12 } });
    add({ id: "rt-accuracy-line", type: "line", source: "rt-accuracy", paint: { "line-color": "#3b82f6", "line-opacity": 0.35, "line-width": 1 } });
    add({
      id: "rt-route-straight", type: "line", source: "rt-route-straight",
      layout: { "line-cap": "round" },
      paint: { "line-color": "#f59e0b", "line-width": 3, "line-dasharray": [2, 2] },
    });
    // other road options (Google-style): light blue under the chosen dark-blue one, tappable
    add({
      id: "rt-route-alt-casing", type: "line", source: "rt-route-alt",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#6b9be8", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 11, 19, 20] },
    });
    add({
      id: "rt-route-alt", type: "line", source: "rt-route-alt",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#b4d0fb", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 16, 7, 19, 14] },
    });
    // invisible, finger-wide strip so the light-blue lines are easy to tap
    add({
      id: "rt-route-alt-hit", type: "line", source: "rt-route-alt",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#000000", "line-opacity": 0, "line-width": 28 },
    });
    add({
      id: "rt-route-casing", type: "line", source: "rt-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#1e40af", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 11, 19, 20] },
    });
    add({
      id: "rt-route-line", type: "line", source: "rt-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#3b82f6", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 16, 7, 19, 14] },
    });
  }, [styleVersion]);

  // 3D buildings (vector styles) — Google-style extruded blocks when tilted
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    const vector = MAP_STYLES[mapType].vector;
    const want = (is3D || navigating) && vector;
    const existing = map.getStyle().layers?.filter(l => l.type === "fill-extrusion").map(l => l.id) ?? [];

    if (want && existing.length === 0 && map.getSource("openmaptiles")) {
      const below = map.getLayer("rt-route-casing") ? "rt-route-casing" : map.getLayer("rt-route") ? "rt-route" : map.getStyle().layers?.find(l => l.type === "symbol")?.id;
      map.addLayer({
        id: "rt-3d-buildings",
        type: "fill-extrusion",
        source: "openmaptiles",
        "source-layer": "building",
        minzoom: 14,
        paint: {
          "fill-extrusion-color": "#d6d3d1",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.75,
        },
      }, below);
    }
    for (const id of existing) {
      map.setLayoutProperty(id, "visibility", want ? "visible" : "none");
    }
  }, [is3D, navigating, mapType, styleVersion]);

  // switch map type
  const firstStyle = useRef(true);
  useEffect(() => {
    if (firstStyle.current) { firstStyle.current = false; return; }
    try { localStorage.setItem(MAP_TYPE_KEY, mapType); } catch { /* ignore */ }
    mapRef.current?.setStyle(MAP_STYLES[mapType].style);
  }, [mapType]);

  // ------------------------------------------------------------ route data
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    const road = map.getSource("rt-route") as GeoJSONSource | undefined;
    const straight = map.getSource("rt-route-straight") as GeoJSONSource | undefined;
    if (!road || !straight) return;

    if (showRoute && routeGeometry && routeGeometry.length >= 2) {
      road.setData(lineFeature(routeGeometry));
      straight.setData(EMPTY);
    } else if (showRoute && destination && userLoc) {
      const pts: [number, number][] = [[userLoc.lat, userLoc.lng], ...waypoints.map(w => [w.lat, w.lng] as [number, number]), [destination.lat, destination.lng]];
      road.setData(EMPTY);
      straight.setData(lineFeature(pts));
    } else {
      road.setData(EMPTY);
      straight.setData(EMPTY);
    }
  }, [routeGeometry, showRoute, destination, waypoints, userLoc?.lat, userLoc?.lng, styleVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // alternative routes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    const src = map.getSource("rt-route-alt") as GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: showRoute ? (alternativeRoutes || []).map(a => ({ ...lineFeature(a.geometry), properties: { index: a.index } })) : [],
    });
  }, [alternativeRoutes, showRoute, styleVersion]);

  const altSelectRef = useRef(onSelectAlternative);
  altSelectRef.current = onSelectAlternative;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const idx = e.features?.[0]?.properties?.index;
      if (typeof idx === "number") altSelectRef.current?.(idx);
    };
    map.on("click", "rt-route-alt-hit", onClick);
    return () => { map.off("click", "rt-route-alt-hit", onClick); };
  }, [styleVersion]);

  // Time chips on each route option ("1 h 12 min"), like Google Maps — tap to pick that road
  const chipMarkers = useRef<maplibregl.Marker[]>([]);
  useEffect(() => {
    const map = mapRef.current;
    chipMarkers.current.forEach(m => m.remove());
    chipMarkers.current = [];
    if (!map || !showRoute || !routeChips?.length) return;
    for (const c of routeChips) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `rt-route-chip${c.selected ? " rt-route-chip-on" : ""}`;
      el.setAttribute("aria-label", `${c.selected ? "Chosen route" : "Pick route"}: ${c.label}`);
      el.innerHTML = `<b></b>${c.sub ? "<span></span>" : ""}`;
      (el.querySelector("b") as HTMLElement).textContent = c.label;
      if (c.sub) (el.querySelector("span") as HTMLElement).textContent = c.sub;
      el.addEventListener("click", (ev) => { ev.stopPropagation(); if (!c.selected) altSelectRef.current?.(c.index); });
      const m = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([c.lng, c.lat]).addTo(map);
      el.style.zIndex = c.selected ? "4" : "3";
      chipMarkers.current.push(m);
    }
    return () => { chipMarkers.current.forEach(m => m.remove()); chipMarkers.current = []; };
  }, [routeChips, showRoute, styleVersion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const enter = () => { map.getCanvas().style.cursor = "pointer"; };
    const leave = () => { map.getCanvas().style.cursor = ""; };
    map.on("mouseenter", "rt-route-alt-hit", enter);
    map.on("mouseleave", "rt-route-alt-hit", leave);
    return () => { map.off("mouseenter", "rt-route-alt-hit", enter); map.off("mouseleave", "rt-route-alt-hit", leave); };
  }, [styleVersion]);

  // accuracy halo
  useEffect(() => {
    const map = mapRef.current;
    const src = map?.getSource("rt-accuracy") as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(userLoc && accuracy && accuracy > 5 ? circlePolygon(userLoc.lat, userLoc.lng, Math.min(accuracy, 500)) : EMPTY);
  }, [userLoc?.lat, userLoc?.lng, accuracy, styleVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // --------------------------------------------------------- rider markers
  const updateArrowRotations = useCallback(() => {
    const b = mapRef.current?.getBearing() ?? 0;
    riderMarkers.current.forEach(m => {
      const el = m.getElement();
      const h = Number(el.dataset.heading || 0);
      el.style.setProperty("--rt-rot", `${h - b}deg`);
    });
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();

    for (const rider of riders) {
      if (!hasLocation(rider)) continue;
      seen.add(rider.id);
      const isMe = rider.id === currentUserId;
      let marker = riderMarkers.current.get(rider.id);
      if (!marker) {
        const el = riderElement();
        marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([rider.location.lng, rider.location.lat]).addTo(map);
        if (!isMe) marker.setPopup(new maplibregl.Popup({ offset: 22, closeButton: false }));
        riderMarkers.current.set(rider.id, marker);
      }
      const el = marker.getElement();
      el.classList.toggle("rt-me", isMe);
      // no position for 2+ minutes (app closed / phone locked / no signal): grey it out and say how old
      const ageMin = Math.floor((Date.now() - rider.location.timestamp) / 60000);
      const stale = !isMe && ageMin >= 2;
      el.classList.toggle("rt-offline", !rider.stats.isOnline || stale);
      el.classList.toggle("rt-has-heading", isMe ? heading != null : rider.location.speed > 2);
      el.dataset.heading = String(isMe ? heading ?? 0 : rider.location.heading || 0);
      (el.querySelector(".rt-dot") as HTMLElement).textContent = isMe ? "" : rider.name.charAt(0).toUpperCase();
      (el.querySelector(".rt-label") as HTMLElement).textContent = isMe
        ? ""
        : stale
          ? `${rider.name} · last seen ${ageMin < 60 ? `${ageMin} min` : `${Math.floor(ageMin / 60)} h`} ago`
          : `${rider.name} · ${Math.round(rider.location.speed)} km/h`;
      marker.setLngLat([rider.location.lng, rider.location.lat]);
      marker.getPopup()?.setHTML(
        `<div class="rt-popup"><strong>${esc(rider.name)}</strong><br/>` +
        `<span style="color:${rider.stats.isOnline ? "#16a34a" : "#6b7280"}">${rider.stats.isOnline ? "● Online" : "○ Offline"}</span><br/>` +
        `${Math.round(rider.location.speed)} km/h · 🔋 ${rider.stats.batteryLevel}%` +
        (rider.stats.distanceToDest ? `<br/>${rider.stats.distanceToDest} km to go · ETA ${esc(rider.stats.eta)}` : "") +
        `</div>`
      );
    }
    riderMarkers.current.forEach((m, id) => {
      if (!seen.has(id)) { m.remove(); riderMarkers.current.delete(id); }
    });

    // riders parked together (< 25 m) would stack into one blob: fan them out in a small ring
    // Your own dot always sits exactly where you are; riders next to you ring around it.
    const me = riders.find(r => r.id === currentUserId && hasLocation(r));
    const placed = riders.filter(r => hasLocation(r) && r.id !== currentUserId);
    const groups: { anchoredOnMe: boolean; list: Rider[] }[] = [];
    for (const r of placed) {
      if (me && distanceKm(me.location, r.location) < 0.025) {
        let g = groups.find(x => x.anchoredOnMe);
        if (!g) { g = { anchoredOnMe: true, list: [] }; groups.push(g); }
        g.list.push(r);
        continue;
      }
      const g = groups.find(gr => !gr.anchoredOnMe && distanceKm(gr.list[0].location, r.location) < 0.025);
      if (g) g.list.push(r); else groups.push({ anchoredOnMe: false, list: [r] });
    }
    for (const { anchoredOnMe, list } of groups) {
      list.sort((a, b) => a.id.localeCompare(b.id)); // stable order so markers don't swap
      const n = list.length;
      list.forEach((r, i) => {
        const m = riderMarkers.current.get(r.id);
        if (!m) return;
        if (n === 1 && !anchoredOnMe) { m.setOffset([0, 0]); return; }
        const ang = (2 * Math.PI * i) / n - Math.PI / 2;
        const rad = anchoredOnMe ? 34 + 4 * n : 20 + 4 * n;
        m.setOffset([Math.round(Math.cos(ang) * rad), Math.round(Math.sin(ang) * rad)]);
      });
    }
    updateArrowRotations();
  }, [riders, currentUserId, heading, updateArrowRotations]);

  useEffect(() => { updateArrowRotations(); }, [bearing, updateArrowRotations]);

  // ------------------------------------------ waypoint / destination pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    staticMarkers.current.forEach(m => m.remove());
    staticMarkers.current = [];

    waypoints.forEach((wp, i) => {
      const el = document.createElement("div");
      el.className = "rt-waypoint";
      el.style.background = WAYPOINT_COLORS[wp.type] || WAYPOINT_COLORS.custom;
      el.textContent = String(i + 1);
      staticMarkers.current.push(
        new maplibregl.Marker({ element: el })
          .setLngLat([wp.lng, wp.lat])
          .setPopup(new maplibregl.Popup({ offset: 18, closeButton: false }).setHTML(`<div class="rt-popup"><strong>${esc(wp.name)}</strong><br/>${esc(wp.type)} stop</div>`))
          .addTo(map)
      );
    });

    if (destination && !destinationIsRider) {
      // pin only (no floating label): the name lives in a tap popup so it can't drift off the pin
      const el = pinElement("#dc2626");
      staticMarkers.current.push(
        new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([destination.lng, destination.lat])
          .setPopup(new maplibregl.Popup({ offset: 40, closeButton: false }).setHTML(`<div class="rt-popup"><strong>${esc(destination.address || "Destination")}</strong></div>`))
          .addTo(map)
      );
    }
  }, [waypoints, destination, destinationIsRider]);

  useEffect(() => {
    const map = mapRef.current;
    placeMarker.current?.remove();
    placeMarker.current = null;
    if (map && selectedPlace) {
      placeMarker.current = new maplibregl.Marker({ element: pinElement("#ea4335"), anchor: "bottom" })
        .setLngLat([selectedPlace.lng, selectedPlace.lat])
        .addTo(map);
      if (!followMode) map.easeTo({ center: [selectedPlace.lng, selectedPlace.lat], duration: 500 });
    }
  }, [selectedPlace]); // eslint-disable-line react-hooks/exhaustive-deps

  // --------------------------------------------------------------- hazards
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    hazardMarkers.current.forEach(m => m.remove());
    hazardMarkers.current = hazards.map(h => {
      const el = document.createElement("div");
      el.className = "rt-hazard";
      el.textContent = h.emoji;
      const mins = Math.max(1, Math.round((Date.now() - h.at) / 60000));
      return new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([h.lng, h.lat])
        .setPopup(new maplibregl.Popup({ offset: 20, closeButton: false }).setHTML(
          `<div class="rt-popup"><strong>${esc(h.label)}</strong><br/>reported by ${esc(h.by)} · ${mins} min ago</div>`
        ))
        .addTo(map);
    });
  }, [hazards, styleVersion]);

  // ---------------------------------------------------------------- camera
  // Navigation start → heading-up, tilted like Google Maps; end → back to normal
  const wasNavigating = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (navigating && !wasNavigating.current) {
      setOrientation("heading");
      if (!followMode) onToggleFollow();
    } else if (!navigating && wasNavigating.current) {
      setOrientation("north");
      map.easeTo({ pitch: is3D ? TILT_PITCH : 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 700 });
    }
    wasNavigating.current = navigating;
  }, [navigating]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow the rider
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userLoc) return;

    if (!centeredOnce.current) {
      centeredOnce.current = true;
      map.jumpTo({ center: [userLoc.lng, userLoc.lat], zoom: 15 });
    }
    if (!followMode) return;

    const headingUp = orientation === "heading";
    const navCam = navigating && headingUp;
    const h = map.getContainer().clientHeight;
    map.easeTo({
      center: [userLoc.lng, userLoc.lat],
      bearing: headingUp ? live.current.heading : orientation === "north" && !navigating ? map.getBearing() : 0,
      pitch: navCam ? NAV_PITCH : map.getPitch(),
      zoom: navCam ? Math.max(map.getZoom(), 16.5) : map.getZoom(),
      // push the rider into the lower part of the screen so you see more road ahead
      padding: navCam ? { top: h * 0.35, bottom: 0, left: 0, right: 0 } : { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 900,
      essential: true,
    });
  }, [followMode, userLoc?.lat, userLoc?.lng, orientation, navigating, orientation === "heading" ? Math.round((heading ?? 0) / 3) : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tilt / 3D toggle
  const first3D = useRef(true);
  useEffect(() => {
    if (first3D.current) { first3D.current = false; return; }
    mapRef.current?.easeTo({ pitch: is3D ? TILT_PITCH : 0, duration: 600 });
  }, [is3D]);

  // ------------------------------------------------------------ actions
  const handleLocate = () => {
    onUserGesture?.();
    if (!followMode) {
      onToggleFollow();
      if (userLoc) mapRef.current?.easeTo({ center: [userLoc.lng, userLoc.lat], zoom: Math.max(mapRef.current.getZoom(), 15), duration: 600 });
    } else {
      // second tap: compass mode (map turns with you); third: back to north-up
      setOrientation(o => (o === "north" ? "heading" : "north"));
      if (orientation === "heading") mapRef.current?.easeTo({ bearing: 0, duration: 500 });
    }
  };

  const handleCompass = () => {
    onUserGesture?.();
    setOrientation("north");
    mapRef.current?.easeTo({ bearing: 0, pitch: navigating ? mapRef.current.getPitch() : 0, duration: 500 });
    if (!navigating) setIs3D(false);
  };

  const handleFocusGroup = () => {
    const located = riders.filter(hasLocation);
    if (!mapRef.current || located.length === 0) return;
    if (followMode) onToggleFollow();
    const bounds = new maplibregl.LngLatBounds();
    located.forEach(r => bounds.extend([r.location.lng, r.location.lat]));
    if (destination) bounds.extend([destination.lng, destination.lat]);
    mapRef.current.fitBounds(bounds, { padding: 80, maxZoom: 16, bearing: 0, pitch: 0, duration: 800 });
  };

  const LocateIcon = !followMode ? Locate : orientation === "heading" ? Navigation2 : LocateFixed;
  const btn = "w-10 h-10 rounded-full bg-background/95 backdrop-blur shadow-lg border border-border/60 flex items-center justify-center active:scale-95 transition-transform touch-manipulation";

  // Download tiles (+ label fonts) for the route corridor, or what's on screen, so the map works offline
  const saveOffline = async () => {
    const map = mapRef.current;
    if (!map) return;
    let b: Bounds;
    if (routeGeometry?.length) {
      const lats = routeGeometry.map(p => p[0]), lngs = routeGeometry.map(p => p[1]); // geometry is [lat, lng]
      b = padBounds({ west: Math.min(...lngs), east: Math.max(...lngs), south: Math.min(...lats), north: Math.max(...lats) }, 2);
    } else {
      const v = map.getBounds();
      b = padBounds({ west: v.getWest(), east: v.getEast(), south: v.getSouth(), north: v.getNorth() }, 1);
    }
    const style = map.getStyle();
    const templates: string[] = [];
    for (const id of Object.keys(style.sources || {})) {
      const src = map.getSource(id) as unknown as { tiles?: string[] } | undefined;
      if (src?.tiles?.length) templates.push(src.tiles[0]);
    }
    const urls = tileUrls(templates, b, 10, 15);
    if (style.glyphs) {
      const fonts = new Set<string>();
      for (const l of style.layers || []) {
        const f = (l as { layout?: Record<string, unknown> }).layout?.["text-font"];
        if (Array.isArray(f) && f.every(x => typeof x === "string")) fonts.add((f as string[]).join(","));
      }
      for (const f of fonts) for (const r of ["0-255", "256-511", "8192-8447"]) {
        urls.push(style.glyphs.replace("{fontstack}", encodeURIComponent(f)).replace("{range}", r));
      }
    }
    setOffline({ done: 0, total: urls.length });
    const saved = await downloadTiles(urls, (done, total) => setOffline({ done, total }));
    setOffline({ done: urls.length, total: urls.length, saved });
  };

  if (mapFailed) {
    const others = riders.filter(r => r.id !== currentUserId && hasLocation(r));
    return (
      <div className={cn("relative w-full h-full bg-secondary/40 overflow-y-auto", className)}>
        {leftSlot && <div className="absolute top-[116px] left-2 sm:left-3 z-[5]">{leftSlot}</div>}
        <div className="max-w-sm mx-auto px-4 pt-40 pb-48 space-y-3">
          <div className="glass-card p-4 text-sm">
            <p className="font-semibold mb-1">Map can't load on this browser</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              It needs 3D graphics (WebGL), which is turned off here. Live tracking, chat, SOS and turn-by-turn still work.
              Fix: Chrome → Settings → System → turn on "Use graphics acceleration", or open the link in another browser.
            </p>
          </div>
          {destination && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}`}
              target="_blank" rel="noopener noreferrer"
              className="glass-card p-3 flex items-center justify-between text-sm font-medium text-primary"
            >
              Open route in Google Maps <span aria-hidden>↗</span>
            </a>
          )}
          <p className="text-xs uppercase tracking-wider text-muted-foreground pt-2">Your crew</p>
          {others.length === 0 && <p className="text-sm text-muted-foreground">No other riders sharing location yet.</p>}
          {others.map(r => (
            <div key={r.id} className="glass-card p-3 flex items-center justify-between text-sm">
              <span className="font-medium truncate">{r.name}</span>
              <span className="tabular-nums text-muted-foreground">
                {Math.round(r.location.speed)} km/h{userLoc ? ` · ${distanceKm(userLoc, r.location).toFixed(1)} km away` : ""}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("relative w-full h-full", className)}>
      <div ref={containerRef} className="absolute inset-0 rt-map" />

      {/* Left control column (keeps clear of the speed/turn cards at the top) */}
      <div className="absolute left-2 sm:left-3 z-[5] flex flex-col gap-2" style={{ top: controlsTop }}>
        {/* Compass: only while the map is turned (like Google Maps); tap to face north */}
        {(Math.abs(((bearing % 360) + 540) % 360 - 180) > 2 || orientation !== "north") && <button onClick={handleCompass} className={btn} aria-label={`Compass, map rotated ${Math.round(bearing)} degrees. Tap to face north`}>
          <svg width="22" height="22" viewBox="0 0 24 24" style={{ transform: `rotate(${-bearing}deg)`, transition: "transform 120ms linear" }}>
            <path d="M12 2 L16 12 L12 10.5 L8 12 Z" fill="#ef4444" />
            <path d="M12 22 L8 12 L12 13.5 L16 12 Z" fill="currentColor" opacity="0.55" />
          </svg>
        </button>}

        <button onClick={handleLocate} className={cn(btn, followMode && "text-blue-500")} aria-label="My location (tap again for compass mode)">
          <LocateIcon className="w-5 h-5" />
        </button>

        <button onClick={() => setShowLayers(s => !s)} className={cn(btn, showLayers && "text-primary")} aria-label="Map type and details">
          <Layers className="w-5 h-5" />
        </button>

        {!solo && <button onClick={handleFocusGroup} className={btn} aria-label="Show whole group">
          <Users className="w-5 h-5" />
        </button>}

        {leftSlot}

        <div className="hidden sm:flex flex-col rounded-full bg-background/95 shadow-lg border border-border/60 overflow-hidden">
          <button onClick={() => mapRef.current?.zoomIn()} className="w-10 h-10 flex items-center justify-center" aria-label="Zoom in"><Plus className="w-4 h-4" /></button>
          <div className="h-px bg-border" />
          <button onClick={() => mapRef.current?.zoomOut()} className="w-10 h-10 flex items-center justify-center" aria-label="Zoom out"><Minus className="w-4 h-4" /></button>
        </div>
      </div>

      {/* Layers panel */}
      {showLayers && (
        <div className="absolute top-24 left-14 sm:left-16 z-[6] w-60 glass-card p-3 animate-fade-in">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold">Map type</span>
            <button onClick={() => setShowLayers(false)} aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-2 gap-2 mb-3">
            {(Object.keys(MAP_STYLES) as MapType[]).map(t => (
              <button
                key={t}
                onClick={() => setMapType(t)}
                className={cn(
                  "rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                  mapType === t ? "border-primary bg-primary/15 text-primary" : "border-border bg-secondary/60"
                )}
              >
                {MAP_STYLES[t].label}
              </button>
            ))}
          </div>
          <span className="text-sm font-semibold">Map details</span>
          <div className="mt-2 space-y-2 text-sm">
            <label className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2"><Box className="w-4 h-4" /> 3D buildings & tilt</span>
              <input type="checkbox" checked={is3D} onChange={e => setIs3D(e.target.checked)} className="accent-[hsl(var(--primary))]" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2"><RouteIcon className="w-4 h-4" /> Show route</span>
              <input type="checkbox" checked={showRoute} onChange={e => setShowRoute(e.target.checked)} className="accent-[hsl(var(--primary))]" />
            </label>
          </div>
          <div className="mt-3 pt-3 border-t border-border/60">
            <span className="text-sm font-semibold">Offline map</span>
            {offline && offline.saved == null ? (
              <div className="mt-2">
                <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div className="h-full bg-primary transition-all" style={{ width: `${Math.round((offline.done / Math.max(1, offline.total)) * 100)}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">Saving… {offline.done}/{offline.total}</p>
              </div>
            ) : (
              <button onClick={saveOffline} className="mt-2 w-full h-9 rounded-lg bg-primary text-primary-foreground text-xs font-semibold">
                {routeGeometry?.length ? "Save route area for offline" : "Save this area for offline"}
              </button>
            )}
            {offline?.saved != null && <p className="mt-1 text-[11px] text-success">✓ Saved — this area works without internet.</p>}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground leading-snug">
            Tip: two fingers to rotate or tilt. Long-press anywhere to drop a pin. Tap a place for details.
          </p>
        </div>
      )}

      {/* Re-centre pill when the user has panned away */}
      {!followMode && userLoc && (
        <button
          onClick={handleLocate}
          aria-label="Re-centre on me"
          style={{ bottom: recenterBottom }}
          className="absolute right-2 sm:right-3 z-[5] w-12 h-12 rounded-full bg-blue-500 text-white flex flex-col items-center justify-center shadow-lg active:scale-95 transition-transform"
        >
          <Crosshair className="w-5 h-5" />
          <span className="text-[8px] font-bold leading-none mt-0.5">CENTRE</span>
        </button>
      )}

      {isLoadingLocation && !userLoc && (
        <div className="absolute inset-0 z-[4] pointer-events-none flex items-center justify-center">
          <div className="w-4 h-4 rounded-full bg-blue-500 animate-ping" />
        </div>
      )}
    </div>
  );
}
