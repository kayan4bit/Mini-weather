/**
 * garden/render.js — procedural SVG for the Weather Garden. Each plant is drawn
 * from its growth value (0…1.15) and plant definition; nothing is downloaded.
 * Deterministic per cell so re-renders are stable.
 */
import { randSync as rand, hashStrSync as hashStr, stageOf } from '../blood.js';

const COLS = 12, ROWS = 5;

const W = 720, H = 300, PAD = 6;
export const CELL_W = (W - PAD * 2) / COLS, CELL_H = (H - PAD * 2) / ROWS;

/** One plant as SVG markup; (x, y) = top-left of its cell. */
export function plantSvg(plant, growth, r1, r2, x = 0, y = 0) {
    const g = Math.max(0, Math.min(1.2, growth));
    if (g < 0.04) return ''; // bare soil
    const stemH = 6 + g * 30, sway = (r1 - 0.5) * 6 * g, lean = (r2 - 0.5) * 10 * g;
    const id = plant.id + Math.floor(r1 * 1e4);
    const leaves = Math.min(5, Math.floor(g * 4));
    const bloom = growth >= 0.85;
    const sparkle = growth >= 1.15;
    let s = '';
    if (plant.id === 'mushroom') {
        const cap = 4 + g * 7;
        s += `<path d="M${-1.5} 0 L${-1.5} ${-stemH * 0.5} L${1.5} ${-stemH * 0.5} L${1.5} 0Z" fill="#e9d5ff"/><path d="M${-cap} ${-stemH * 0.5} Q0 ${-stemH * 0.5 - cap * 1.6} ${cap} ${-stemH * 0.5}Z" fill="${plant.flower}" opacity="0.95"/><circle cx="${-cap * 0.4}" cy="${-stemH * 0.5 - cap * 0.5}" r="1.2" fill="#fff" opacity="0.8"/>`;
    } else if (plant.id === 'cactus') {
        s += `<rect x="-4" y="${-stemH}" width="8" height="${stemH}" rx="4" fill="${plant.leaf}"/><rect x="-10" y="${-stemH * 0.7}" width="6" height="10" rx="3" fill="${plant.leaf}"/><rect x="4" y="${-stemH * 0.55}" width="6" height="8" rx="3" fill="${plant.leaf}"/>${bloom ? `<circle cx="0" cy="${-stemH - 2}" r="3.5" fill="${plant.flower}"/>` : ''}`;
    } else if (plant.id === 'wheat') {
        s += `<path d="M0 0 Q${sway * 0.3} ${-stemH * 0.6} ${lean * 0.5} ${-stemH}" stroke="${plant.leaf}" stroke-width="2" fill="none"/>`;
        for (let i = 0; i < 3 + leaves; i++) s += `<ellipse cx="${lean * 0.5 + (i % 2 ? 2 : -2)}" cy="${-stemH + i * 2.2}" rx="2.4" ry="1.3" fill="${plant.flower}" transform="rotate(${i % 2 ? 30 : -30} ${lean * 0.5} ${-stemH + i * 2.2})"/>`;
    } else {
        s += `<path d="M0 0 Q${sway} ${-stemH * 0.55} ${lean * 0.6} ${-stemH}" stroke="${plant.leaf}" stroke-width="${1.6 + g}" fill="none" stroke-linecap="round"/>`;
        for (let i = 0; i < leaves; i++) {
            const y = -stemH * (0.25 + i * 0.17), side = i % 2 ? 1 : -1, size = 3 + g * 4;
            s += `<ellipse cx="${side * size * 0.9 + lean * 0.3}" cy="${y}" rx="${size}" ry="${size * 0.45}" fill="${plant.leaf}" opacity="${0.95 - i * 0.1}" transform="rotate(${side * 28} ${side * size * 0.9 + lean * 0.3} ${y})"/>`;
        }
        if (bloom) {
            const R = 3 + g * 2.5, cx = lean * 0.6, cy = -stemH;
            for (let k = 0; k < 6; k++) s += `<ellipse cx="${cx}" cy="${cy - R}" rx="${R * 0.55}" ry="${R}" fill="${plant.flower}" transform="rotate(${k * 60} ${cx} ${cy})" opacity="0.95"/>`;
            s += `<circle cx="${cx}" cy="${cy}" r="${R * 0.6}" fill="#fde68a"/>`;
        }
        if (sparkle) s += `<g class="sparkle"><circle cx="${lean * 0.6 + 6}" cy="${-stemH - 8}" r="1.3" fill="#fff"/><circle cx="${lean * 0.6 - 7}" cy="${-stemH - 3}" r="1" fill="#fff"/><circle cx="${lean * 0.6 + 1}" cy="${-stemH - 12}" r="0.8" fill="#fff"/></g>`;
    }
    const delay = (-r2 * 6).toFixed(2);
    return `<g transform="translate(${(x + CELL_W / 2).toFixed(1)} ${(y + CELL_H - 4).toFixed(1)})"><g class="plant ${sparkle ? 'plant--sparkle' : ''} ${bloom ? 'plant--bloom' : ''}" style="animation-delay:${delay}s"><title>${plant.name}</title>${s}</g></g>`;
}

/** Full plot SVG. cells from buildGarden(); soilTint is a CSS colour for the ground. */
export function plotSvg(cells, { soilTint = '#1b2a3a', glow = 'rgba(34,211,238,0.25)' } = {}) {
    const seed = hashStr(cells.map(c => c.growth).join(','));
    const tiles = cells.map(c => {
        const x = PAD + c.col * CELL_W, y = PAD + c.row * CELL_H;
        const shade = 0.06 + ((c.col * 7 + c.row * 3) % 5) * 0.012;
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${CELL_W - 2}" height="${CELL_H - 2}" rx="4" fill="${soilTint}" fill-opacity="${(1 - shade).toFixed(3)}"/><path d="M${x + 6} ${y + CELL_H - 8} h${CELL_W - 14}" stroke="rgba(255,255,255,0.05)" stroke-width="1" stroke-dasharray="3 4"/>`;
    }).join('');
    const plants = cells.map(c => plantSvg(c.plant, c.growth, rand(seed, c.index + 3), rand(seed, c.index + 9), PAD + c.col * CELL_W, PAD + c.row * CELL_H)).join('');
    const rare = cells.filter(c => c.rare && c.stage > 0).map(c => { const x = PAD + c.col * CELL_W + CELL_W / 2, y = PAD + c.row * CELL_H + CELL_H / 2; return `<circle cx="${x}" cy="${y}" r="${CELL_W * 0.42}" fill="none" stroke="${glow}" stroke-width="1" stroke-dasharray="2 3"/>`; }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Garden plot: ${cells.filter(c => c.stage > 0).length} plants growing, ${cells.filter(c => c.rare && c.stage > 0).length} rare" preserveAspectRatio="xMidYMid meet">${tiles}${rare}${plants}</svg>`;
}

/** A single plant icon (used in the legend). */
export function plantIcon(plant, size = 22) { return `<svg viewBox="-20 -46 40 50" width="${size}" height="${size}" aria-hidden="true">${plantSvg(plant, 1.0, 0.5, 0.5, -CELL_W / 2, -CELL_H + 4)}</svg>`; }
export { stageOf };
