/**
 * favorites.js — saved places + recent searches. Stored on-device only
 * (through storage.js, so only after consent). Nothing is synced anywhere.
 */
import { getItem, setItem } from './core/storage.js';
import { bus } from './core/store.js';

const KEY = 'favorites';
const RECENT = 'recents';
const MAX_RECENT = 6;
let list = read(KEY, []);
let recents = read(RECENT, []);

function read(k, d) { try { const v = JSON.parse(getItem(k) || 'null'); return Array.isArray(v) ? v : d; } catch { return d; } }
function save() { setItem(KEY, JSON.stringify(list)); setItem(RECENT, JSON.stringify(recents)); bus.emit('favorites', list); }
export const placeId = (p) => `${(+p.latitude).toFixed(2)},${(+p.longitude).toFixed(2)}`;

export function getFavorites() { return list.slice(); }
export function getRecents() { return recents.slice(); }
export function isFavorite(p) { const id = placeId(p); return list.some(f => placeId(f) === id); }
export function toggleFavorite(p) {
    const id = placeId(p);
    if (list.some(f => placeId(f) === id)) list = list.filter(f => placeId(f) !== id);
    else list.push({ ...p, id, addedAt: Date.now() });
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
export function setLastPlace(p) { setItem('last-place', JSON.stringify(p)); }
export function getLastPlace() { try { return JSON.parse(getItem('last-place') || 'null'); } catch { return null; } }
