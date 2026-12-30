/**
 * grid.js — pure math for the globe's weather layers (no DOM, no three.js).
 * Turns the sampled Open-Meteo grid into (a) a bilinear sampler and
 * (b) RGBA DataTextures for each layer, plus colormaps and legends.
 */
export const LAYERS = {
    temp:       { key: 'temp',       label: 'Temperature',    unit: '°C',  domain: [-35, 42], stops: [[0, '#1d4ed8'], [0.18, '#2563eb'], [0.33, '#22d3ee'], [0.48, '#34d399'], [0.62, '#fbbf24'], [0.8, '#fb923c'], [1, '#dc2626']] },
    precip:     { key: 'precip',     label: 'Precipitation',  unit: 'mm',  domain: [0, 12],   stops: [[0, '#67e8f9'], [0.25, '#22d3ee'], [0.55, '#3b82f6'], [1, '#8b5cf6']], alpha: 'sqrt' },
    wind:       { key: 'wind',       label: 'Wind speed',     unit: 'km/h', domain: [0, 100], stops: [[0, '#334155'], [0.2, '#22d3ee'], [0.45, '#34d399'], [0.7, '#fbbf24'], [1, '#fb7185']] },
    pressure:   { key: 'pressure',   label: 'Sea-level pressure', unit: 'hPa', domain: [960, 1055], stops: [[0, '#8b5cf6'], [0.35, '#38bdf8'], [0.5, '#0b1a3a'], [0.65, '#fbbf24'], [1, '#f97316']], isobars: true },
    humidity:   { key: 'humidity',   label: 'Humidity',       unit: '%',   domain: [0, 100], stops: [[0, '#1e293b'], [0.4, '#38bdf8'], [0.75, '#93c5fd'], [1, '#e0f2fe']], alpha: 'linear' },
    clouds:     { key: 'clouds',     label: 'Cloud cover',    unit: '%',   domain: [0, 100], stops: [[0, '#ffffff'], [1, '#ffffff']], alpha: 'linear' },
    visibility: { key: 'visibility', label: 'Visibility',     unit: 'km',  domain: [0, 40],  stops: [[0, '#f87171'], [0.2, '#fbbf24'], [0.45, '#34d399'], [0.8, '#0f2a4a'], [1, '#0f2a4a']], alpha: 'inv' },
};

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lerp = (a, b, t) => a + (b - a) * t;
/** 256×1 RGBA colormap from [[pos,'#hex'], …]. */
export function colormap(stops) {
    const out = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
        const x = i / 255;
        let k = 0; while (k < stops.length - 2 && stops[k + 1][0] < x) k++;
        const [p0, c0] = stops[k], [p1, c1] = stops[k + 1];
        const t = p1 === p0 ? 0 : Math.min(1, Math.max(0, (x - p0) / (p1 - p0)));
        const a = hex(c0), b = hex(c1);
        out[i * 4] = Math.round(lerp(a[0], b[0], t)); out[i * 4 + 1] = Math.round(lerp(a[1], b[1], t)); out[i * 4 + 2] = Math.round(lerp(a[2], b[2], t)); out[i * 4 + 3] = 255;
    }
    return out;
}

/** Precompute a regular-grid index from the sampled points.
 *  Open-Meteo snaps each coordinate to its model grid (−75 → −74.97 or −75.04),
 *  so points are first snapped to the nearest integer degree — the resolution
 *  BloodyWeather always requests at (15° or 30° steps). */
export function indexGrid(points) {
    const snap = (v) => Math.round(v);
    const byKey = new Map();
    for (const p of points) {
        const k = `${snap(p.lat)},${snap(p.lon)}`;
        const prev = byKey.get(k);
        if (!prev || pointScore(p) > pointScore(prev)) byKey.set(k, { ...p, lat: snap(p.lat), lon: snap(p.lon) });
    }
    const snapped = [...byKey.values()];
    const lats = [...new Set(snapped.map(p => p.lat))].sort((a, b) => a - b);
    const lons = [...new Set(snapped.map(p => p.lon))].sort((a, b) => a - b);
    const median = (arr) => { const d = arr.slice(1).map((v, i) => v - arr[i]).sort((a, b) => a - b); return d.length ? d[Math.floor(d.length / 2)] : 30; };
    const latStep = median(lats), lonStep = median(lons);
    const map = new Map(snapped.map(p => [`${p.lat},${p.lon}`, p]));
    return {
        lats, lons, latStep, lonStep, latMin: lats[0], latMax: lats[lats.length - 1], lonMin: lons[0], lonCount: lons.length,
        at: (la, lo) => map.get(`${la},${lo}`) || null,
    };
}
/** Prefer the point whose coordinates were closest to the requested grid. */
function pointScore(p) { return -Math.abs(p.lat - Math.round(p.lat)) - Math.abs(p.lon - Math.round(p.lon)); }

/** Bilinear sampler for one variable at a (fractional) time index. Missing neighbours → null. */
export function makeSampler(grid, key, timeIdx) {
    if (!grid?.points?.length) return () => null;
    const ix = indexGrid(grid.points);
    const t0 = Math.max(0, Math.min(grid.times.length - 1, Math.floor(timeIdx)));
    const t1 = Math.min(grid.times.length - 1, t0 + 1);
    const ft = timeIdx - t0;
    const val = (p, ti) => { const a = p?.values?.[key]; return a ? a[ti] : null; };
    const mixTime = (p) => { const a = val(p, t0), b = val(p, t1); if (a == null) return b == null ? null : a == null ? b : a; return b == null ? a : a + (b - a) * ft; };
    return (lat, lon) => {
        const la = Math.max(ix.latMin, Math.min(ix.latMax, lat));
        let lo = ((lon - ix.lonMin) % 360 + 360) % 360 + ix.lonMin;
        const fy = (la - ix.latMin) / ix.latStep;
        const fx = (lo - ix.lonMin) / ix.lonStep;
        const y0 = Math.min(ix.lats.length - 1, Math.floor(fy)), x0 = Math.floor(fx);
        const y1 = Math.min(ix.lats.length - 1, y0 + 1), ty = fy - y0, tx = fx - x0;
        const x1 = (x0 + 1) % ix.lonCount;
        const l0 = ix.lons[x0], l1 = ix.lons[x1];
        const p00 = ix.at(ix.lats[y0], l0), p10 = ix.at(ix.lats[y0], l1), p01 = ix.at(ix.lats[y1], l0), p11 = ix.at(ix.lats[y1], l1);
        const v00 = mixTime(p00), v10 = mixTime(p10), v01 = mixTime(p01), v11 = mixTime(p11);
        const vals = [v00, v10, v01, v11];
        if (vals.every(v => v == null)) return null;
        const cnt = vals.filter(v => v != null).length;
        // weighted average treating missing neighbours as zero-weight
        const w = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
        let s = 0, ws = 0;
        vals.forEach((v, i) => { if (v != null) { s += v * w[i]; ws += w[i]; } });
        return ws ? s / ws : null;
    };
}

/**
 * RGBA texture (width×height) for a layer at a time index.
 * R = normalised value, G = raw value (scaled into 0..255 by domain) for isobars, A = mask.
 * Poles fade out beyond the sampled band so nothing is invented there.
 */
export function buildLayerTexture(grid, timeIdx, layerKey, { width = 288, height = 144 } = {}) {
    const L = LAYERS[layerKey];
    const data = new Uint8Array(width * height * 4);
    if (!grid?.points?.length) return { data, width, height, min: L.domain[0], max: L.domain[1], empty: true };
    const ix = indexGrid(grid.points);
    const sample = makeSampler(grid, L.key, timeIdx);
    const [lo, hi] = L.domain;
    let min = Infinity, max = -Infinity;
    for (let j = 0; j < height; j++) {
        const lat = 90 - ((j + 0.5) / height) * 180;
        const a = lat > ix.latMax ? Math.max(0, 1 - (lat - ix.latMax) / (88 - ix.latMax)) : lat < ix.latMin ? Math.max(0, 1 - (ix.latMin - lat) / (88 + ix.latMin)) : 1;
        for (let i = 0; i < width; i++) {
            const lon = ((i + 0.5) / width) * 360 - 180;
            const v = sample(lat, lon);
            const o = (j * width + i) * 4;
            if (v == null) { data[o + 3] = 0; continue; }
            const n = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
            data[o] = Math.round(n * 255);
            data[o + 1] = Math.round(Math.min(1, Math.max(0, (v - lo) / (hi - lo))) * 255);
            data[o + 3] = Math.round(255 * a);
            if (v < min) min = v; if (v > max) max = v;
        }
    }
    return { data, width, height, min: min === Infinity ? lo : min, max: max === -Infinity ? hi : max, empty: false };
}

/** Points on the sampled grid whose weather code is "stormy" at this time — model forecast cells, not observations. */
export function stormCells(grid, timeIdx) {
    const out = [];
    if (!grid?.points?.length) return out;
    const t0 = Math.max(0, Math.min(grid.times.length - 1, Math.round(timeIdx)));
    for (const p of grid.points) { const c = p.values.code?.[t0]; if (c >= 95) out.push({ lat: p.lat, lon: p.lon, code: c, wind: p.values.wind?.[t0], precip: p.values.precip?.[t0] }); }
    return out;
}

/** Legend ticks [value, label] for a layer. */
export function legendTicks(layerKey) {
    const [lo, hi] = LAYERS[layerKey].domain;
    const n = 5;
    return Array.from({ length: n }, (_, i) => { const v = Math.round(lo + (hi - lo) * i / (n - 1)); return [v, `${v}`]; });
}
