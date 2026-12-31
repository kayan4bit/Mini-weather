/**
 * cache.js — response cache with per-key TTL. Small entries persist through
 * storage.js (so offline reloads work once consent was granted); large ones
 * (the global grid) stay in memory only. Entries: { t, v }.
 */
import { getItem, setItem, removeByPrefix } from '../core/storage.js';

const mem = new Map();
const MAX_MEM = 48;
const MAX_PERSIST = 1_500_000; // chars — keep localStorage well under quota
const MAX_AGE = 7 * 24 * 3600 * 1000; // older saved weather is dropped, not shown

export function cacheGet(key) {
    if (mem.has(key)) return mem.get(key);
    try {
        const raw = getItem('cache:' + key);
        if (raw) { const o = JSON.parse(raw); if (o && typeof o.t === 'number' && 'v' in o && Date.now() - o.t < MAX_AGE) return o; }
    } catch { /* corrupt → treat as miss */ }
    return null;
}

export function cacheSet(key, v, t = Date.now()) {
    const entry = { t, v };
    mem.set(key, entry);
    if (mem.size > MAX_MEM) mem.delete(mem.keys().next().value);
    const s = JSON.stringify(entry);
    if (s.length <= MAX_PERSIST) setItem('cache:' + key, s);
}

/** Value if younger than ttlMs, else null. ttlMs = Infinity → any age. */
export function fresh(key, ttlMs) {
    const e = cacheGet(key);
    return e && Date.now() - e.t < ttlMs ? e.v : null;
}

/** Drop every cached response — the in-memory map and the storage-layer copies. */
export function cacheClear() {
    mem.clear();
    removeByPrefix('cache:');
}
