import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { ensureRider } from '@/lib/riderAuth';
import { useSettings } from '@/lib/settings';
import { createGroup as apiCreateGroup, joinGroup as apiJoinGroup } from '@/lib/groupApi';
import { useGeolocation } from './useGeolocation';
import { useRealtimeLocation } from './useRealtimeLocation';
import { useLocationBroadcast } from './useLocationBroadcast';
import type { Rider, Group, Waypoint } from '@/types';

interface RiderRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_online: boolean | null;
  battery_level: number | null;
}

interface GroupMembership {
  id: string;
  group_id: string;
  rider_id: string;
  role: string;
}

interface UseGroupSessionOptions {
  groupId: string | null;
  groupCode?: string | null;
}

export function useGroupSession({ groupId, groupCode }: UseGroupSessionOptions) {
  const [group, setGroup] = useState<Group | null>(null);
  const [riders, setRiders] = useState<Map<string, Rider>>(new Map());
  const [currentRiderId, setCurrentRiderId] = useState<string | null>(null);
  const [membership, setMembership] = useState<GroupMembership | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvedGroupId, setResolvedGroupId] = useState<string | null>(groupId);

  const geo = useGeolocation();

  // Subscribe to real-time location updates
  const handleLocationUpdate = useCallback((update: {
    rider_id: string;
    lat: number;
    lng: number;
    speed: number;
    heading: number;
    accuracy: number | null;
    recorded_at: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    is_online: boolean;
    battery_level: number;
  }) => {
    setRiders(prev => {
      const newMap = new Map(prev);
      const existingRider = newMap.get(update.rider_id);
      
      const updatedRider: Rider = {
        id: update.rider_id,
        name: update.display_name || update.username,
        avatar: update.avatar_url || undefined,
        location: {
          lat: update.lat,
          lng: update.lng,
          speed: update.speed,
          heading: update.heading,
          accuracy: update.accuracy || 0,
          timestamp: new Date(update.recorded_at).getTime()
        },
        stats: {
          eta: existingRider?.stats.eta || '--',
          distanceToDest: existingRider?.stats.distanceToDest || 0,
          isOnline: update.is_online,
          batteryLevel: update.battery_level
        },
        breadcrumbs: existingRider?.breadcrumbs || []
      };

      // Add to breadcrumbs (keep last 50 points)
      if (existingRider) {
        updatedRider.breadcrumbs = [
          ...existingRider.breadcrumbs.slice(-49),
          { lat: update.lat, lng: update.lng, timestamp: new Date(update.recorded_at).getTime() }
        ];
      }

      newMap.set(update.rider_id, updatedRider);
      return newMap;
    });
  }, []);

  useRealtimeLocation({
    groupId: resolvedGroupId,
    enabled: !!resolvedGroupId && !!membership,
    onLocationUpdate: handleLocationUpdate
  });

  // Broadcast our location
  const { settings } = useSettings();
  const { broadcast, status: syncStatus, queued: queuedPoints } = useLocationBroadcast({
    groupMembershipId: membership?.id || null,
    enabled: !!membership,
    intervalMs: settings.batterySaver ? 8000 : 3000,
  });

  // Broadcast location when geolocation updates
  useEffect(() => {
    if (geo.latitude && geo.longitude && membership) {
      broadcast({
        lat: geo.latitude,
        lng: geo.longitude,
        speed: geo.speed || 0,
        heading: geo.heading || 0,
        accuracy: geo.accuracy
      });
    }
  // heading is left out on purpose: compass updates many times a second
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.latitude, geo.longitude, geo.speed, membership, broadcast]);

  // Fetch group data
  const fetchGroupData = useCallback(async (silent: boolean = false) => {
    if (!groupId && !groupCode) {
      setLoading(false);
      return;
    }

    try {
      if (!silent) setLoading(true);
      setError(null);

      // Sign in (anonymously if needed) and get our rider profile
      const riderId = await ensureRider();
      const riderData = { id: riderId };
      setCurrentRiderId(riderId);

      // Opening a shared link with ?code=XXXX joins the ride automatically
      if (!groupId && groupCode) {
        await apiJoinGroup(groupCode);
      }

      // Fetch group by ID or code
      let groupQuery = supabase.from('groups').select('*');
      if (groupId) {
        groupQuery = groupQuery.eq('id', groupId);
      } else if (groupCode) {
        groupQuery = groupQuery.eq('code', groupCode);
      }

      const { data: groupData, error: groupError } = await groupQuery.maybeSingle();
      if (groupError || !groupData) {
        setError('Group not found');
        setLoading(false);
        return;
      }
      setResolvedGroupId(groupData.id);

      // Fetch membership
      const { data: membershipData } = await supabase
        .from('group_memberships')
        .select('*')
        .eq('group_id', groupData.id)
        .eq('rider_id', riderData.id)
        .maybeSingle();

      if (!membershipData) {
        setError('You are not a member of this ride');
        setLoading(false);
        return;
      }
      setMembership(membershipData);

      // Fetch all group members with their latest locations
      const { data: membersData } = await supabase
        .from('group_memberships')
        .select(`
          id,
          rider_id,
          role,
          riders!inner (
            id,
            username,
            display_name,
            avatar_url,
            is_online,
            battery_level
          )
        `)
        .eq('group_id', groupData.id);

      // Fetch waypoints
      const { data: waypointsData } = await supabase
        .from('waypoints')
        .select('*')
        .eq('group_id', groupData.id)
        .order('order_index');

      // Build riders map
      const ridersMap = new Map<string, Rider>();
      if (membersData) {
        for (const member of membersData) {
          const rider = member.riders as unknown as RiderRow;
          
          // Get latest GPS data for this member
          const { data: latestGps } = await supabase
            .from('gps_data')
            .select('*')
            .eq('group_membership_id', member.id)
            .order('recorded_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          ridersMap.set(rider.id, {
            id: rider.id,
            name: rider.display_name || rider.username,
            avatar: rider.avatar_url || undefined,
            location: latestGps ? {
              lat: latestGps.lat,
              lng: latestGps.lng,
              speed: latestGps.speed || 0,
              heading: latestGps.heading || 0,
              accuracy: latestGps.accuracy || 0,
              timestamp: new Date(latestGps.recorded_at).getTime()
            } : {
              lat: 0,
              lng: 0,
              speed: 0,
              heading: 0,
              accuracy: 0,
              timestamp: Date.now()
            },
            stats: {
              eta: '--',
              distanceToDest: 0,
              isOnline: rider.is_online,
              batteryLevel: rider.battery_level
            },
            breadcrumbs: []
          });
        }
      }

      setRiders(ridersMap);

      // Build group object
      const waypoints: Waypoint[] = (waypointsData || []).map(wp => ({
        id: wp.id,
        name: wp.name,
        lat: wp.lat,
        lng: wp.lng,
        type: wp.type as Waypoint['type'],
        distance: wp.distance || undefined,
        eta: wp.eta || undefined
      }));

      setGroup({
        id: groupData.id,
        name: groupData.name,
        code: groupData.code,
        leaderId: groupData.owner_id,
        destination: groupData.destination_lat && groupData.destination_lng ? {
          lat: groupData.destination_lat,
          lng: groupData.destination_lng,
          address: groupData.destination_address || ''
        } : null,
        speedLimit: groupData.speed_limit || 120,
        status: groupData.status as Group['status'],
        riders: Array.from(ridersMap.values()),
        createdAt: new Date(groupData.created_at).getTime(),
        waypoints
      });

      setLoading(false);
    } catch (err) {
      console.error('Error fetching group data:', err);
      setError(err instanceof Error ? err.message : 'Failed to load group data');
      setLoading(false);
    }
  }, [groupId, groupCode]);

  useEffect(() => {
    fetchGroupData();
  }, [fetchGroupData]);

  // Update rider online status
  const updateOnlineStatus = useCallback(async (isOnline: boolean) => {
    if (!currentRiderId) return;

    await supabase
      .from('riders')
      .update({ is_online: isOnline })
      .eq('id', currentRiderId);
  }, [currentRiderId]);

  // Set online when component mounts, offline when unmounts
  useEffect(() => {
    if (currentRiderId) {
      updateOnlineStatus(true);

      return () => {
        updateOnlineStatus(false);
      };
    }
  }, [currentRiderId, updateOnlineStatus]);

  // Refetch quietly (no loading spinner) when the group, its members or waypoints change
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silentRefetch = useCallback(() => {
    if (refetchTimer.current) clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(() => {
      void fetchGroupData(true);
    }, 400);
  }, [fetchGroupData]);

  useEffect(() => {
    if (!resolvedGroupId || !membership) return;
    const channel = supabase
      .channel(`group-meta-${resolvedGroupId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'groups', filter: `id=eq.${resolvedGroupId}` }, silentRefetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_memberships', filter: `group_id=eq.${resolvedGroupId}` }, silentRefetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'waypoints', filter: `group_id=eq.${resolvedGroupId}` }, silentRefetch)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    };
  }, [resolvedGroupId, membership, silentRefetch]);

  // Report battery level to the group when the browser supports it
  useEffect(() => {
    if (!currentRiderId) return;
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; addEventListener: (e: string, cb: () => void) => void; removeEventListener: (e: string, cb: () => void) => void }> };
    if (!nav.getBattery) return;
    let battery: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null;
    const report = () => {
      if (battery) {
        supabase.from('riders').update({ battery_level: Math.round(battery.level * 100) }).eq('id', currentRiderId).then(() => {});
      }
    };
    nav.getBattery().then(b => { battery = b; report(); b.addEventListener('levelchange', report); }).catch(() => {});
    return () => { battery?.removeEventListener('levelchange', report); };
  }, [currentRiderId]);

  const isLeader = !!membership && (membership.role === 'leader' || membership.role === 'admin');

  // Leader sets the shared destination for everyone
  const setDestination = useCallback(async (dest: { lat: number; lng: number; address: string } | null) => {
    if (!resolvedGroupId) return;
    const { error: updateError } = await supabase
      .from('groups')
      .update({
        destination_lat: dest?.lat ?? null,
        destination_lng: dest?.lng ?? null,
        destination_address: dest?.address ?? null,
      })
      .eq('id', resolvedGroupId);
    if (updateError) throw new Error(updateError.message);
    setGroup(prev => prev ? { ...prev, destination: dest } : prev);
  }, [resolvedGroupId]);

  const addWaypoint = useCallback(async (wp: Omit<Waypoint, 'id'>) => {
    if (!resolvedGroupId || !currentRiderId) return;
    const { error: insertError } = await supabase.from('waypoints').insert({
      group_id: resolvedGroupId,
      name: wp.name,
      lat: wp.lat,
      lng: wp.lng,
      type: wp.type,
      order_index: group?.waypoints?.length ?? 0,
      created_by: currentRiderId,
    });
    if (insertError) throw new Error(insertError.message);
    silentRefetch();
  }, [resolvedGroupId, currentRiderId, group?.waypoints?.length, silentRefetch]);

  const removeWaypoint = useCallback(async (id: string) => {
    const { error: deleteError } = await supabase.from('waypoints').delete().eq('id', id);
    if (deleteError) throw new Error(deleteError.message);
    setGroup(prev => prev ? { ...prev, waypoints: prev.waypoints?.filter(w => w.id !== id) } : prev);
  }, []);

  const joinGroup = useCallback((code: string) => apiJoinGroup(code), []);
  const createGroup = useCallback((name: string, isPublic: boolean = false) => apiCreateGroup(name, undefined, isPublic), []);

  // Convert riders map to array for compatibility
  const ridersArray = Array.from(riders.values());

  // Build group with updated riders
  const groupWithRiders: Group | null = group ? {
    ...group,
    riders: ridersArray
  } : null;

  return {
    group: groupWithRiders,
    riders: ridersArray,
    currentRiderId,
    membership,
    groupId: resolvedGroupId,
    isLeader,
    syncStatus,
    queuedPoints,
    loading,
    error,
    geolocation: geo,
    joinGroup,
    createGroup,
    setDestination,
    addWaypoint,
    removeWaypoint,
    refetch: () => fetchGroupData(true)
  };
}
