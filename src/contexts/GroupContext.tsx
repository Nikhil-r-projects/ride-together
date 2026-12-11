import React, { createContext, useContext, ReactNode } from 'react';
import { useGroupSession } from '@/hooks/useGroupSession';
import type { Group, Rider, Waypoint } from '@/types';

interface GroupContextValue {
  group: Group | null;
  riders: Rider[];
  currentRiderId: string | null;
  groupId: string | null;
  isLeader: boolean;
  syncStatus: 'online' | 'syncing' | 'offline';
  queuedPoints: number;
  loading: boolean;
  error: string | null;
  geolocation: {
    latitude: number | null;
    longitude: number | null;
    speed: number | null;
    heading: number | null;
    accuracy: number | null;
    error: string | null;
    loading: boolean;
    permissionState: PermissionState | null;
    altitude: number | null;
    timestamp: number | null;
    courseHeading: number | null;
    compassHeading: number | null;
    compassNeedsPermission: boolean;
    requestCompass: () => Promise<boolean>;
    retry: () => void;
  };
  joinGroup: (code: string) => Promise<{ groupId: string }>;
  createGroup: (name: string, isPublic?: boolean) => Promise<{ groupId: string; code: string }>;
  setDestination: (dest: { lat: number; lng: number; address: string } | null) => Promise<void>;
  addWaypoint: (wp: Omit<Waypoint, 'id'>) => Promise<void>;
  removeWaypoint: (id: string) => Promise<void>;
  replaceWaypoints: (stops: Omit<Waypoint, 'id'>[]) => Promise<void>;
  refetch: () => Promise<void>;
}

const GroupContext = createContext<GroupContextValue | null>(null);

interface GroupProviderProps {
  children: ReactNode;
  groupId?: string | null;
  groupCode?: string | null;
}

export function GroupProvider({ children, groupId = null, groupCode = null }: GroupProviderProps) {
  const session = useGroupSession({ groupId, groupCode });

  return (
    <GroupContext.Provider value={session}>
      {children}
    </GroupContext.Provider>
  );
}

export function useGroup() {
  const context = useContext(GroupContext);
  if (!context) {
    throw new Error('useGroup must be used within a GroupProvider');
  }
  return context;
}
