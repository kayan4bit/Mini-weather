/**
 * geocoding.js — place search + reverse geocoding, key-free, called directly
 * from the browser. Open-Meteo geocoding (GeoNames) for search; BigDataCloud's
 * client-side reverse endpoint for "where am I?".
 */
import { cacheGet, cacheSet } from './cache.js';
import { getLocale } from '../core/i18n.js';

const DAY = 24 * 3600 * 1000;

async function getJSON(url, timeout = 9000) {
    let res;
    try { res = await fetch(url, { signal: AbortSignal.timeout(timeout), credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { const err = new Error(e.name === 'TimeoutError' ? 'timeout' : 'network'); err.offline = true; throw err; }
    if (res.status === 429) { const e = new Error('rate-limited'); e.rateLimited = true; throw e; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

/** Normalise a geocoding result. */
export function toPlace(r) {
    const lat = +r.latitude, lon = +r.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const name = r.name || 'Unknown place';
    const admin = r.admin1 && r.admin1.toLowerCase() !== name.toLowerCase() ? r.admin1 : '', country = r.country || '';
    return {
        id: `${lat.toFixed(2)},${lon.toFixed(2)}`, name, admin1: admin, country, countryCode: r.country_code || null,
        latitude: lat, longitude: lon, timezone: r.timezone || null, population: r.population || 0,
        label: [name, admin, country].filter(Boolean).join(', '),
    };
}

export async function searchPlaces(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return [];
    const lang = getLocale();
    const key = `geo:${lang}:${q.toLowerCase()}`;
    const c = cacheGet(key);
    if (c && Date.now() - c.t < DAY) return c.v;
    const d = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=${lang}&format=json`);
    const out = (d.results || []).map(toPlace).filter(Boolean);
    cacheSet(key, out);
    return out;
}

/** BigDataCloud returns official long names; shorten the well-known ones for display. */
export const SHORT_COUNTRY = {
    'United Kingdom of Great Britain and Northern Ireland': 'United Kingdom', 'United States of America': 'United States', 'Russian Federation': 'Russia',
    "People's Republic of China": 'China', 'Republic of Korea': 'South Korea', "Democratic People's Republic of Korea": 'North Korea', 'United Mexican States': 'Mexico',
    'Islamic Republic of Iran': 'Iran', 'Syrian Arab Republic': 'Syria', 'Viet Nam': 'Vietnam', "Lao People's Democratic Republic": 'Laos', 'Brunei Darussalam': 'Brunei',
    'Republic of Moldova': 'Moldova', 'Bolivia (Plurinational State of)': 'Bolivia', 'Venezuela (Bolivarian Republic of)': 'Venezuela', 'United Republic of Tanzania': 'Tanzania',
    'Myanmar (Burma)': 'Myanmar', 'Congo (Democratic Republic of the)': 'DR Congo', 'Congo (Republic of the)': 'Congo', 'Libyan Arab Jamahiriya': 'Libya',
    'Republic of the Sudan': 'Sudan', 'Micronesia (Federated States of)': 'Micronesia', 'Holy See (Vatican City State)': 'Vatican City', 'Republic of North Macedonia': 'North Macedonia',
    'Federative Republic of Brazil': 'Brazil', 'Republic of India': 'India', 'Republic of the Philippines': 'Philippines', 'Republic of South Africa': 'South Africa',
    'Commonwealth of Australia': 'Australia', 'French Republic': 'France', 'Kingdom of Spain': 'Spain', 'Italian Republic': 'Italy', 'Federated States of Micronesia': 'Micronesia',
};
export const shortCountry = (name) => SHORT_COUNTRY[name] || name || '';

export function normalizeReverse(d) {
    if (!d || typeof d !== 'object') return null;
    const name = d.city || d.locality || d.principalSubdivision || d.countryName;
    if (!name) return null;
    const country = shortCountry(d.countryName);
    return {
        name, admin1: d.principalSubdivision && d.principalSubdivision !== name ? d.principalSubdivision : '', country,
        countryCode: d.countryCode || null, latitude: +d.latitude, longitude: +d.longitude, timezone: null, population: 0, source: 'gps',
        label: [name, d.principalSubdivision && d.principalSubdivision !== name ? d.principalSubdivision : '', country].filter(Boolean).join(', '),
    };
}

export async function reverseGeocode(lat, lon) {
    const key = `rev:${lat.toFixed(3)},${lon.toFixed(3)}`;
    const c = cacheGet(key);
    if (c && Date.now() - c.t < DAY) return c.v;
    const lang = getLocale();
    const d = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${(+lat).toFixed(5)}&longitude=${(+lon).toFixed(5)}&localityLanguage=${lang}`);
    const out = normalizeReverse(d);
    if (out) cacheSet(key, out);
    return out;
}


/**
 * IP-based approximate location (ipwho.is — key-free, CORS-open). Used ONLY as
 * a fallback when GPS is denied or unavailable; the resolution is city-level
 * and honestly labelled `approximate`. No request is made until the user asks
 * to locate and GPS fails.
 */
export async function ipLocate() {
    const key = 'iploc';
    const c = cacheGet(key);
    if (c && Date.now() - c.t < DAY) return c.v;
    const d = await getJSON('https://ipwho.is/', 8000);
    if (!d || d.success === false || !Number.isFinite(+d.latitude) || !Number.isFinite(+d.longitude)) return null;
    const out = {
        name: d.city || 'Approximate location',
        admin1: d.region && d.region !== d.city ? d.region : '',
        country: d.country || '',
        countryCode: d.country_code || null,
        latitude: +d.latitude, longitude: +d.longitude,
        timezone: null, population: 0, source: 'ip', approximate: true,
        label: [d.city || 'Approximate location', d.region && d.region !== d.city ? d.region : '', d.country].filter(Boolean).join(', '),
    };
    cacheSet(key, out);
    return out;
}
