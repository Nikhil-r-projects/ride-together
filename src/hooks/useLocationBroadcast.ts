import { useCallback, useRef, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface LocationData {
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  accuracy: number | null;
  altitude?: number | null;
}

interface UseLocationBroadcastOptions {
  groupMembershipId: string | null;
  enabled?: boolean;
  intervalMs?: number;
}

export function useLocationBroadcast({
  groupMembershipId,
  enabled = true,
  intervalMs = 3000 // Broadcast every 3 seconds by default
}: UseLocationBroadcastOptions) {
  const lastBroadcastRef = useRef<number>(0);
  const pendingLocationRef = useRef<LocationData | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const broadcast = useCallback(async (location: LocationData) => {
    if (!groupMembershipId || !enabled) return;

    const now = Date.now();
    
    // Throttle broadcasts
    if (now - lastBroadcastRef.current < intervalMs) {
      pendingLocationRef.current = location;
      return;
    }

    lastBroadcastRef.current = now;
    pendingLocationRef.current = null;

    try {
      const { error } = await supabase
        .from('gps_data')
        .insert({
          group_membership_id: groupMembershipId,
          lat: location.lat,
          lng: location.lng,
          speed: location.speed,
          heading: location.heading,
          accuracy: location.accuracy,
          altitude: location.altitude || null
        });

      if (error) {
        console.error('Failed to broadcast location:', error);
      }
    } catch (err) {
      console.error('Location broadcast error:', err);
    }
  }, [groupMembershipId, enabled, intervalMs]);

  // Set up interval to flush pending locations
  useEffect(() => {
    if (!enabled || !groupMembershipId) return;

    intervalRef.current = setInterval(() => {
      if (pendingLocationRef.current) {
        broadcast(pendingLocationRef.current);
      }
    }, intervalMs);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [enabled, groupMembershipId, intervalMs, broadcast]);

  return { broadcast };
}
