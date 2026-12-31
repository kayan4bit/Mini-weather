/**
 * settings.js — user preferences (schema-driven, validated).
 * Persistence goes through storage.js, so nothing is written to disk until
 * the user grants storage consent; until then values live in memory only.
 * Unknown keys are dropped and invalid values fall back to defaults, so a
 * corrupt or hand-edited store can never break the app.
 */
import { getItem, setItem } from './storage.js';

const KEY = 'settings';

export const SCHEMA = {
    /* appearance */
    theme:           { def: 'dark', enum: ['dark', 'light', 'auto'] },
    accent:          { def: 'blood', enum: ['blood', 'rose', 'violet', 'azure', 'emerald', 'amber', 'mono'] },
    fontSize:        { def: 'medium', enum: ['small', 'medium', 'large'] },
    highContrast:    { def: false, type: 'bool' },
    glass:           { def: true, type: 'bool' },              // translucent blur layers
    /* units & formatting */
    tempUnit:        { def: 'C', enum: ['C', 'F'] },
    windUnit:        { def: 'kmh', enum: ['kmh', 'mph', 'ms'] },
    precipUnit:      { def: 'mm', enum: ['mm', 'in'] },
    pressureUnit:    { def: 'hpa', enum: ['hpa', 'inhg'] },
    timeFormat:      { def: '24', enum: ['12', '24'] },
    locale:          { def: 'auto', enum: ['auto', 'en', 'es', 'fr', 'de', 'hi'] },
    /* data */
    refreshMinutes:  { def: 10, type: 'int', min: 0, max: 120 },
    gridDensity:     { def: 'high', enum: ['eco', 'high'] },    // globe sample grid size
    crossCheck:      { def: true, type: 'bool' },               // query ECMWF + MET Norway for the source matrix
    /* globe / map */
    globeAutoRotate: { def: true, type: 'bool' },
    globeLayer:      { def: 'temp', enum: ['temp', 'precip', 'wind', 'pressure', 'humidity', 'clouds', 'visibility'] },
    windParticles:   { def: true, type: 'bool' },
    /* power & motion (ported from Ghost Weather's eco mode) */
    powerMode:       { def: 'auto', enum: ['auto', 'eco', 'full'] },
    /* privacy */
    ipFallback:      { def: false, type: 'bool' },              // ask ipwho.is for a city-level location when GPS fails (opt-in)
    /* features */
    showInsights:    { def: true, type: 'bool' },
    showAlerts:      { def: true, type: 'bool' },
    notifyEnabled:   { def: false, type: 'bool' },
    notifyChange:    { def: true, type: 'bool' },               // significant forecast-change notifications
    notifySevere:    { def: true, type: 'bool' },
    /* sound */
    soundscapes:     { def: false, type: 'bool' },
    soundVolume:     { def: 0.5, type: 'float', min: 0, max: 1 },
    uiSfx:           { def: true, type: 'bool' },
    /* dashboard */
    widgetOrder:     { def: null, type: 'any' },               // null = default order
    hiddenWidgets:   { def: [], type: 'stringList' },
    /* optional "bring your own" AI endpoint — stays on this device only */
    aiEndpoint:      { def: '', type: 'string', max: 200 },
    aiKey:           { def: '', type: 'string', max: 200 },
    aiModel:         { def: '', type: 'string', max: 100 },
};

function coerce(def, spec, value) {
    if (spec.enum) return spec.enum.includes(value) ? value : def;
    switch (spec.type) {
        case 'bool': return typeof value === 'boolean' ? value : def;
        case 'int': { const n = parseInt(value, 10); return Number.isFinite(n) ? Math.min(spec.max ?? n, Math.max(spec.min ?? n, n)) : def; }
        case 'float': { const n = parseFloat(value); return Number.isFinite(n) ? Math.min(spec.max ?? n, Math.max(spec.min ?? n, n)) : def; }
        case 'string': return typeof value === 'string' ? value.slice(0, spec.max ?? 500) : def;
        case 'stringList': return Array.isArray(value) ? value.filter(v => typeof v === 'string') : def;
        case 'any': return value === undefined ? def : value;
        default: return value ?? def;
    }
}

class SettingsStore {
    constructor() {
        this._data = this._load();
        this._subs = new Map();
    }
    _load() {
        let raw = {};
        try { raw = JSON.parse(getItem(KEY) || '{}') || {}; } catch { raw = {}; }
        const out = {};
        for (const [k, spec] of Object.entries(SCHEMA)) out[k] = coerce(spec.def, spec, raw[k]);
        return out;
    }
    _persist() { setItem(KEY, JSON.stringify(this._data)); }
    get(key) {
        if (!(key in SCHEMA)) throw new Error(`Unknown setting: ${key}`);
        return this._data[key];
    }
    set(key, value) {
        if (!(key in SCHEMA)) throw new Error(`Unknown setting: ${key}`);
        const next = coerce(SCHEMA[key].def, SCHEMA[key], value);
        if (Object.is(next, this._data[key])) return;
        this._data[key] = next;
        this._persist();
        (this._subs.get(key) || []).forEach(fn => fn(next));
        (this._subs.get('*') || []).forEach(fn => fn(key, next));
    }
    toggle(key) { this.set(key, !this.get(key)); }
    /** Subscribe; returns an unsubscribe function. Use '*' for all keys. */
    onChange(key, fn) {
        if (!this._subs.has(key)) this._subs.set(key, new Set());
        this._subs.get(key).add(fn);
        return () => this._subs.get(key)?.delete(fn);
    }
    all() { return { ...this._data }; }
    reset() {
        this._data = this._loadDefaults();
        this._persist();
        (this._subs.get('*') || []).forEach(fn => fn('*', null));
    }
    _loadDefaults() { const o = {}; for (const [k, s] of Object.entries(SCHEMA)) o[k] = coerce(s.def, s, undefined); return o; }
}

export const settings = new SettingsStore();
