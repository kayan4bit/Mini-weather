/**
 * slippy.js — a tiny dependency-free slippy map on <canvas>: Web-Mercator tile
 * math, pan (mouse/touch), wheel zoom around the cursor, pinch zoom, keyboard
 * panning, a bounded tile cache with in-flight de-duplication, and two layers
 * (basemap + transparent overlay with cross-fade). No network calls beyond
 * tile images; no cookies, no referrer.
 */
export const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
export const x2lon = (x, z) => (x / 2 ** z) * 360 - 180;
export const y2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * (y / 2 ** z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

export class SlippyMap {
    /**
     * @param canvas HTMLCanvasElement
     * @param {{ center: [number, number], zoom?: number, minZoom?: number, maxZoom?: number, base?: (z: number, x: number, y: number) => string, overlay?: (z: number, x: number, y: number, frame: number) => (string | null), attribution?: string }} opts
     */
    constructor(canvas, opts) {
        this.c = canvas; this.g = canvas.getContext('2d');
        // separate basemap canvas so the page can style it (dark filter) without touching the overlay
        this.base = document.createElement('canvas'); this.base.className = 'slippy-base'; this.base.setAttribute('aria-hidden', 'true');
        canvas.parentElement?.insertBefore(this.base, canvas); this.bg = this.base.getContext('2d');
        this.o = { zoom: 4, minZoom: 2, maxZoom: 9, ...opts };
        this.zoom = Math.min(this.o.maxZoom, Math.max(this.o.minZoom, this.o.zoom));
        this.cx = lon2x(this.o.center[1], this.zoom); this.cy = lat2y(this.o.center[0], this.zoom); // center in tile units at current zoom
        this.frame = null; this.frameNext = null; this.blend = 0; this.overlayOpacity = 0.75;
        this.cache = new Map(); this.inflight = new Map(); this.maxCache = 220;
        this.marker = null; this.markers = [];
        this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement || canvas);
        this.resize(); this.bind();
    }
    resize() {
        const r = (this.c.parentElement || this.c).getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
        this.w = r.width; this.h = r.height; this.dpr = dpr;
        for (const cv of [this.c, this.base]) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
        this.draw();
    }
    /* ---------- tiles ---------- */
    tile(url) {
        if (!url) return null;
        let t = this.cache.get(url);
        if (t) { this.cache.delete(url); this.cache.set(url, t); return t; }
        if (this.inflight.has(url)) return null;
        const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
        t = { img, ok: false }; this.cache.set(url, t); this.inflight.set(url, url);
        img.onload = () => { t.ok = true; this.inflight.delete(url); this.trim(); this.draw(); };
        img.onerror = () => { this.cache.delete(url); this.inflight.delete(url); };
        img.src = url;
        return null;
    }
    trim() { while (this.cache.size > this.maxCache) { const k = this.cache.keys().next().value; this.cache.delete(k); } }
    clearTiles(prefix) { for (const k of [...this.cache.keys()]) if (!prefix || k.startsWith(prefix)) this.cache.delete(k); }
    /* ---------- drawing ---------- */
    draw() {
        const z = this.zoom, n = 2 ** z, W = this.w, H = this.h;
        const px = (x) => (x - this.cx) * 256 + W / 2, py = (y) => (y - this.cy) * 256 + H / 2;
        const x0 = Math.floor(this.cx - W / 512), x1 = Math.ceil(this.cx + W / 512), y0 = Math.max(0, Math.floor(this.cy - H / 512)), y1 = Math.min(n - 1, Math.ceil(this.cy + H / 512));
        const tiles = [];
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const wx = ((x % n) + n) % n; tiles.push([x, y, wx]); }
        // basemap canvas
        const bg = this.bg; bg.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); bg.fillStyle = '#0b1220'; bg.fillRect(0, 0, W, H);
        for (const [x, y, wx] of tiles) { const t = this.tile(this.o.base(z, wx, y)); if (t?.ok) bg.drawImage(t.img, Math.round(px(x)), Math.round(py(y)), 256, 256); else { bg.fillStyle = '#111a2c'; bg.fillRect(Math.round(px(x)), Math.round(py(y)), 256, 256); } }
        // overlay canvas (transparent)
        const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H);
        if (this.o.overlay) {
            const layers = this.frameNext ? [[this.frame, 1 - this.blend], [this.frameNext, this.blend]] : [[this.frame, 1]];
            for (const [frame, a] of layers) {
                if (!frame) continue; g.globalAlpha = this.overlayOpacity * a;
                for (const [x, y, wx] of tiles) { const url = this.o.overlay(z, wx, y, frame); const t = url && this.tile(url); if (t?.ok) g.drawImage(t.img, Math.round(px(x)), Math.round(py(y)), 256, 256); }
            }
            g.globalAlpha = 1;
        }
        for (const m of this.markers) this.drawMarker(m, px, py);
        if (this.marker) this.drawMarker({ ...this.marker, pulse: true }, px, py);
        this.o.onDraw?.(g, { px, py, z });
    }
    drawMarker(m, px, py) {
        const g = this.g, x = px(lon2x(m.lon, this.zoom)), y = py(lat2y(m.lat, this.zoom));
        g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fillStyle = m.color || '#22d3ee'; g.shadowColor = m.color || '#22d3ee'; g.shadowBlur = 12; g.fill(); g.shadowBlur = 0;
        g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fillStyle = '#05222a'; g.fill();
        if (m.pulse) { const r = 10 + 14 * ((performance.now() % 1600) / 1600); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.strokeStyle = m.color || '#22d3ee'; g.globalAlpha = 1 - (r - 10) / 14; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1; }
        if (m.label) { g.font = '600 11px Inter, system-ui, sans-serif'; const w = g.measureText(m.label).width; g.fillStyle = 'rgba(5,10,24,0.7)'; g.beginPath(); g.roundRect(x + 10, y - 9, w + 10, 18, 5); g.fill(); g.fillStyle = '#eef4ff'; g.fillText(m.label, x + 15, y + 4); }
    }
    /* ---------- view ---------- */
    center() { return { lat: y2lat(this.cy, this.zoom), lon: x2lon(this.cx, this.zoom), zoom: this.zoom }; }
    setCenter(lat, lon, zoom = this.zoom) { this.zoom = Math.min(this.o.maxZoom, Math.max(this.o.minZoom, zoom)); this.cx = lon2x(lon, this.zoom); this.cy = lat2y(lat, this.zoom); this.draw(); }
    setZoom(z, ax = this.w / 2, ay = this.h / 2) {
        z = Math.min(this.o.maxZoom, Math.max(this.o.minZoom, z)); if (z === this.zoom) return;
        const tx = this.cx + (ax - this.w / 2) / 256, ty = this.cy + (ay - this.h / 2) / 256; // tile coords under anchor
        const k = 2 ** (z - this.zoom);
        this.cx = tx * k - (ax - this.w / 2) / 256; this.cy = ty * k - (ay - this.h / 2) / 256; this.zoom = z; this.draw();
    }
    panBy(dxPx, dyPx) { this.cx -= dxPx / 256; this.cy -= dyPx / 256; const lim = 2 ** this.zoom; this.cy = Math.min(lim, Math.max(0, this.cy)); this.draw(); }
    /* ---------- input ---------- */
    bind() {
        const c = this.c; let down = false, lx = 0, ly = 0, pinch = 0, moved = 0;
        c.addEventListener('pointerdown', (e) => { down = true; lx = e.clientX; ly = e.clientY; moved = 0; c.setPointerCapture?.(e.pointerId); });
        c.addEventListener('pointermove', (e) => { if (!down) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy); this.panBy(dx, dy); });
        const up = (e) => { down = false; if (moved < 5) this.o.onClick?.(this.pixelToLatLon(e.offsetX, e.offsetY)); };
        c.addEventListener('pointerup', up); c.addEventListener('pointercancel', () => { down = false; });
        c.addEventListener('wheel', (e) => { e.preventDefault(); this.setZoom(this.zoom + (e.deltaY < 0 ? 1 : -1), e.offsetX, e.offsetY); }, { passive: false });
        c.addEventListener('touchmove', (e) => { if (e.touches.length === 2) { e.preventDefault(); const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); const r = c.getBoundingClientRect(); const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top; if (pinch) { const dz = Math.log2(d / pinch); if (Math.abs(dz) > 0.6) { this.setZoom(this.zoom + (dz > 0 ? 1 : -1), mx, my); pinch = d; } } else pinch = d; } }, { passive: false });
        c.addEventListener('touchend', () => { pinch = 0; });
        c.addEventListener('keydown', (e) => {
            const s = 60; let used = true;
            if (e.key === 'ArrowLeft') this.panBy(s, 0); else if (e.key === 'ArrowRight') this.panBy(-s, 0); else if (e.key === 'ArrowUp') this.panBy(0, s); else if (e.key === 'ArrowDown') this.panBy(0, -s);
            else if (e.key === '+' || e.key === '=') this.setZoom(this.zoom + 1); else if (e.key === '-' || e.key === '_') this.setZoom(this.zoom - 1); else used = false;
            if (used) { e.preventDefault(); this.o.onKeyboardNav?.(); }
        });
    }
    pixelToLatLon(x, y) { return { lat: y2lat(this.cy + (y - this.h / 2) / 256, this.zoom), lon: x2lon(this.cx + (x - this.w / 2) / 256, this.zoom) }; }
    setFrame(frame) { if (frame === this.frame) return; this.frameNext = frame; this.blend = 0; const from = performance.now(); const step = () => { this.blend = Math.min(1, (performance.now() - from) / 350); if (this.blend >= 1) { this.frame = frame; this.frameNext = null; } this.draw(); if (this.blend < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
    setMarker(lat, lon, label) { this.marker = lat == null ? null : { lat, lon, label }; this.draw(); }
    startPulse() { if (this.pulse) return; const loop = () => { if (this.marker) this.draw(); this.pulse = requestAnimationFrame(loop); }; this.pulse = requestAnimationFrame(loop); }
    stopPulse() { cancelAnimationFrame(this.pulse); this.pulse = 0; }
    destroy() { this.ro.disconnect(); this.stopPulse(); this.cache.clear(); this.base.remove(); }
}
