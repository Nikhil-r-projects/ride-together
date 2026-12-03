import { useEffect, useState } from "react";
import type { WeatherData } from "@/types";

// Open-Meteo: free, no API key. https://open-meteo.com/
function mapCode(code: number): WeatherData["condition"] {
  if (code === 0 || code === 1) return "clear";
  if (code === 2 || code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "rain"; // drizzle, rain, showers
}

export function useWeather(lat: number | null, lng: number | null) {
  const [weather, setWeather] = useState<WeatherData | null>(null);

  // Round so small GPS movements don't refetch
  const rLat = lat == null ? null : Math.round(lat * 10) / 10;
  const rLng = lng == null ? null : Math.round(lng * 10) / 10;

  useEffect(() => {
    if (rLat == null || rLng == null) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLng}` +
            `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m`
        );
        if (!res.ok) return;
        const data = await res.json();
        const c = data.current;
        if (!cancelled && c) {
          setWeather({
            temp: Math.round(c.temperature_2m),
            condition: mapCode(c.weather_code),
            humidity: Math.round(c.relative_humidity_2m),
            windSpeed: Math.round(c.wind_speed_10m),
            windDirection: Math.round(c.wind_direction_10m),
          });
        }
      } catch {
        /* offline — keep last value */
      }
    };

    load();
    const timer = setInterval(load, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [rLat, rLng]);

  return weather;
}
