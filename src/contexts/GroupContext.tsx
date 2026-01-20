import React, { createContext, useContext, ReactNode } from 'react';
import { useGroupSession } from '@/hooks/useGroupSession';
import type { Group, Rider } from '@/types';

interface GroupContextValue {
  group: Group | null;
  riders: Rider[];
  currentRiderId: string | null;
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
    retry: () => void;
  };
  joinGroup: (code: string) => Promise<{ groupId: string }>;
  createGroup: (name: string, isPublic?: boolean) => Promise<{ groupId: string; code: string }>;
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
