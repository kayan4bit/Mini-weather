/**
 * charts.js — dependency-free SVG charts.
 * HourlyChart: temperature + feels-like lines, precipitation-probability bars,
 * weather icons on the axis, pointer/keyboard crosshair with a live readout,
 * and an accessible table fallback.
 * RangeBars: min→max temperature bars for multi-day lists.
 */
import { h, $, esc } from '../core/dom.js';
import { settings } from '../core/settings.js';
import { t } from '../core/i18n.js';
import { weatherIcon } from '../icons.js';
import { fmtClock, fmtTemp, tempValue, windParts, compassLabel } from '../core/format.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export class HourlyChart {
    /**
     * @param container element
     * @param hours  normalized hourly entries (location-local `time` strings)
     * @param {{ start?: number, count?: number, labelEvery?: number, title?: string, fromLabel?: string }} opts
     */
    constructor(container, hours, opts = {}) {
        this.c = container;
        this.hours = hours;
        this.opts = { labelEvery: 3, readout: true, ...opts };
        this.sel = -1;
        this.ro = new ResizeObserver(() => this.render());
        this.ro.observe(container);
        this.render();
    }
    slice() { const s = this.opts.start ?? 0; return this.hours.slice(s, s + (this.opts.count ?? 48)); }
    render() {
        const data = this.slice();
        if (!data.length) { this.c.innerHTML = `<div class="status">${esc(t('chart.nodata', 'No hourly data for this period'))}</div>`; return; }
        const W = Math.max(280, this.c.clientWidth || 600), H = this.opts.height ?? 210;
        const padL = 8, padR = 8, padT = 34, padB = 62;
        const iw = W - padL - padR, ih = H - padT - padB;
        const n = data.length;
        const temps = data.map(d => d.temp).filter(v => v != null);
        const tmin = Math.min(...temps, ...data.map(d => d.feels ?? d.temp ?? 999)) - 2, tmax = Math.max(...temps, ...data.map(d => d.feels ?? d.temp ?? -999)) + 2;
        const x = (i) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
        const y = (v) => padT + ih * (1 - (v - tmin) / (tmax - tmin));
        const yProb = (p) => padT + ih * (1 - (p / 100) * 0.45); // bars occupy bottom 45 % of plot
        this.scale = { tmin, tmax, y };

        const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'aria-label': t('chart.label', 'Hourly temperature and precipitation chart') });
        // grid
        const step = (tmax - tmin) > 24 ? 8 : 4;
        for (let g = Math.ceil(tmin / step) * step; g <= tmax; g += step) {
            svg.append(svgEl('line', { x1: padL, x2: W - padR, y1: y(g), y2: y(g), stroke: 'rgba(255,255,255,0.07)', 'stroke-dasharray': '2 4' }));
        }
        const linePath = (key) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[key] ?? d.temp).toFixed(1)}`).join('');
        const clip = `clip${Math.random().toString(36).slice(2, 8)}`;
        const defs = svgEl('defs');
        const cp = svgEl('clipPath', { id: clip }); cp.append(svgEl('rect', { x: padL, y: padT - 10, width: iw, height: ih + 10 })); defs.append(cp);
        const grad = svgEl('linearGradient', { id: 'g' + clip, x1: 0, x2: 0, y1: 0, y2: 1 });
        grad.append(svgEl('stop', { offset: '0%', 'stop-color': css('--accent'), 'stop-opacity': 0.35 }), svgEl('stop', { offset: '100%', 'stop-color': css('--accent'), 'stop-opacity': 0 }));
        defs.append(grad); svg.append(defs);
        // area under temp
        const area = svgEl('path', { d: `${linePath('temp')}L${x(n - 1)},${padT + ih}L${x(0)},${padT + ih}Z`, fill: `url(#g${clip})`, 'clip-path': `url(#${clip})` });
        svg.append(area);
        // precip bars
        const bw = Math.max(2, iw / n * 0.55);
        data.forEach((d, i) => { const p = d.precipProb ?? 0; if (p > 0) svg.append(svgEl('rect', { x: x(i) - bw / 2, y: yProb(p), width: bw, height: padT + ih - yProb(p), rx: bw / 2, fill: css('--chart-precip'), opacity: 0.75, class: 'bar' })); });
        // lines
        svg.append(svgEl('path', { d: linePath('feels'), fill: 'none', stroke: css('--chart-feels'), 'stroke-width': 1.5, 'stroke-dasharray': '4 4', opacity: 0.8 }));
        svg.append(svgEl('path', { d: linePath('temp'), fill: 'none', stroke: css('--accent'), 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
        // x labels + icons + temp labels
        const every = this.opts.labelEvery;
        data.forEach((d, i) => {
            if (i % every === 0 || i === n - 1) {
                const lbl = svgEl('text', { x: x(i), y: H - 44, 'text-anchor': 'middle', class: 'axis' }); lbl.textContent = fmtClock(d.time.slice(11, 16)); svg.append(lbl);
                const foreign = svgEl('foreignObject', { x: x(i) - 11, y: H - 40, width: 22, height: 22 }); foreign.innerHTML = weatherIcon(d.code, d.isDay, 'axis-icon'); svg.append(foreign);
            }
            if (i % every === 0) {
                const tv = svgEl('text', { x: x(i), y: y(d.temp) - 9, 'text-anchor': 'middle', class: 'tlabel' }); tv.textContent = fmtTemp(d.temp); svg.append(tv);
            }
            svg.append(svgEl('circle', { cx: x(i), cy: y(d.temp), r: 2.2, fill: css('--accent'), class: 'pt' }));
        });
        // crosshair
        this.cursor = svgEl('g', { class: 'cursor', opacity: 0 });
        this.vline = svgEl('line', { y1: padT - 10, y2: padT + ih, stroke: 'rgba(255,255,255,0.5)', 'stroke-dasharray': '3 3' });
        this.dotT = svgEl('circle', { r: 5, fill: css('--accent'), stroke: '#fff', 'stroke-width': 2 });
        this.dotF = svgEl('circle', { r: 4, fill: css('--chart-feels'), stroke: '#fff', 'stroke-width': 2 });
        this.cursor.append(this.vline, this.dotT, this.dotF);
        svg.append(this.cursor);
        const overlay = svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: 'transparent', class: 'hit', tabindex: 0, role: 'slider', 'aria-label': t('chart.slider', 'Hour selector — use left and right arrow keys'), 'aria-valuemin': 0, 'aria-valuemax': n - 1, 'aria-valuenow': -1, 'aria-valuetext': t('chart.noneSelected', 'No hour selected') });
        svg.append(overlay);
        this.overlay = overlay;
        this.c.innerHTML = '';
        if (this.opts.readout) { this.readout = h('div', { class: 'chart-readout', 'aria-live': 'polite' }); this.c.append(this.readout); }
        this.c.append(svg);
        this.svg = svg; this.xs = data.map((_, i) => x(i)); this.geom = { padT, ih };
        this.bind(overlay);
        if (this.sel >= 0) this.select(Math.min(this.sel, n - 1));
    }
    bind(overlay) {
        overlay.addEventListener('pointermove', (e) => { const r = this.svg.getBoundingClientRect(); const px = (e.clientX - r.left) * (this.svg.viewBox.baseVal.width / r.width); let best = 0, bd = 1e9; this.xs.forEach((v, i) => { const d = Math.abs(v - px); if (d < bd) { bd = d; best = i; } }); this.select(best); });
        overlay.addEventListener('pointerleave', () => this.select(-1));
        overlay.addEventListener('focus', () => this.select(this.sel < 0 ? this.slice().findIndex(d => d.time >= this.opts.nowIso) : this.sel));
        overlay.addEventListener('blur', () => this.select(-1));
        overlay.addEventListener('keydown', (e) => {
            const n = this.slice().length;
            if (e.key === 'ArrowRight') { e.preventDefault(); this.select(Math.min(n - 1, (this.sel < 0 ? -1 : this.sel) + 1)); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); this.select(Math.max(0, (this.sel < 0 ? n : this.sel) - 1)); }
            else if (e.key === 'Home') { e.preventDefault(); this.select(0); }
            else if (e.key === 'End') { e.preventDefault(); this.select(n - 1); }
        });
    }
    select(i) {
        this.sel = i;
        const data = this.slice();
        if (!this.cursor) return;
        if (i < 0 || !data[i]) {
            this.cursor.setAttribute('opacity', 0);
            this.overlay.setAttribute('aria-valuenow', -1);
            this.overlay.setAttribute('aria-valuetext', t('chart.noneSelected', 'No hour selected'));
            if (this.readout) this.readout.classList.remove('is-live');
            return;
        }
        const d = data[i];
        this.cursor.setAttribute('opacity', 1);
        this.vline.setAttribute('x1', this.xs[i]); this.vline.setAttribute('x2', this.xs[i]);
        const { y } = this.scale;
        this.dotT.setAttribute('cx', this.xs[i]); this.dotT.setAttribute('cy', y(d.temp));
        this.dotF.setAttribute('cx', this.xs[i]); this.dotF.setAttribute('cy', y(d.feels ?? d.temp));
        this.overlay.setAttribute('aria-valuenow', i);
        const w = windParts(d.wind ?? 0);
        const text = t('chart.readout', '{time} · {temp} · feels {feels} · {prob}% precipitation · wind {wind} {unit} {dir} · humidity {hum}%', { time: fmtClock(d.time.slice(11, 16)), temp: fmtTemp(d.temp), feels: fmtTemp(d.feels ?? d.temp), prob: d.precipProb ?? 0, wind: w.value, unit: w.unit, dir: compassLabel(d.windDir), hum: d.humidity ?? '—' });
        this.overlay.setAttribute('aria-valuetext', text);
        if (this.readout) { this.readout.textContent = text; this.readout.classList.add('is-live'); }
    }
    /** Accessible table fallback (rendered once by the caller inside <details>). */
    static table(hours, start = 0, count = 24) {
        const rows = hours.slice(start, start + count).map(d => `<tr><td>${esc(fmtClock(d.time.slice(11, 16)))}</td><td>${esc(d.description ?? '')}</td><td class="num">${fmtTemp(d.temp)}</td><td class="num">${d.precipProb != null ? d.precipProb + '%' : '—'}</td><td class="num">${esc(fmtTemp(d.feels ?? d.temp))}</td></tr>`).join('');
        return `<table class="data"><caption class="sr-only">${esc(t('chart.tableCaption', 'Hourly forecast table'))}</caption><thead><tr><th>${esc(t('w.hour', 'Hour'))}</th><th>${esc(t('w.conditions', 'Conditions'))}</th><th class="num">${esc(t('unit.temp', 'Temp'))}</th><th class="num">${esc(t('unit.precipChance', 'Precip chance'))}</th><th class="num">${esc(t('unit.feels', 'Feels'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
    destroy() { this.ro.disconnect(); this.c.innerHTML = ''; }
}

/** Temperature range bars for a list of days (relative to the whole list). */
export class RangeBars {
    static attach(listEl, days) {
        const mins = days.map(d => d.minTemp ?? 0), maxs = days.map(d => d.maxTemp ?? 0);
        const lo = Math.min(...mins), hi = Math.max(...maxs), span = Math.max(1, hi - lo);
        listEl.querySelectorAll('[data-range]').forEach(el => {
            const d = days[+el.dataset.range]; if (!d) return;
            const l = ((d.minTemp ?? lo) - lo) / span * 100, r = 100 - ((d.maxTemp ?? hi) - lo) / span * 100;
            el.style.setProperty('--l', l.toFixed(1) + '%'); el.style.setProperty('--r', r.toFixed(1) + '%');
            el.title = `${fmtTemp(d.minTemp)} – ${fmtTemp(d.maxTemp)}`;
        });
        listEl.style.setProperty('--unit', settings.get('tempUnit'));
    }
}

/** Simple sparkline (e.g. wind through the day). */
export function sparkline(values, { width = 120, height = 28, color = 'var(--accent)', fill = true } = {}) {
    const v = values.filter(x => x != null);
    if (v.length < 2) return '';
    const lo = Math.min(...v), hi = Math.max(...v), sp = Math.max(1e-6, hi - lo);
    const pts = values.map((x, i) => x == null ? null : [(i / (values.length - 1)) * width, height - ((x - lo) / sp) * (height - 4) - 2]).filter(Boolean);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
    return `<svg class="spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${fill ? `<path d="${d}L${width},${height}L0,${height}Z" fill="${color}" opacity="0.15"/>` : ''}<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
}
