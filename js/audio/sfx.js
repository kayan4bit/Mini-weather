/**
 * sfx.js — optional UI sound effects, 100 % synthesized with Web Audio
 * (no files, no licences, works offline). On by default; can be turned off in Settings.
 * A single bridge wires subtle sounds onto ordinary interactions.
 */
const INTERACTIVE = 'button, [role="button"], a, [role="option"], [role="radio"], [role="menuitem"], [role="tab"], [role="switch"]';
const TEXT_ENTRY = 'input[type="text"], input[type="search"], input:not([type]), textarea';

class Sfx {
    constructor() { this.ctx = null; this.master = null; this.enabled = false; this.volume = 0.5; this.lastKey = 0; this.installed = false; }
    ensure() {
        if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return this.ctx; }
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(this.ctx.destination); return this.ctx;
    }
    suspend() { if (this.ctx && this.ctx.state === 'running' && !this.enabled) void this.ctx.suspend(); }
    setEnabled(v) { this.enabled = v; if (v) this.ensure(); else this.suspend(); }
    setVolume(v) { this.volume = Math.min(1, Math.max(0, v)); if (this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02); }
    blip(freq, freqEnd, dur, gain, type = 'square', delay = 0) {
        const ctx = this.ensure(); if (!ctx || !this.master) return;
        const t0 = ctx.currentTime + delay, osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = type; osc.frequency.setValueAtTime(freq, t0);
        if (freqEnd !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g); g.connect(this.master); osc.start(t0); osc.stop(t0 + dur + 0.02);
    }
    noise(dur, gain, hpFreq = 1200) {
        const ctx = this.ensure(); if (!ctx || !this.master) return;
        const t0 = ctx.currentTime, len = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource(); src.buffer = buf; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = hpFreq; const g = ctx.createGain();
        g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); src.connect(hp); hp.connect(g); g.connect(this.master); src.start(t0);
    }
    play(name) {
        if (!this.enabled) return;
        switch (name) {
            case 'click': this.blip(1900, 900, 0.035, 0.18); this.noise(0.025, 0.08); break;
            case 'toggle': this.blip(880, 880, 0.03, 0.14); this.blip(1320, 1320, 0.045, 0.14, 'square', 0.045); break;
            case 'key': { const n = performance.now(); if (n - this.lastKey < 40) return; this.lastKey = n; const f = 1500 + Math.random() * 700; this.blip(f, f * 0.55, 0.022, 0.07); break; }
            case 'open': this.blip(340, 980, 0.09, 0.12, 'triangle'); break;
            case 'close': this.blip(980, 320, 0.09, 0.12, 'triangle'); break;
            case 'send': this.blip(660, 660, 0.04, 0.12, 'triangle'); this.blip(990, 990, 0.06, 0.12, 'triangle', 0.055); break;
            case 'receive': this.blip(784, 784, 0.05, 0.11, 'triangle'); this.blip(1175, 1175, 0.08, 0.11, 'triangle', 0.07); break;
            case 'error': this.blip(150, 110, 0.09, 0.16, 'sawtooth'); this.blip(150, 110, 0.09, 0.16, 'sawtooth', 0.12); break;
            case 'roast': this.blip(1300, 90, 0.22, 0.16, 'sawtooth'); this.noise(0.12, 0.12, 500); this.blip(90, 60, 0.16, 0.15, 'square', 0.2); break;
        }
    }
    /** Install global listeners once. Honors the reduced-motion / power pref implicitly via settings. */
    install() {
        if (this.installed) return; this.installed = true;
        document.addEventListener('pointerdown', (e) => { if (e.target instanceof Element && e.target.closest(INTERACTIVE)) this.play('click'); }, true);
        document.addEventListener('keydown', (e) => { if (e.repeat || e.key.length !== 1) return; if (e.target instanceof Element && e.target.closest(TEXT_ENTRY)) this.play('key'); }, true);
    }
}
export const sfx = new Sfx();
