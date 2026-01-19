import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useGeolocation } from './useGeolocation';
import { useRealtimeLocation } from './useRealtimeLocation';
import { useLocationBroadcast } from './useLocationBroadcast';
import type { Rider, Group, Waypoint } from '@/types';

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
    groupId,
    enabled: !!groupId && !!membership,
    onLocationUpdate: handleLocationUpdate
  });

  // Broadcast our location
  const { broadcast } = useLocationBroadcast({
    groupMembershipId: membership?.id || null,
    enabled: !!membership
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
  }, [geo.latitude, geo.longitude, geo.speed, geo.heading, membership, broadcast]);

  // Fetch group data
  const fetchGroupData = useCallback(async () => {
    if (!groupId && !groupCode) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Get current user's rider profile
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Not authenticated');
        setLoading(false);
        return;
      }

      // Get rider profile
      const { data: riderData, error: riderError } = await supabase
        .from('riders')
        .select('id')
        .eq('user_id', user.id)
        .single();

      if (riderError || !riderData) {
        setError('Rider profile not found');
        setLoading(false);
        return;
      }

      setCurrentRiderId(riderData.id);

      // Fetch group by ID or code
      let groupQuery = supabase.from('groups').select('*');
      if (groupId) {
        groupQuery = groupQuery.eq('id', groupId);
      } else if (groupCode) {
        groupQuery = groupQuery.eq('code', groupCode);
      }

      const { data: groupData, error: groupError } = await groupQuery.single();
      if (groupError || !groupData) {
        setError('Group not found');
        setLoading(false);
        return;
      }

      // Fetch membership
      const { data: membershipData } = await supabase
        .from('group_memberships')
        .select('*')
        .eq('group_id', groupData.id)
        .eq('rider_id', riderData.id)
        .single();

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
          const rider = member.riders as any;
          
          // Get latest GPS data for this member
          const { data: latestGps } = await supabase
            .from('gps_data')
            .select('*')
            .eq('group_membership_id', member.id)
            .order('recorded_at', { ascending: false })
            .limit(1)
            .single();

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
      setError('Failed to load group data');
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

  // Join group
  const joinGroup = useCallback(async (code: string) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      // Get rider profile
      const { data: riderData, error: riderError } = await supabase
        .from('riders')
        .select('id')
        .eq('user_id', user.id)
        .single();

      if (riderError || !riderData) throw new Error('Rider profile not found');

      // Find group by code
      const { data: groupData, error: groupError } = await supabase
        .from('groups')
        .select('id, is_public')
        .eq('code', code)
        .single();

      if (groupError || !groupData) throw new Error('Group not found');

      // Check if already a member
      const { data: existingMembership } = await supabase
        .from('group_memberships')
        .select('id')
        .eq('group_id', groupData.id)
        .eq('rider_id', riderData.id)
        .single();

      if (existingMembership) {
        return { groupId: groupData.id };
      }

      // Join the group
      const { error: joinError } = await supabase
        .from('group_memberships')
        .insert({
          group_id: groupData.id,
          rider_id: riderData.id,
          role: 'member'
        });

      if (joinError) throw joinError;

      return { groupId: groupData.id };
    } catch (err: any) {
      console.error('Error joining group:', err);
      throw err;
    }
  }, []);

  // Create group
  const createGroup = useCallback(async (name: string, isPublic: boolean = true) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      // Get rider profile
      const { data: riderData, error: riderError } = await supabase
        .from('riders')
        .select('id')
        .eq('user_id', user.id)
        .single();

      if (riderError || !riderData) throw new Error('Rider profile not found');

      // Generate unique code
      const code = Math.random().toString(36).substring(2, 8).toUpperCase();

      // Create group
      const { data: groupData, error: groupError } = await supabase
        .from('groups')
        .insert({
          name,
          code,
          owner_id: riderData.id,
          is_public: isPublic,
          status: 'waiting'
        })
        .select()
        .single();

      if (groupError) throw groupError;

      // Add creator as leader
      const { error: memberError } = await supabase
        .from('group_memberships')
        .insert({
          group_id: groupData.id,
          rider_id: riderData.id,
          role: 'leader'
        });

      if (memberError) throw memberError;

      return { groupId: groupData.id, code };
    } catch (err: any) {
      console.error('Error creating group:', err);
      throw err;
    }
  }, []);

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
    loading,
    error,
    geolocation: geo,
    joinGroup,
    createGroup,
    refetch: fetchGroupData
  };
}
