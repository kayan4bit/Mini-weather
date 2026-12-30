/**
 * format.js — units, location-aware time, feels-like science, solar position.
 * Computed in the Blood engine (blood/src/fmt.blood); this module is the thin
 * synchronous bridge plus the platform-only Intl helpers.
 */
import { settings } from './settings.js';
import { t } from './i18n.js';
import {
    tempValueBlood, fmtTempStr, fmtTempUStr, fmtTempRangeStr, windPartsBlood, precipPartsBlood,
    pressurePartsBlood, compassBlood, time12to24Blood, clockStrBlood, locWallBlood, locMinutesBlood,
    dayDiffBlood, windChillBlood, heatIndexBlood, feelsCausesBlood, sunTimesBlood, astroSync,
} from '../blood.js';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isF = () => settings.get('tempUnit') === 'F';

/* ---------------- units (Blood) ---------------- */
export function tempValue(c) { return tempValueBlood(c, isF()); }
export const tempUnit = () => (isF() ? '°F' : '°C');
export const fmtTemp = (c) => fmtTempStr(c, isF());
export const fmtTempU = (c) => fmtTempUStr(c, isF());
export const fmtTempRange = (lo, hi) => fmtTempRangeStr(lo, hi, isF());

export function windParts(kmh) {
    const u = settings.get('windUnit');
    return windPartsBlood(kmh, u === 'mph' ? 1 : u === 'ms' ? 2 : 0);
}
export const fmtWind = (kmh) => { const w = windParts(kmh ?? 0); return `${w.value} ${w.unit}`; };

export function precipParts(mm) { return precipPartsBlood(mm, settings.get('precipUnit') === 'in'); }
export function pressureParts(hpa) { return pressurePartsBlood(hpa, settings.get('pressureUnit') === 'inhg'); }
export const compassLabel = (deg) => compassBlood(deg ?? 0);

/* ---------------- time (location-aware; arithmetic in Blood) ---------------- */
/** Wall-clock "YYYY-MM-DDTHH:MM" at a place with the given UTC offset (seconds). */
export function locWallClock(offsetSec = 0, date = new Date()) { return locWallBlood(offsetSec, date.getTime()); }
export const locMinutesNow = (offsetSec = 0) => locMinutesBlood(offsetSec, Date.now());
export const hhmm = (s) => String(s ?? '').slice(11, 16);

/** Platform timezone offset for an IANA zone id (Intl is a browser API). */
export function tzOffsetSeconds(tzId, date = new Date()) {
    try {
        const dtf = new Intl.DateTimeFormat('en-GB', { timeZone: tzId, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const p = Object.fromEntries(dtf.formatToParts(date).map(x => [x.type, x.value]));
        return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - date.getTime()) / 1000);
    } catch { return null; }
}

/** Convert "06:12 AM" → "06:12"; invalid → null (Blood). */
export function time12to24(s) { return time12to24Blood(s); }

/** Format "HH:MM" (already location-local) per the user's 12/24h preference (Blood). */
export function fmtClock(hhmmStr) { return clockStrBlood(hhmmStr ?? '', settings.get('timeFormat') === '12'); }

/** Weekday label from an ISO date ("YYYY-MM-DD"), using today for Today/Tomorrow. */
export function dayLabel(iso, todayIso, locale) {
    if (iso === todayIso) return t('day.today', 'Today');
    if (dayDiffBlood(iso, todayIso) === 1) return t('day.tomorrow', 'Tomorrow');
    return new Date(iso + 'T12:00:00').toLocaleDateString(locale || undefined, { weekday: 'short' });
}
export function dateLabel(iso, locale) { return new Date(iso + 'T12:00:00').toLocaleDateString(locale || undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }
export const todayIso = (offsetSec = 0) => locWallClock(offsetSec).slice(0, 10);

/* ---------------- feels-like science (Blood) ---------------- */
/** Environment Canada wind chill (°C), valid for T ≤ 10 °C and wind > 4.8 km/h; else null. */
export function windChill(t, windKmh) { return windChillBlood(t, windKmh); }
/** Steadman heat index (°C) using the Rothfusz regression; valid for T ≥ 27 °C; else null. */
export function heatIndex(t, rh) { return heatIndexBlood(t, rh ?? 40); }
/** Explain why it feels different: returns the dominant causes with magnitudes. */
export function feelsLikeCauses(temp, feels, windKmh, humidity) {
    return feelsCausesBlood(temp, feels ?? temp, windKmh, humidity ?? 40);
}

/* ---------------- solar position (Blood) ---------------- */
/** Subsolar point {lat, lon} for a given Date. Verified against almanac values. */
export function subsolarPoint(date = new Date()) {
    const a = astroSync(date.getTime());
    return { lat: a.lat, lon: a.lon };
}

/** Sunrise/sunset for a local calendar date (or {polar:'day'|'night'} above the polar circles). */
export function sunTimes(lat, lon, isoDate, offsetSec) { return sunTimesBlood(lat, lon, isoDate, offsetSec); }

/** Moon phase from the known new moon of 2000-01-06 18:14 UTC. phase 0 = new, 0.5 = full. */
export function moonPhase(date = new Date()) {
    const a = astroSync(date.getTime());
    const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
    return { phase: a.phase, illum: a.illum, name: names[Math.round(a.nameIdx) % 8] };
}

export const round = (v, d = 0) => { const p = 10 ** d; return Math.round(v * p) / p; };
