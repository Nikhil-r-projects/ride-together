export interface Waypoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: 'fuel' | 'rest' | 'scenic' | 'custom';
  distance?: number;
  eta?: string;
}

export interface Rider {
  id: string;
  name: string;
  avatar?: string;
  /** Emergency info riders choose to share with their crew */
  bike?: string;
  bloodGroup?: string;
  emergencyName?: string;
  emergencyPhone?: string;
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
    fuelLevel?: number; // percentage
  };
  breadcrumbs: Array<{ lat: number; lng: number; timestamp: number }>;
  isSpeaking?: boolean;
  isMuted?: boolean;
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
  waypoints?: Waypoint[];
}

export interface Alert {
  id: string;
  type: 'sos' | 'wait_for_me' | 'speed_exceeded' | 'deviation' | 'fuel_low' | 'rest_suggestion';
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

export interface WeatherData {
  temp: number;
  condition: 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog';
  humidity: number;
  windSpeed: number;
  windDirection: number;
}

export interface NavigationPoint {
  lat: number;
  lng: number;
  name: string;
  address?: string;
  distance?: number;
  eta?: string;
}
