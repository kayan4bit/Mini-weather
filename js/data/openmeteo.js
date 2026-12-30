/**
 * openmeteo.js — Open-Meteo key-free APIs (forecast, air quality, archive, grid).
 * All responses are normalised into one shape; canonical units are °C, km/h, mm, hPa, km.
 */
import { weatherDescription } from '../icons.js';
import { cacheGet, cacheSet } from './cache.js';
import { normalizeForecastText, normalizeWttr } from '../blood.js';

const UA = 'BloodyWeather/7.0 (open-source; github.com/kayan4bit/Mini-weather)';

/** fetch JSON with timeout + explicit error messages. */
export async function fetchJSON(url, { timeout = 12000, headers = {} } = {}) {
    let res;
    try {
        // privacy: never send cookies or the referring site to any data provider
        res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json', ...headers }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch (e) {
        const err = new Error(e.name === 'TimeoutError' ? 'timeout' : 'network');
        err.offline = true;
        throw err;
    }
    if (res.status === 429) { const err = new Error('rate-limited'); err.rateLimited = true; throw err; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

const HOURLY = 'temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day,pressure_msl';
const DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_sum,rain_sum,snowfall_sum,precipitation_hours,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant';
const CURRENT = 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m';

const num = (v) => (v == null || Number.isNaN(+v) ? null : +v);
/** Open-Meteo reports visibility in metres; the app's canonical unit is km. */
const km = (m) => (m == null ? null : +(m / 1000).toFixed(1));
const arr = (a) => (Array.isArray(a) ? a : []);

/** The forecast bundle is normalised by the Blood engine (blood/src/providers.blood);
 *  this module only builds the request and fetches the raw JSON text. */
/** Full forecast bundle: past 7 days + 16 days ahead. */
export async function fetchForecast(lat, lon, { pastDays = 7, forecastDays = 16 } = {}) {
    const params = new URLSearchParams({
        latitude: (+lat).toFixed(4), longitude: (+lon).toFixed(4),
        current: CURRENT, hourly: HOURLY, daily: DAILY,
        timezone: 'auto', past_days: String(pastDays), forecast_days: String(forecastDays),
    });
    // the raw text goes to the Blood engine (blood/wx.wasm), which does the
    // normalisation, null handling and astronomy; the JavaScript layer only
    // fetches and renders
    const text = await fetchText(`https://api.open-meteo.com/v1/forecast?${params}`, { timeout: 15000 });
    return normalizeForecastText(text, { lat: +lat, lon: +lon });
}

/** Fetch raw text with the same privacy posture as fetchJSON (no cookies, no referrer). */
async function fetchText(url, { timeout = 15000 } = {}) {
    let res;
    try {
        res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch (e) { const err = new Error(e.name === 'TimeoutError' ? 'timeout' : 'network'); err.offline = true; throw err; }
    if (res.status === 429) { const err = new Error('rate-limited'); err.rateLimited = true; throw err; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
}

/** Current conditions for many points in ONE request (Open-Meteo multi-location). */
export async function fetchMultiCurrent(points) {
    if (!points.length) return [];
    const params = new URLSearchParams({
        latitude: points.map(p => p.latitude ?? p.lat).map(v => (+v).toFixed(2)).join(','),
        longitude: points.map(p => p.longitude ?? p.lon).map(v => (+v).toFixed(2)).join(','),
        current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day,precipitation',
        timezone: 'auto',
    });
    const d = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${params}`, { timeout: 20000 });
    const list = Array.isArray(d) ? d : [d];
    return list.map((x, i) => ({
        latitude: +x.latitude, longitude: +x.longitude, utcOffsetSeconds: x.utc_offset_seconds || 0,
        temp: num(x.current?.temperature_2m), feels: num(x.current?.apparent_temperature), humidity: num(x.current?.relative_humidity_2m),
        code: num(x.current?.weather_code) ?? 0, wind: num(x.current?.wind_speed_10m), isDay: x.current?.is_day === 1,
        precip: num(x.current?.precipitation) ?? 0, time: x.current?.time,
    }));
}

/** Compact daily (and optionally current) for many places in ONE request — compare view and travel planner. */
export async function fetchMultiForecast(points, { current = false, days = 7, startDate = null, endDate = null, dailyVars = '' } = {}) {
    if (!points.length) return [];
    const daily = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max', ...dailyVars.split(',').filter(Boolean)].join(',');
    const params = new URLSearchParams({
        latitude: points.map(p => (+p.latitude).toFixed(3)).join(','), longitude: points.map(p => (+p.longitude).toFixed(3)).join(','),
        ...(current ? { current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' } : {}),
        daily, timezone: 'auto', ...(startDate && endDate ? { start_date: startDate, end_date: endDate } : { forecast_days: String(days) }),
    });
    const d = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${params}`, { timeout: 15000 });
    return (Array.isArray(d) ? d : [d]).map((x) => ({
        latitude: +x.latitude, longitude: +x.longitude,
        current: x.current ? { temp: num(x.current.temperature_2m), feels: num(x.current.apparent_temperature), humidity: num(x.current.relative_humidity_2m), code: num(x.current.weather_code) ?? 0, wind: num(x.current.wind_speed_10m), isDay: x.current.is_day === 1 } : null,
        daily: x.daily?.time?.length ? { time: x.daily.time, code: x.daily.weather_code || [], maxTemp: x.daily.temperature_2m_max || [], minTemp: x.daily.temperature_2m_min || [], precipProb: x.daily.precipitation_probability_max || [], windMax: x.daily.wind_speed_10m_max || [] } : null,
    }));
}

/** Hourly series for many points in one request — used for the globe's sampled layers. */
export async function fetchGrid(points, { hoursBack = 24, hoursAhead = 96, stepHours = 6 } = {}) {
    const params = new URLSearchParams({
        latitude: points.map(p => p[0]).map(v => (+v).toFixed(1)).join(','),
        longitude: points.map(p => p[1]).map(v => (+v).toFixed(1)).join(','),
        hourly: 'temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,relative_humidity_2m,pressure_msl,cloud_cover,visibility',
        past_hours: String(hoursBack), forecast_hours: String(hoursAhead), temporal_resolution: `hourly_${stepHours}`,
        timeformat: 'unixtime',
    });
    const d = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${params}`, { timeout: 30000 });
    const list = Array.isArray(d) ? d : [d];
    const times = arr(list[0]?.hourly?.time);
    const variables = ['temperature_2m', 'precipitation', 'weather_code', 'wind_speed_10m', 'wind_direction_10m', 'relative_humidity_2m', 'pressure_msl', 'cloud_cover', 'visibility'];
    const V = {
        temp: 'temperature_2m', precip: 'precipitation', code: 'weather_code', wind: 'wind_speed_10m', windDir: 'wind_direction_10m',
        humidity: 'relative_humidity_2m', pressure: 'pressure_msl', clouds: 'cloud_cover', visibility: 'visibility',
    };
    const data = list.map(x => {
        const point = { lat: +x.latitude, lon: +x.longitude, values: {} };
        for (const [key, vk] of Object.entries(V)) point.values[key] = arr(x.hourly?.[vk]).map(num);
        return point;
    });
    return { times: times.map(Number), stepHours, points: data, variables, fetchedAt: Date.now(), source: 'Open-Meteo' };
}

/** Current conditions from ONE named model (e.g. ecmwf_ifs025, gfs_seamless,
 *  icon_seamless, ukmo_seamless, jma_seamless) — powers the source matrix. */
export async function fetchModelCurrent(lat, lon, model) {
    const params = new URLSearchParams({ latitude: (+lat).toFixed(3), longitude: (+lon).toFixed(3), current: 'temperature_2m,weather_code,wind_speed_10m', models: model, timezone: 'auto' });
    const d = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${params}`, { timeout: 10000 });
    if (!d?.current) throw new Error('Malformed model response');
    return { temp: num(d.current.temperature_2m), code: num(d.current.weather_code), wind: num(d.current.wind_speed_10m), elevation: num(d.elevation), time: d.current.time };
}

export async function fetchAirQuality(lat, lon) {
    const params = new URLSearchParams({
        latitude: (+lat).toFixed(4), longitude: (+lon).toFixed(4),
        current: 'us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,uv_index', timezone: 'auto',
    });
    const d = await fetchJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`);
    const c = d.current || {};
    return {
        source: 'Open-Meteo Air Quality (CAMS)', fetchedAt: Date.now(), time: c.time,
        aqiUS: num(c.us_aqi), aqiEU: num(c.european_aqi), pm10: num(c.pm10), pm25: num(c.pm2_5), co: num(c.carbon_monoxide),
        no2: num(c.nitrogen_dioxide), so2: num(c.sulphur_dioxide), o3: num(c.ozone), dust: num(c.dust), uv: num(c.uv_index),
    };
}

/** Daily history from the archive API (observation-based reanalysis). */
export async function fetchArchiveDaily(lat, lon, startDate, endDate) {
    const params = new URLSearchParams({
        latitude: (+lat).toFixed(4), longitude: (+lon).toFixed(4), start_date: startDate, end_date: endDate,
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,snowfall_sum,sunshine_duration,wind_speed_10m_max',
        timezone: 'auto',
    });
    const d = await fetchJSON(`https://archive-api.open-meteo.com/v1/archive?${params}`);
    const day = d.daily || {};
    return arr(day.time).map((date, i) => ({
        date, code: num(arr(day.weather_code)[i]) ?? 0, maxTemp: num(arr(day.temperature_2m_max)[i]), minTemp: num(arr(day.temperature_2m_min)[i]),
        precip: num(arr(day.precipitation_sum)[i]) ?? 0, rain: num(arr(day.rain_sum)[i]) ?? 0, snow: num(arr(day.snowfall_sum)[i]) ?? 0,
        sunshineSec: num(arr(day.sunshine_duration)[i]), windMax: num(arr(day.wind_speed_10m_max)[i]),
        description: weatherDescription(num(arr(day.weather_code)[i]) ?? 0),
    }));
}

/** wttr.in fallback — the normaliser runs in the Blood engine (blood/src/wttr.blood). */
export async function fetchWttr(lat, lon) {
    const text = await fetchText(`https://wttr.in/${(+lat).toFixed(3)},${(+lon).toFixed(3)}?format=j1`, { timeout: 10000 });
    return normalizeWttr(text, +lat, +lon);
}

export { cacheGet, cacheSet };
