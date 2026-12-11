import { useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { RealtimeChannel } from '@supabase/supabase-js';

interface LocationUpdate {
  group_membership_id: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  accuracy: number | null;
  altitude: number | null;
  recorded_at: string;
  rider_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_online: boolean;
  battery_level: number;
}

interface UseRealtimeLocationOptions {
  groupId: string | null;
  enabled?: boolean;
  onLocationUpdate?: (update: LocationUpdate) => void;
}

export function useRealtimeLocation({
  groupId,
  enabled = true,
  onLocationUpdate
}: UseRealtimeLocationOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (!groupId || !enabled) return;

    // Subscribe to GPS data changes for this group
    const channel = supabase
      .channel(`group-locations-${groupId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'gps_data'
        },
        async (payload) => {
          // Fetch the full location data with rider info
          const { data, error } = await supabase
            .from('gps_data')
            .select(`
              *,
              group_memberships!inner (
                id,
                group_id,
                rider_id,
                riders!group_memberships_rider_id_fkey!inner (
                  id,
                  username,
                  display_name,
                  avatar_url,
                  is_online,
                  battery_level
                )
              )
            `)
            .eq('id', payload.new.id)
            .single();

          if (!error && data && onLocationUpdate) {
            const membership = data.group_memberships as unknown as {
              group_id: string;
              riders: {
                id: string;
                username: string;
                display_name: string | null;
                avatar_url: string | null;
                is_online: boolean | null;
                battery_level: number | null;
              };
            };
            const rider = membership.riders;
            
            // Only process if this is for our group
            if (membership.group_id === groupId) {
              onLocationUpdate({
                group_membership_id: data.group_membership_id,
                lat: data.lat,
                lng: data.lng,
                speed: data.speed || 0,
                heading: data.heading || 0,
                accuracy: data.accuracy,
                altitude: data.altitude,
                recorded_at: data.recorded_at,
                rider_id: rider.id,
                username: rider.username,
                display_name: rider.display_name,
                avatar_url: rider.avatar_url,
                is_online: rider.is_online,
                battery_level: rider.battery_level
              });
            }
          }
        }
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [groupId, enabled, onLocationUpdate]);

  return { channel: channelRef.current };
}
