/**
 * format.js — units, location-aware time, feels-like science, solar position.
 * Canonical units internally: °C, km/h, mm, hPa, km, metres.
 */
import { settings } from './settings.js';
import { t } from './i18n.js';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ---------------- units ---------------- */
export function tempValue(c) { return settings.get('tempUnit') === 'F' ? c * 9 / 5 + 32 : c; }
export const tempUnit = () => (settings.get('tempUnit') === 'F' ? '°F' : '°C');
export const fmtTemp = (c) => `${Math.round(tempValue(c))}°`;
export const fmtTempU = (c) => `${Math.round(tempValue(c))}${tempUnit()}`;
export const fmtTempRange = (lo, hi) => `${Math.round(tempValue(lo))}° / ${Math.round(tempValue(hi))}°`;

export function windParts(kmh) {
    const u = settings.get('windUnit');
    if (u === 'mph') return { value: Math.round(kmh * 0.621371), unit: 'mph' };
    if (u === 'ms') return { value: (kmh / 3.6).toFixed(1), unit: 'm/s' };
    return { value: Math.round(kmh), unit: 'km/h' };
}
export const fmtWind = (kmh) => { const w = windParts(kmh ?? 0); return `${w.value} ${w.unit}`; };

export function precipParts(mm) {
    return settings.get('precipUnit') === 'in'
        ? { value: (mm / 25.4).toFixed(2), unit: 'in' }
        : { value: (+mm).toFixed(1), unit: 'mm' };
}
export function pressureParts(hpa) {
    return settings.get('pressureUnit') === 'inhg'
        ? { value: (hpa * 0.02953).toFixed(2), unit: 'inHg' }
        : { value: Math.round(hpa), unit: 'hPa' };
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compassLabel = (deg) => COMPASS[Math.round((((deg ?? 0) % 360) + 360) % 360 / 22.5) % 16];

/* ---------------- time (location-aware) ---------------- */
/** Wall-clock "YYYY-MM-DDTHH:MM" at a place with the given UTC offset (seconds). */
export function locWallClock(offsetSec = 0, date = new Date()) {
    return new Date(date.getTime() + offsetSec * 1000).toISOString().slice(0, 16);
}
export const locMinutesNow = (offsetSec = 0) => { const s = locWallClock(offsetSec); return +s.slice(11, 13) * 60 + +s.slice(14, 16); };
export const hhmm = (s) => String(s ?? '').slice(11, 16);

export function tzOffsetSeconds(tzId, date = new Date()) {
    try {
        const dtf = new Intl.DateTimeFormat('en-GB', { timeZone: tzId, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const p = Object.fromEntries(dtf.formatToParts(date).map(x => [x.type, x.value]));
        return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - date.getTime()) / 1000);
    } catch { return null; }
}

/** Convert "06:12 AM" → "06:12"; invalid → null. */
export function time12to24(s) {
    const m = String(s ?? '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!m) return null;
    let h = +m[1];
    if (/PM/i.test(m[3] || '') && h < 12) h += 12;
    if (/AM/i.test(m[3] || '') && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** Format "HH:MM" (already location-local) per the user's 12/24h preference. */
export function fmtClock(hhmmStr) {
    const m = String(hhmmStr ?? '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return hhmmStr ?? '';
    let h = +m[1];
    if (settings.get('timeFormat') === '12') {
        const suffix = h < 12 ? 'AM' : 'PM';
        h = h % 12 || 12;
        return `${h}:${m[2]} ${suffix}`;
    }
    return `${String(h).padStart(2, '0')}:${m[2]}`;
}
/** Weekday label from an ISO date ("YYYY-MM-DD"), using today for Today/Tomorrow. */
export function dayLabel(iso, todayIso, locale) {
    if (iso === todayIso) return t('day.today', 'Today');
    const tomorrow = new Date(todayIso + 'T12:00:00'); tomorrow.setDate(tomorrow.getDate() + 1);
    if (iso === tomorrow.toISOString().slice(0, 10)) return t('day.tomorrow', 'Tomorrow');
    return new Date(iso + 'T12:00:00').toLocaleDateString(locale || undefined, { weekday: 'short' });
}
export function dateLabel(iso, locale) { return new Date(iso + 'T12:00:00').toLocaleDateString(locale || undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }
export const todayIso = (offsetSec = 0) => locWallClock(offsetSec).slice(0, 10);


/* ---------------- feels-like science ---------------- */
/** Environment Canada wind chill (°C), valid for T ≤ 10 °C and wind > 4.8 km/h; else null. */
export function windChill(t, windKmh) {
    if (t > 10 || windKmh <= 4.8) return null;
    const v = Math.pow(windKmh, 0.16);
    return +(13.12 + 0.6215 * t - 11.37 * v + 0.3965 * t * v).toFixed(1);
}
/** Steadman heat index (°C) using the Rothfusz regression; valid for T ≥ 27 °C; else null. */
export function heatIndex(t, rh) {
    if (t < 27) return null;
    const T = t * 9 / 5 + 32, R = rh ?? 40;
    let hi = -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 0.00683783 * T * T - 0.05481717 * R * R + 0.00122874 * T * T * R + 0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
    if (R < 13 && T >= 80 && T <= 112) hi -= ((13 - R) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    else if (R > 85 && T >= 80 && T <= 87) hi += ((R - 85) / 10) * ((87 - T) / 5);
    return +((hi - 32) * 5 / 9).toFixed(1);
}
/** Explain why it feels different: returns the dominant causes with magnitudes. */
export function feelsLikeCauses(temp, feels, windKmh, humidity) {
    const causes = [];
    const wc = windChill(temp, windKmh);
    const hi = heatIndex(temp, humidity);
    if (wc != null && temp - wc > 1) causes.push({ type: 'wind', delta: +(temp - wc).toFixed(1) });
    if (hi != null && hi - temp > 1) causes.push({ type: 'humid', delta: +(hi - temp).toFixed(1) });
    if (!causes.length && Math.abs(temp - (feels ?? temp)) >= 2) {
        causes.push({ type: (feels ?? temp) < temp ? 'wind' : 'humid', delta: Math.abs((feels ?? temp) - temp) });
    }
    return causes;
}

/* ---------------- solar position (for day/night terminator) ---------------- */
/** Subsolar point {lat, lon} for a given Date: lon = solar right ascension − GMST.
 *  Verified against almanac equation-of-time values (Nov 3, Feb 11, Dec 30, Jun 13). */
export function subsolarPoint(date = new Date()) {
    const rad = Math.PI / 180;
    const n = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000; // days since J2000
    const gmst = (((280.46061837 + 360.98564736629 * n) % 360) + 360) % 360;
    const M = (((357.528 + 0.9856003 * n) % 360)) * rad;                // mean anomaly
    const Lc = (280.460 + 0.9856474 * n) % 360;                         // mean longitude (deg)
    const lambda = (Lc + 1.915 * Math.sin(M) + 0.020 * Math.sin(2 * M)) * rad; // ecliptic longitude
    const eps = (23.439 - 0.0000004 * n) * rad;                         // obliquity
    const ra = ((Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / rad) + 360) % 360;
    const lon = ((ra - gmst + 540) % 360) - 180;
    return { lat: Math.asin(Math.sin(eps) * Math.sin(lambda)) / rad, lon };
}

/** Sunrise/sunset for a local calendar date (subsolar point + standard −0.833°
 *  refraction). Returns { sunrise:'HH:MM', sunset:'HH:MM' } in the location's
 *  wall clock, or { polar:'day'|'night' } above the polar circles. ±3 minutes. */
export function sunTimes(lat, lon, isoDate, offsetSec) {
    const noon = new Date(`${isoDate}T12:00:00Z`);
    const ss = subsolarPoint(noon);
    const rad = Math.PI / 180;
    const solarNoonMin = 720 - (lon - ss.lon) * 4;                       // minutes UTC (sun moves west 15°/h)
    const sinH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(ss.lat * rad)) / (Math.cos(lat * rad) * Math.cos(ss.lat * rad));
    if (sinH < -1) return { polar: 'day' };
    if (sinH > 1) return { polar: 'night' };
    const H = Math.acos(sinH) / rad * 4;                                // minutes of hour angle
    const toLocal = (m) => { let x = Math.round(m + offsetSec / 60) % 1440; if (x < 0) x += 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
    return { sunrise: toLocal(solarNoonMin - H), sunset: toLocal(solarNoonMin + H) };
}

/** Moon phase from the known new moon of 2000-01-06 18:14 UTC. phase 0 = new, 0.5 = full. */
export function moonPhase(date = new Date()) {
    const synodic = 29.530588853;
    const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
    const phase = (((days % synodic) + synodic) % synodic) / synodic;
    const illum = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
    const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
    return { phase, illum, name: names[Math.round(phase * 8) % 8] };
}

export const round = (v, d = 0) => { const p = 10 ** d; return Math.round(v * p) / p; };
