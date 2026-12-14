import { Router } from 'express';
import { ok } from '../core.js';
import { limaDate, limaDay } from './legacy-input.js';

const routes = Router();
const weatherParams = new URLSearchParams({
  latitude: '-13.517', longitude: '-71.9785', timezone: 'America/Lima',
  current: 'temperature_2m,weather_code,is_day',
  daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
  temperature_unit: 'celsius', wind_speed_unit: 'kmh', forecast_days: '16',
});
const weatherCodes = new Set([0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]);
const numberIn = (value, min, max) => Number.isFinite(value) && value >= min && value <= max ? value : null;
const weatherCode = (value) => weatherCodes.has(value) ? value : null;
let weatherCache;
let fetching;

async function loadWeather() {
  if (weatherCache && Date.now() - weatherCache.time < 300000) return 'cached';
  if (!fetching) {
    fetching = (async () => {
      try {
        const response = await fetch('https://api.open-meteo.com/v1/forecast?' + weatherParams, {
          signal: AbortSignal.timeout(6500), redirect: 'error',
        });
        if (!response.ok) throw Error('Clima no disponible');
        const raw = await response.json();
        if (raw.timezone !== 'America/Lima' || raw.utc_offset_seconds !== -18000
          || numberIn(raw.latitude, -13.817, -13.217) === null || numberIn(raw.longitude, -72.279, -71.678) === null || raw.error) {
          throw Error('Ubicación meteorológica inesperada');
        }
        weatherCache = { raw, time: Date.now() };
        return 'fresh';
      } catch {
        return weatherCache && Date.now() - weatherCache.time < 600000 ? 'cached_fallback' : 'unavailable';
      } finally {
        fetching = undefined;
      }
    })();
  }
  return fetching;
}

function currentWeather(raw, now) {
  const value = raw.current;
  if (!value?.time) return null;
  let time;
  try {
    time = limaDate(value.time, 'Fecha meteorológica').getTime();
  } catch {
    return null;
  }
  if (time < now - 5400000 || time > now + 1200000) return null;
  const temperature = raw.current_units?.temperature_2m === '°C' ? numberIn(value.temperature_2m, -80, 60) : null;
  const code = raw.current_units?.weather_code === 'wmo code' ? weatherCode(value.weather_code) : null;
  return temperature === null && code === null ? null : {
    time: Math.floor(time / 1000), temperature, code, is_day: [0, 1].includes(value.is_day) ? value.is_day : null,
  };
}

function dailyWeather(raw) {
  const daily = raw.daily;
  const units = raw.daily_units;
  if (!Array.isArray(daily?.time) || !units) return {};
  const today = limaDay();
  const last = limaDay(new Date(Date.now() + 15 * 86400000));
  const result = {};
  daily.time.slice(0, 16).forEach((day, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today || day > last) return;
    let min = units.temperature_2m_min === '°C' ? numberIn(daily.temperature_2m_min?.[i], -80, 60) : null;
    let max = units.temperature_2m_max === '°C' ? numberIn(daily.temperature_2m_max?.[i], -80, 60) : null;
    if (min !== null && max !== null && min > max) min = max = null;
    result[day] = {
      min, max, code: units.weather_code === 'wmo code' ? weatherCode(daily.weather_code?.[i]) : null,
      rain: units.precipitation_probability_max === '%' ? numberIn(daily.precipitation_probability_max?.[i], 0, 100) : null,
      wind: units.wind_speed_10m_max === 'km/h' ? numberIn(daily.wind_speed_10m_max?.[i], 0, 400) : null,
    };
  });
  return result;
}

routes.get(['/weather', '/clima'], async (req, res) => {
  const status = await loadWeather();
  const now = Date.now();
  const common = { city: 'Cusco', timezone: 'America/Lima', source: 'Open-Meteo', status, server_now: Math.floor(now / 1000) };
  if (status === 'unavailable') {
    return ok(res, { ...common, ok: false, current: null, daily: {}, message: 'No pudimos consultar el clima de Cusco.' });
  }
  return ok(res, {
    ...common, ok: true, fetched_at: Math.floor(weatherCache.time / 1000),
    current: currentWeather(weatherCache.raw, now), daily: dailyWeather(weatherCache.raw),
  });
});

export default routes;
