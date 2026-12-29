import { useEffect, useState } from 'react';
import { WeatherConfig } from '../config/portfolio';

export interface LiveWeatherState {
  tempC: number;
  feelsLikeC: number;
  condition: 'clear' | 'cloudy';
  hours: number;
  minutes: number;
  seconds: number;
  minutesOfDay: number;
  timeString: string;
}

function readZoneClock(timeZone: string) {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const hours = Number(parts.find((p) => p.type === 'hour')?.value ?? now.getHours());
    const minutes = Number(parts.find((p) => p.type === 'minute')?.value ?? now.getMinutes());
    const seconds = Number(parts.find((p) => p.type === 'second')?.value ?? now.getSeconds());
    return {
      hours,
      minutes,
      seconds,
      minutesOfDay: hours * 60 + minutes,
      timeString: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    };
  } catch {
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const seconds = now.getSeconds();
    return {
      hours,
      minutes,
      seconds,
      minutesOfDay: hours * 60 + minutes,
      timeString: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    };
  }
}

export function useWeather(weather: WeatherConfig): LiveWeatherState {
  const [clock, setClock] = useState(() => readZoneClock(weather.timeZone));
  const [tempC, setTempC] = useState(weather.fallbackTempC);
  const [feelsLikeC, setFeelsLikeC] = useState(weather.fallbackFeelsLikeC);
  const [condition, setCondition] = useState<'clear' | 'cloudy'>('cloudy');

  useEffect(() => {
    setTempC(weather.fallbackTempC);
    setFeelsLikeC(weather.fallbackFeelsLikeC);
    setClock(readZoneClock(weather.timeZone));
  }, [weather]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(readZoneClock(weather.timeZone)), 1000);
    return () => window.clearInterval(id);
  }, [weather.timeZone]);

  useEffect(() => {
    const controller = new AbortController();
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${weather.latitude}&longitude=${weather.longitude}&current=temperature_2m,apparent_temperature,weather_code`;
    fetch(url, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.current) return;
        const t = Math.round(d.current.temperature_2m);
        const f = Math.round(d.current.apparent_temperature);
        const wmo = Number(d.current.weather_code);
        if (!Number.isNaN(t)) setTempC(t);
        if (!Number.isNaN(f)) setFeelsLikeC(f);
        if (!Number.isNaN(wmo)) setCondition(wmo <= 1 ? 'clear' : 'cloudy');
      })
      .catch(() => {});
    return () => controller.abort();
  }, [weather.latitude, weather.longitude]);

  return { tempC, feelsLikeC, condition, ...clock };
}
