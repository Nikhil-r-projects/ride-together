import { useCallback, useRef, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface LocationData {
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  accuracy: number | null;
  altitude?: number | null;
}

interface QueuedPoint extends LocationData {
  recorded_at: string;
}

interface UseLocationBroadcastOptions {
  groupMembershipId: string | null;
  enabled?: boolean;
  intervalMs?: number;
}

const QUEUE_KEY = 'ride-together:gps-queue';
const MAX_QUEUE = 1500; // ~75 min at 3 s — oldest dropped beyond that

function loadQueue(): QueuedPoint[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedPoint[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(q: QueuedPoint[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-MAX_QUEUE)));
  } catch { /* storage full — keep in memory */ }
}

export type SyncStatus = 'online' | 'syncing' | 'offline';

/**
 * Sends our GPS position to the group. If the network drops (tunnels, highways),
 * points are queued on the phone and uploaded in one batch when it comes back,
 * so the group track and ride summary have no gaps.
 */
export function useLocationBroadcast({
  groupMembershipId,
  enabled = true,
  intervalMs = 3000,
}: UseLocationBroadcastOptions) {
  const lastSentRef = useRef(0);
  const latestRef = useRef<LocationData | null>(null);
  const lastKnownRef = useRef<LocationData | null>(null);
  const queueRef = useRef<QueuedPoint[]>(loadQueue());
  const flushingRef = useRef(false);
  const [status, setStatus] = useState<SyncStatus>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [queued, setQueued] = useState(queueRef.current.length);

  const flush = useCallback(async () => {
    if (!groupMembershipId || flushingRef.current || queueRef.current.length === 0) return;
    if (!navigator.onLine) { setStatus('offline'); return; }
    flushingRef.current = true;
    setStatus('syncing');
    try {
      while (queueRef.current.length > 0) {
        const batch = queueRef.current.slice(0, 200);
        const { error } = await supabase.from('gps_data').insert(
          batch.map(p => ({
            group_membership_id: groupMembershipId,
            lat: p.lat,
            lng: p.lng,
            speed: p.speed,
            heading: p.heading,
            accuracy: p.accuracy,
            altitude: p.altitude ?? null,
            recorded_at: p.recorded_at,
          }))
        );
        if (error) throw error;
        queueRef.current = queueRef.current.slice(batch.length);
        saveQueue(queueRef.current);
        setQueued(queueRef.current.length);
      }
      setStatus('online');
    } catch {
      setStatus(navigator.onLine ? 'syncing' : 'offline');
    } finally {
      flushingRef.current = false;
    }
  }, [groupMembershipId]);

  const send = useCallback(async (location: LocationData) => {
    if (!groupMembershipId) return;
    lastSentRef.current = Date.now();
    const point: QueuedPoint = { ...location, recorded_at: new Date().toISOString() };

    // anything still queued goes first so the order is preserved
    if (queueRef.current.length > 0 || !navigator.onLine) {
      queueRef.current.push(point);
      saveQueue(queueRef.current);
      setQueued(queueRef.current.length);
      void flush();
      return;
    }

    try {
      const { error } = await supabase.from('gps_data').insert({
        group_membership_id: groupMembershipId,
        lat: location.lat,
        lng: location.lng,
        speed: location.speed,
        heading: location.heading,
        accuracy: location.accuracy,
        altitude: location.altitude ?? null,
        recorded_at: point.recorded_at,
      });
      if (error) throw error;
      setStatus('online');
    } catch {
      queueRef.current.push(point);
      saveQueue(queueRef.current);
      setQueued(queueRef.current.length);
      setStatus(navigator.onLine ? 'syncing' : 'offline');
    }
  }, [groupMembershipId, flush]);

  /** Call on every GPS update; sends at most once per interval */
  const broadcast = useCallback((location: LocationData) => {
    if (!groupMembershipId || !enabled) return;
    latestRef.current = location;
    lastKnownRef.current = location;
    if (Date.now() - lastSentRef.current >= intervalMs) {
      latestRef.current = null;
      void send(location);
    }
  }, [groupMembershipId, enabled, intervalMs, send]);

  // flush the latest throttled point + retry queue on a timer
  useEffect(() => {
    if (!enabled || !groupMembershipId) return;
    const t = setInterval(() => {
      if (latestRef.current && Date.now() - lastSentRef.current >= intervalMs) {
        const loc = latestRef.current;
        latestRef.current = null;
        void send(loc);
      } else if (queueRef.current.length > 0) {
        void flush();
      } else if (lastKnownRef.current && Date.now() - lastSentRef.current >= 20000) {
        // heartbeat: a rider standing still still shows as live to the crew
        void send({ ...lastKnownRef.current, speed: 0 });
      }
    }, intervalMs);
    return () => clearInterval(t);
  }, [enabled, groupMembershipId, intervalMs, send, flush]);

  // react to the phone going on/offline
  useEffect(() => {
    const goOnline = () => { setStatus('syncing'); void flush(); };
    const goOffline = () => setStatus('offline');
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [flush]);

  return { broadcast, status, queued };
}
