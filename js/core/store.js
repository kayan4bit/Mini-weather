/**
 * store.js — runtime application state + a tiny typed event bus.
 * Runtime data (weather, alerts, grid…) is ephemeral; persistence is handled
 * by cache.js. Views subscribe to topics and re-render when data changes.
 */
function createBus() {
    const topics = new Map();
    return {
        on(topic, fn) {
            if (!topics.has(topic)) topics.set(topic, new Set());
            topics.get(topic).add(fn);
            return () => topics.get(topic)?.delete(fn);
        },
        emit(topic, payload) {
            (topics.get(topic) || []).forEach(fn => { try { fn(payload); } catch (e) { console.error(`[bus] ${topic} handler failed`, e); } });
        },
    };
}

export const bus = createBus();

export const state = {
    location: null,          // { latitude, longitude, name, admin1, country, source: 'gps'|'search'|'favorite'|'example' }
    loading: false,          // a fetch is in flight
    error: null,             // null | 'down' | 'error'
    errors: [],              // per-provider error strings (shown in the source matrix)
    weather: null,           // canonical forecast bundle (see openmeteo.js)
    airQuality: null,
    history: null,           // last ~35 days (archive API)
    officialAlerts: [],      // NWS official alerts for the point
    advisories: [],          // forecast-derived advisories (not official)
    sources: [],             // source matrix rows
    spread: null,            // °C between warmest and coldest source
    primaryId: null,         // which source produced the bundle
    stale: false,            // cached data shown because every fetch failed
    offline: false,
    fetchedAt: null,
    grid: null,              // global sample grid for globe layers
    cities: null,            // city markers with live weather
    radar: null,             // RainViewer frames
    garden: null,            // last computed garden state
    online: navigator.onLine,
    view: 'home',
    power: 'full',           // 'full' | 'eco' — decorative motion & heavy effects
};

/** Update state fields and notify subscribers of each changed topic. */
export function setState(patch) {
    const changed = [];
    for (const [k, v] of Object.entries(patch)) {
        if (!Object.is(state[k], v)) { state[k] = v; changed.push(k); }
    }
    changed.forEach(k => bus.emit(k, state[k]));
    bus.emit('state', changed);
}
