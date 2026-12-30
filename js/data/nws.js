/**
 * nws.js — US National Weather Service (api.weather.gov). Key-free, CORS-open.
 * OFFICIAL government alerts — the only truly "official" warning feed here.
 * Coverage is limited to US territories; elsewhere the app shows clearly
 * labelled forecast-derived advisories instead. Data: public domain (NWS).
 *
 * The semantic normalisation (severity, headline/expires fallbacks, the
 * gridpoints interval expansion, °F conversion, sky→WMO codes) runs in the
 * Blood engine (blood/src/nws.blood). This file only fetches, caches, and
 * attaches the alert polygons (drawing data) by feature index.
 */
import { cacheGet, cacheSet } from './cache.js';
import { normalizeNws, normalizeNwsAlerts } from '../blood.js';
import { tzOffsetSeconds } from '../core/format.js';

const API = 'https://api.weather.gov';
const HEADERS = { Accept: 'application/geo+json' };
/** Rough bounding box where it is worth asking NWS (incl. AK, HI, PR, GU). */
export const inNwsArea = (lat, lon) => lat >= 5 && lat <= 75 && lon >= -180 && lon <= -64;

async function getJSON(url, timeout = 12000) {
    let res;
    try { res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: HEADERS, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { const err = new Error(e.name === 'TimeoutError' ? 'timeout' : 'network'); err.offline = true; throw err; }
    if (res.status === 429) { const err = new Error('rate-limited'); err.rateLimited = true; throw err; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

const round2 = (v) => (Array.isArray(v) ? v.map(round2) : typeof v === 'number' ? Math.round(v * 100) / 100 : v);

/** Official alerts for a point. Returns [] outside US coverage (no request is made). */
export async function fetchPointAlerts(lat, lon, { ttl = 5 * 60000 } = {}) {
    if (!inNwsArea(lat, lon)) return [];
    const key = `nws-point:${(+lat).toFixed(2)},${(+lon).toFixed(2)}`;
    const c = cacheGet(key);
    if (c && Date.now() - c.t < ttl) return c.v;
    const d = await getJSON(`${API}/alerts/active?point=${(+lat).toFixed(4)},${(+lon).toFixed(4)}`);
    const normalized = await normalizeNwsAlerts(JSON.stringify(d));
    const alerts = (d.features || []).map((f, i) => {
        const a = normalized[i];
        if (f.geometry) a.geometry = { type: f.geometry.type, coordinates: round2(f.geometry.coordinates) };
        return a;
    });
    cacheSet(key, alerts);
    return alerts;
}

/** All active alerts WITH polygons — used to draw warning areas on the globe. */
export async function fetchActiveAlerts({ ttl = 10 * 60000 } = {}) {
    const key = 'nws-active';
    const c = cacheGet(key);
    if (c && Date.now() - c.t < ttl) return c.v;
    const d = await getJSON(`${API}/alerts/active`);
    const normalized = await normalizeNwsAlerts(JSON.stringify(d));
    const alerts = (d.features || []).filter((f) => f.geometry).map((f, i) => {
        const a = normalized[i];
        if (f.geometry) a.geometry = { type: f.geometry.type, coordinates: round2(f.geometry.coordinates) };
        return a;
    });
    cacheSet(key, alerts); // large → memory only (cache.js skips persisting oversize entries)
    return alerts;
}

/** NWS /points → /gridpoints → canonical bundle. US-only last-resort fallback. */
export async function fetchNwsBundle(lat, lon) {
    const points = await getJSON(`${API}/points/${(+lat).toFixed(4)},${(+lon).toFixed(4)}`);
    const props = points.properties || {};
    const grid = props.gridData || (props.gridId && props.gridX != null && props.gridY != null ? `${API}/gridpoints/${props.gridId}/${props.gridX},${props.gridY}` : null);
    if (!grid) throw new Error('NWS: no grid');
    const g = await getJSON(grid, 20000);
    const tz = props.timeZone || 'UTC';
    const off = tzOffsetSeconds(tz) ?? 0; // IANA zone offset via the platform Intl API (the wasm has no tz database)
    return normalizeNws(JSON.stringify(g), JSON.stringify(points), +lat, +lon, off);
}
