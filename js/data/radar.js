/**
 * radar.js — RainViewer public radar tiles (key-free). Real Doppler composite
 * reflectivity, updated every ~10 minutes, with a short radar "nowcast".
 * Past frames = OBSERVED radar. Nowcast frames = RainViewer's short extrapolation.
 * Coverage is NOT global (parts of Africa/Asia/polar regions have no radar).
 */
import { cacheGet, cacheSet } from './cache.js';

const API = 'https://api.rainviewer.com/public/weather-maps.json';
const TTL = 4 * 60000;

export async function fetchRadar() {
    const c = cacheGet('radar');
    if (c && Date.now() - c.t < TTL) return c.v;
    let res;
    try { res = await fetch(API, { signal: AbortSignal.timeout(10000), credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { const err = new Error(e.name === 'TimeoutError' ? 'timeout' : 'network'); err.offline = true; throw err; }
    if (res.status === 429) { const e = new Error('rate-limited'); e.rateLimited = true; throw e; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = await res.json();
    const frames = [
        ...(d.radar?.past || []).map(f => ({ time: f.time * 1000, path: f.path, kind: 'past' })),
        ...(d.radar?.nowcast || []).map(f => ({ time: f.time * 1000, path: f.path, kind: 'nowcast' })),
    ].sort((a, b) => a.time - b.time);
    const out = { host: d.host, frames, generated: d.generated ? d.generated * 1000 : null, source: 'RainViewer', fetchedAt: Date.now() };
    if (frames.length) cacheSet('radar', out);
    return out;
}

/**
 * Tile URL. size 256 | 512, color: 2 universal blue, 3 TITAN, 4 TWC, 6 NEXRAD,
 * 8 dark sky. smooth=1 applies anti-aliasing, snow=1 draws snow as blue.
 */
export const radarTileUrl = (host, path, z, x, y, { size = 256, color = 2, smooth = 1, snow = 1 } = {}) =>
    `${host}${path}/${size}/${z}/${x}/${y}/${color}/${smooth}_${snow}.png`;

/** Position of a time between two frames (0..1) or null when outside. */
export function frameBlend(frames, timeMs) {
    if (!frames.length) return null;
    if (timeMs <= frames[0].time) return { a: frames[0], b: frames[0], t: 0 };
    for (let i = 1; i < frames.length; i++) {
        if (timeMs <= frames[i].time) return { a: frames[i - 1], b: frames[i], t: (timeMs - frames[i - 1].time) / (frames[i].time - frames[i - 1].time) };
    }
    return { a: frames[frames.length - 1], b: frames[frames.length - 1], t: 0 };
}
