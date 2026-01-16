export interface Rider {
  id: string;
  name: string;
  avatar?: string;
  location: {
    lat: number;
    lng: number;
    speed: number; // km/h
    heading: number; // degrees
    accuracy: number;
    timestamp: number;
  };
  stats: {
    eta: string;
    distanceToDest: number; // km
    isOnline: boolean;
    batteryLevel: number;
  };
  breadcrumbs: Array<{ lat: number; lng: number; timestamp: number }>;
}

export interface Group {
  id: string;
  name: string;
  code: string;
  leaderId: string;
  destination: {
    lat: number;
    lng: number;
    address: string;
  } | null;
  speedLimit: number; // km/h
  status: 'waiting' | 'active' | 'completed';
  riders: Rider[];
  createdAt: number;
}

export interface Alert {
  id: string;
  type: 'sos' | 'wait_for_me' | 'speed_exceeded' | 'deviation';
  riderId: string;
  riderName: string;
  message: string;
  location: { lat: number; lng: number };
  timestamp: number;
  acknowledged: boolean;
}

export interface MapViewport {
  center: { lat: number; lng: number };
  zoom: number;
  followMode: boolean;
}
