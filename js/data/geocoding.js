/**
 * geocoding.js — place search + reverse geocoding, key-free, called directly
 * from the browser. Open-Meteo geocoding (GeoNames) for search; BigDataCloud's
 * client-side reverse endpoint for "where am I?".
 */
import { cacheGet, cacheSet } from './cache.js';
import { getLocale } from '../core/i18n.js';
import { geoPlaceBlood, geoSearchBlood, geoReverseBlood, geoIpBlood, shortCountryBlood } from '../blood.js';

const DAY = 24 * 3600 * 1000;

async function getJSON(url, timeout = 9000) {
    let res;
    try { res = await fetch(url, { signal: AbortSignal.timeout(timeout), credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { const err = new Error(e.name === 'TimeoutError' ? 'timeout' : 'network'); err.offline = true; throw err; }
    if (res.status === 429) { const e = new Error('rate-limited'); e.rateLimited = true; throw e; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

/** Normalise a geocoding result. The logic runs in Blood (blood/src/geo.blood). */
function fromBloodPlace(p) {
    return {
        id: p.id, name: p.name, admin1: p.admin1, country: p.country,
        countryCode: p.country_code || null, latitude: p.latitude, longitude: p.longitude,
        timezone: p.timezone || null, population: p.population, label: p.label,
    };
}

export function toPlace(r) {
    if (!r || typeof r !== 'object') return null;
    const lat = +r.latitude, lon = +r.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const out = geoPlaceBlood(JSON.stringify({
        name: String(r.name ?? ''), admin1: String(r.admin1 ?? ''), country: String(r.country ?? ''),
        country_code: String(r.country_code ?? ''), latitude: lat, longitude: lon,
        timezone: String(r.timezone ?? ''), population: Number(r.population) || 0,
    }));
    return out ? fromBloodPlace(JSON.parse(out)) : null;
}

export async function searchPlaces(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return [];
    const lang = getLocale();
    const key = `geo:${lang}:${q.toLowerCase()}`;
    const c = cacheGet(key);
    if (c && Date.now() - c.t < DAY) return c.v;
    const d = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=${lang}&format=json`);
    const out = JSON.parse(geoSearchBlood(JSON.stringify(d.results || []))).map(fromBloodPlace);
    cacheSet(key, out);
    return out;
}

/** Shorten official long country names for display (Blood: wx.geo.short_country). */
export const shortCountry = (name) => shortCountryBlood(name || '');

export function normalizeReverse(d) {
    if (!d || typeof d !== 'object') return null;
    const lat = +d.latitude, lon = +d.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const out = geoReverseBlood(JSON.stringify({
        city: String(d.city ?? ''), locality: String(d.locality ?? ''),
        principal_subdivision: String(d.principalSubdivision ?? ''), country_name: String(d.countryName ?? ''),
        country_code: String(d.countryCode ?? ''), latitude: lat, longitude: lon,
    }));
    if (!out) return null;
    const p = JSON.parse(out);
    return {
        name: p.name, admin1: p.admin1, country: p.country, countryCode: p.country_code || null,
        latitude: p.latitude, longitude: p.longitude, timezone: null, population: 0, source: 'gps', label: p.label,
    };
}

export async function reverseGeocode(lat, lon) {
    const key = `rev:${lat.toFixed(3)},${lon.toFixed(3)}`;
    const c = cacheGet(key);
    if (c && Date.now() - c.t < DAY) return c.v;
    const lang = getLocale();
    // Privacy: 3 decimals (≈110 m) is plenty for a city-level place name.
    const d = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${(+lat).toFixed(3)}&longitude=${(+lon).toFixed(3)}&localityLanguage=${lang}`);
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
    const raw = geoIpBlood(JSON.stringify({
        success: d.success !== false, city: String(d.city ?? ''), reg: String(d.region ?? ''),
        country: String(d.country ?? ''), country_code: String(d.country_code ?? ''),
        latitude: +d.latitude, longitude: +d.longitude,
    }));
    if (!raw) return null;
    const p = JSON.parse(raw);
    const out = {
        name: p.name, admin1: p.admin1, country: p.country, countryCode: p.country_code || null,
        latitude: p.latitude, longitude: p.longitude,
        timezone: null, population: 0, source: 'ip', approximate: true, label: p.label,
    };
    cacheSet(key, out);
    return out;
}
