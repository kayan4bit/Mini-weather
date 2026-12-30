/**
 * soundscapes.js — ambient weather sound, synthesized live with Web Audio.
 * No audio files, no streams, nothing downloaded: rain, wind, thunder, a
 * calm pentatonic pad and night crickets are generated from oscillators and
 * filtered noise. In "auto" mode the mix follows the REAL current weather at
 * the selected place (wind speed drives the wind layer, precipitation drives
 * the rain layer, thunder codes schedule rumbles).
 * The AudioContext is suspended when sound is off or the tab is hidden, so it
 * never burns battery in the background.
 */
const SCENES = ['auto', 'calm', 'rain', 'storm', 'wind', 'snow', 'night'];

class Soundscapes {
    constructor() {
        this.ctx = null; this.master = null; this.scene = 'auto'; this.playing = false; this.volume = 0.5; this.weather = null;
        this.nodes = {}; this.timers = []; this.raf = 0; this.suspendTimer = 0;
        document.addEventListener('visibilitychange', () => document.hidden ? this.fadeOut(() => this.suspendSoon(300)) : (this.playing && this.resume()));
    }
    ensure() {
        if (this.ctx) return this.ctx;
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0; this.master.connect(this.ctx.destination);
        this.noiseBuf = this.makeNoise(3);
        return this.ctx;
    }
    makeNoise(sec) {
        const ctx = this.ctx, len = ctx.sampleRate * sec, buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.15; } }
        return buf;
    }
    /* ---- builders ---- */
    noiseLayer({ type = 'bandpass', freq = 1500, q = 0.6, gain = 0 }) {
        const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(this.master); src.start();
        return { src, f, g };
    }
    osc(freq, type = 'sine', gain = 0, detune = 0) {
        const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq; o.detune.value = detune; g.gain.value = 0; o.connect(g); g.connect(this.master); o.start();
        return { o, g };
    }
    lfo(freq, depth, target) { const l = this.osc(freq, 'sine', 1), gg = this.ctx.createGain(); gg.gain.value = depth; l.g.disconnect(); l.o.connect(gg); gg.connect(target); return l; }
    build() {
        if (this.nodes.rain) return;
        const n = this.nodes;
        n.rain = this.noiseLayer({ freq: 2200, q: 0.5 });
        n.rainBody = this.noiseLayer({ type: 'lowpass', freq: 900, gain: 0 });
        n.wind = this.noiseLayer({ type: 'lowpass', freq: 400, q: 1.2 });
        n.windLfo = this.lfo(0.07, 180, n.wind.f.frequency);
        n.drops = this.noiseLayer({ type: 'highpass', freq: 5000 });
        // calm pad: A2 / E3 / A3 / C#4-ish pentatonic drone with slow filter sweep
        n.pad = [110, 164.81, 220, 329.63].map((f, i) => this.osc(f, i % 2 ? 'triangle' : 'sine', 0, (i - 1.5) * 4));
        n.padFilter = this.ctx.createBiquadFilter(); n.padFilter.type = 'lowpass'; n.padFilter.frequency.value = 700; n.padFilter.connect(this.master);
        n.pad.forEach(p => { p.g.disconnect(); p.g.connect(n.padFilter); });
        n.padLfo = this.lfo(0.05, 260, n.padFilter.frequency);
        n.delay = this.ctx.createDelay(2); n.delay.delayTime.value = 0.48; const fb = this.ctx.createGain(); fb.gain.value = 0.35; const wet = this.ctx.createGain(); wet.gain.value = 0.4; n.delay.connect(fb); fb.connect(n.delay); n.delay.connect(wet); wet.connect(this.master);
    }
    /* ---- control ---- */
    setScene(scene) { this.scene = SCENES.includes(scene) ? scene : 'auto'; if (this.playing) this.apply(); }
    setVolume(v) { this.volume = Math.min(1, Math.max(0, v)); if (this.master) this.master.gain.setTargetAtTime(this.volume * 0.6, this.ctx.currentTime, 0.15); }
    setWeather(w) { this.weather = w; if (this.playing && this.scene === 'auto') this.apply(); }
    start() {
        const ctx = this.ensure(); if (!ctx) return false;
        clearTimeout(this.suspendTimer); this.build(); this.playing = true;
        void ctx.resume().then(() => { this.master.gain.cancelScheduledValues(ctx.currentTime); this.master.gain.setTargetAtTime(this.volume * 0.6, ctx.currentTime, 0.6); this.apply(); });
        return true;
    }
    resume() { const ctx = this.ctx; if (!ctx) return; clearTimeout(this.suspendTimer); void ctx.resume().then(() => { this.master.gain.setTargetAtTime(this.volume * 0.6, ctx.currentTime, 0.4); this.apply(); }); }
    stop() { this.playing = false; this.fadeOut(() => this.suspendSoon(1500)); }
    fadeOut(cb) { if (this.master && this.ctx) { this.master.gain.cancelScheduledValues(this.ctx.currentTime); this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); } cb?.(); }
    suspendSoon(ms) { clearTimeout(this.suspendTimer); this.suspendTimer = setTimeout(() => { if (this.ctx && this.ctx.state === 'running' && (!this.playing || document.hidden)) void this.ctx.suspend(); }, ms); }
    /** Mix the layers for the current scene (auto = from real weather). */
    apply() {
        if (!this.nodes.rain) return;
        const ctx = this.ctx, t = ctx.currentTime, w = this.weather || {}, code = w.code ?? 0, windK = Math.min(1, (w.wind ?? 10) / 60), wet = Math.min(1, ((w.precip ?? 0) / 4) + (w.precipProb ?? 0) / 100 * 0.5);
        const scene = this.scene === 'auto' ? (code >= 95 ? 'storm' : (code >= 61 && code <= 82) || code >= 51 && code <= 57 ? 'rain' : code >= 71 && code <= 86 ? 'snow' : w.isDay === false ? 'night' : windK > 0.5 ? 'wind' : 'calm') : this.scene;
        const set = (g, v, tc = 0.8) => g.gain.setTargetAtTime(v, t, tc);
        const n = this.nodes;
        set(n.rain.g, scene === 'rain' ? 0.18 + wet * 0.12 : scene === 'storm' ? 0.3 : 0);
        set(n.rainBody.g, scene === 'rain' ? 0.1 : scene === 'storm' ? 0.16 : 0);
        set(n.drops.g, scene === 'rain' || scene === 'storm' ? 0.05 : 0);
        set(n.wind.g, scene === 'wind' ? 0.35 : scene === 'storm' ? 0.25 : scene === 'snow' ? 0.12 : 0.04 + windK * 0.1);
        n.wind.f.frequency.setTargetAtTime(250 + windK * 500 + (scene === 'wind' ? 300 : 0), t, 1);
        set(n.padFilter.frequency, 500, 2);
        n.pad.forEach((p, i) => set(p.g, scene === 'calm' || scene === 'night' || scene === 'snow' ? (i === 3 ? 0.04 : 0.06) : 0.02, 1.5));
        clearInterval(this.thunderTimer); clearInterval(this.arpTimer); clearInterval(this.cricketTimer);
        if (scene === 'storm') this.thunderTimer = setInterval(() => { if (Math.random() < 0.45) this.thunder(); }, 6000);
        if (scene === 'calm' || scene === 'night') { const scale = [440, 523.25, 587.33, 659.25, 783.99]; let step = 0; this.arpTimer = setInterval(() => { if (ctx.state !== 'running') return; const f = scale[(step * 3 + Math.floor(step / 2)) % scale.length]; step++; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; const tt = ctx.currentTime; g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(scene === 'night' ? 0.03 : 0.06, tt + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, tt + 2.2); o.connect(g); g.connect(this.master); g.connect(n.delay); o.start(tt); o.stop(tt + 2.4); }, 2600); }
        if (scene === 'night') this.cricketTimer = setInterval(() => { if (ctx.state !== 'running' || Math.random() < 0.3) return; for (let k = 0; k < 3; k++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 4200 + Math.random() * 600; const tt = ctx.currentTime + k * 0.07; g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.012, tt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.04); o.connect(g); g.connect(this.master); o.start(tt); o.stop(tt + 0.05); } }, 700); }
    }
    thunder() {
        const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120; const g = ctx.createGain(); const t = ctx.currentTime;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.08); g.gain.exponentialRampToValueAtTime(0.2, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
        f.frequency.setValueAtTime(160, t); f.frequency.exponentialRampToValueAtTime(60, t + 3);
        src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + 3.3);
    }
    destroy() { this.playing = false; clearInterval(this.thunderTimer); clearInterval(this.arpTimer); clearInterval(this.cricketTimer); clearTimeout(this.suspendTimer); this.ctx?.close().catch(() => {}); this.ctx = null; this.nodes = {}; }
    sceneName() { const w = this.weather || {}; const s = this.scene; return s === 'auto' ? `auto · ${this.resolved()}` : s; }
    resolved() { const w = this.weather || {}, code = w.code ?? 0, windK = Math.min(1, (w.wind ?? 10) / 60); return code >= 95 ? 'storm' : (code >= 61 && code <= 82) || (code >= 51 && code <= 57) ? 'rain' : code >= 71 && code <= 86 ? 'snow' : w.isDay === false ? 'night' : windK > 0.5 ? 'wind' : 'calm'; }
}
export const soundscapes = new Soundscapes();
export { SCENES };
