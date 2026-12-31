/**
 * storage.js — the ONLY module that touches localStorage.
 * Privacy contract: nothing is written to disk until the user grants consent
 * ("Remember me on this device"). Before that, everything is memory-only.
 * The single exception is the consent record itself, so a "no" is remembered
 * for the session and never re-asked in an annoying loop.
 *
 * BloodyWeather uses NO cookies, NO IndexedDB, NO analytics storage.
 */
const CONSENT_KEY = 'mw6:consent';
const PREFIX = 'mw6:';
const memory = new Map();

function rawGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function rawSet(k, v) { try { localStorage.setItem(k, v); } catch { /* blocked, full or private mode */ } }
function rawRemove(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } }

/** 'granted' | 'denied' | 'ask' */
export function consentState() {
    const v = rawGet(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : 'ask';
}
export function grantConsent() { rawSet(CONSENT_KEY, 'granted'); }
export function denyConsent() { rawSet(CONSENT_KEY, 'denied'); eraseAll(); }
export const persisted = () => consentState() === 'granted';

export function getItem(key) {
    const k = PREFIX + key;
    if (persisted()) { const v = rawGet(k); if (v != null) return v; }
    return memory.has(k) ? memory.get(k) : null;
}
export function setItem(key, value) {
    const k = PREFIX + key;
    memory.set(k, String(value));
    if (persisted()) rawSet(k, String(value));
}
export function removeItem(key) {
    const k = PREFIX + key;
    memory.delete(k);
    rawRemove(k);
}

/** Remove every BloodyWeather key (but keep the consent answer). */
export function eraseAll() {
    memory.clear();
    try {
        const doomed = [];
        for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX) && k !== CONSENT_KEY) doomed.push(k); }
        doomed.forEach(k => rawRemove(k));
    } catch { /* ignore */ }
}
/** How much BloodyWeather data sits in localStorage right now (for the privacy panel). */
export function storageUsage() {
    let keys = 0, bytes = 0;
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(PREFIX) && k !== CONSENT_KEY) { keys++; bytes += k.length + (localStorage.getItem(k)?.length || 0); }
        }
    } catch { /* storage blocked */ }
    return { keys, bytes };
}
/** Remove every BloodyWeather key starting with `prefix` (memory + disk). */
export function removeByPrefix(prefix) {
    const p = PREFIX + prefix;
    for (const k of [...memory.keys()]) if (k.startsWith(p)) memory.delete(k);
    try {
        const doomed = [];
        for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(p)) doomed.push(k); }
        doomed.forEach(k => rawRemove(k));
    } catch { /* ignore */ }
}
/** Forget consent too — used by "Erase everything", after which the app asks again. */
export function eraseEverything() {
    eraseAll();
    rawRemove(CONSENT_KEY);
    // legacy versions
    ['mini-weather-v5', 'mw-favs', 'mw-last', 'mw-units'].forEach(k => rawRemove(k));
}
