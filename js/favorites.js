/**
 * favorites.js — saved places + recent searches. Stored on-device only
 * (through storage.js, so only after consent). Nothing is synced anywhere.
 */
import { getItem, setItem } from './core/storage.js';
import { bus } from './core/store.js';

const KEY = 'favorites';
const RECENT = 'recents';
const MAX_RECENT = 6;
export const placeId = (p) => `${(+p.latitude).toFixed(2)},${(+p.longitude).toFixed(2)}`;
export const MAX_PLACES = 40;

/** Validate + trim one stored place so a hand-edited or corrupt store cannot break the app. */
function cleanPlace(p) {
    if (!p || typeof p !== 'object') return null;
    const lat = +p.latitude, lon = +p.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    const txt = (v, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
    return {
        ...p, id: placeId({ latitude: lat, longitude: lon }), name: txt(p.name) || 'Unknown place',
        admin1: txt(p.admin1), country: txt(p.country), timezone: txt(p.timezone, 48), latitude: lat, longitude: lon,
    };
}
function read(k, d) { try { const v = JSON.parse(getItem(k) || 'null'); return Array.isArray(v) ? v.map(cleanPlace).filter(Boolean).slice(0, MAX_PLACES) : d; } catch { return d; } }

let list = read(KEY, []);
let recents = read(RECENT, []);

function save() { setItem(KEY, JSON.stringify(list.slice(0, MAX_PLACES))); setItem(RECENT, JSON.stringify(recents)); bus.emit('favorites', list); }

export function getFavorites() { return list.slice(); }
export function getRecents() { return recents.slice(); }
export function isFavorite(p) { const id = placeId(p); return list.some(f => placeId(f) === id); }
export function toggleFavorite(p) {
    const id = placeId(p);
    if (list.some(f => placeId(f) === id)) list = list.filter(f => placeId(f) !== id);
    else { const c = cleanPlace(p); if (!c) return false; list.push({ ...c, id, addedAt: Date.now() }); }
    save();
    return list.some(f => placeId(f) === id);
}
export function removeFavorite(p) { const id = placeId(p); list = list.filter(f => placeId(f) !== id); save(); }
export function clearFavorites() { list = []; save(); }
export function pushRecent(p) {
    const id = placeId(p);
    recents = [{ name: p.name, admin1: p.admin1, country: p.country, latitude: p.latitude, longitude: p.longitude, timezone: p.timezone, id }, ...recents.filter(r => r.id !== id)].slice(0, MAX_RECENT);
    save();
}
export function clearRecents() { recents = []; save(); }
export function setLastPlace(p) { const c = cleanPlace(p); if (c) setItem('last-place', JSON.stringify(c)); }
export function getLastPlace() { try { return cleanPlace(JSON.parse(getItem('last-place') || 'null')); } catch { return null; } }
