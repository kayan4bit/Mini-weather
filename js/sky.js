/**
 * sky.js — BloodyWeather living-sky canvas engine (ES module)
 * Two palettes: a midnight set for the dark theme and an airy set for light.
 *
 * Renders the current weather as a full-viewport animated scene:
 * sun with rotating rays, crescent moon, twinkling stars, shooting stars,
 * drifting multi-blob clouds, angled rain, swaying snow, fog banks and
 * lightning storms — layered above a CSS gradient that cross-fades per scene.
 *
 * Performance: delta-timed rAF loop, particle counts scale with viewport
 * area, loop pauses when the tab is hidden or `prefers-reduced-motion`.
 */
'use strict';

const Sky = (() => {

  /* ---------- scene palettes (CSS gradients for the layer behind canvas) ---------- */
  const DARK = {
    'clear-day':    'linear-gradient(180deg,#071430 0%,#0b2a5c 45%,#11508f 80%,#1a6fb0 100%)',
    'clear-night':  'linear-gradient(180deg,#02030f 0%,#070d26 42%,#0d1a3d 78%,#16264f 100%)',
    'partly-day':   'linear-gradient(180deg,#0a1f45 0%,#0f3566 45%,#1a5a8f 100%)',
    'partly-night': 'linear-gradient(180deg,#040817 0%,#0b1430 50%,#16244c 100%)',
    'cloudy-day':   'linear-gradient(180deg,#0d1626 0%,#17243a 45%,#22334d 75%,#2e4259 100%)',
    'cloudy-night': 'linear-gradient(180deg,#0a0f1a 0%,#131c2b 50%,#1e2a3d 100%)',
    'fog-day':      'linear-gradient(180deg,#141b2b 0%,#1d2738 50%,#273447 100%)',
    'fog-night':    'linear-gradient(180deg,#151a22 0%,#232b36 50%,#36414e 100%)',
    'drizzle-day':  'linear-gradient(180deg,#0c1624 0%,#152437 55%,#1f3348 100%)',
    'drizzle-night':'linear-gradient(180deg,#080d16 0%,#121a27 50%,#1c2635 100%)',
    'rain-day':     'linear-gradient(180deg,#0a1220 0%,#111c2e 55%,#1a2940 100%)',
    'rain-night':   'linear-gradient(180deg,#060b12 0%,#0e161f 50%,#18222e 100%)',
    'heavyrain-day':'linear-gradient(180deg,#080e1a 0%,#0d1524 55%,#141e30 100%)',
    'heavyrain-night':'linear-gradient(180deg,#04070c 0%,#0a1017 50%,#121a24 100%)',
    'snow-day':     'linear-gradient(180deg,#1a2338 0%,#24304a 55%,#2f3d5a 100%)',
    'snow-night':   'linear-gradient(180deg,#0d1526 0%,#17223c 50%,#243252 100%)',
    'thunder-day':  'linear-gradient(180deg,#07080f 0%,#0c0f1c 55%,#12162a 100%)',
    'thunder-night':'linear-gradient(180deg,#020207 0%,#05050c 50%,#0a0a14 100%)',
    'sleet-day':    'linear-gradient(180deg,#0f1826 0%,#182436 55%,#22304a 100%)',
    'sleet-night':  'linear-gradient(180deg,#0a1119 0%,#141e2c 50%,#1f2b3c 100%)',
  };
  const LIGHT = {
    'clear-day':    'linear-gradient(180deg,#2f7fe0 0%,#5aa7f0 38%,#9ccdf5 72%,#d9edfb 100%)',
    'clear-night':  'linear-gradient(180deg,#02030f 0%,#070d26 42%,#0d1a3d 78%,#16264f 100%)',
    'partly-day':   'linear-gradient(180deg,#3d84dd 0%,#69a9e6 45%,#a6cdf0 100%)',
    'partly-night': 'linear-gradient(180deg,#040817 0%,#0b1430 50%,#16244c 100%)',
    'cloudy-day':   'linear-gradient(180deg,#5b7189 0%,#6b86a0 45%,#8fa5b8 75%,#b6c5ce 100%)',
    'cloudy-night': 'linear-gradient(180deg,#0a0f1a 0%,#131c2b 50%,#1e2a3d 100%)',
    'fog-day':      'linear-gradient(180deg,#9fb0bb 0%,#bcc8cf 50%,#d9e0e4 100%)',
    'fog-night':    'linear-gradient(180deg,#151a22 0%,#232b36 50%,#36414e 100%)',
    'drizzle-day':  'linear-gradient(180deg,#4a6478 0%,#647f94 55%,#8ba0af 100%)',
    'drizzle-night':'linear-gradient(180deg,#080d16 0%,#121a27 50%,#1c2635 100%)',
    'rain-day':     'linear-gradient(180deg,#3e5568 0%,#566e81 55%,#71879a 100%)',
    'rain-night':   'linear-gradient(180deg,#060b12 0%,#0e161f 50%,#18222e 100%)',
    'heavyrain-day':'linear-gradient(180deg,#2c3d4d 0%,#415364 55%,#556879 100%)',
    'heavyrain-night':'linear-gradient(180deg,#04070c 0%,#0a1017 50%,#121a24 100%)',
    'snow-day':     'linear-gradient(180deg,#7e94b8 0%,#a3b4ce 55%,#cbd6e4 100%)',
    'snow-night':   'linear-gradient(180deg,#0d1526 0%,#17223c 50%,#243252 100%)',
    'thunder-day':  'linear-gradient(180deg,#232c3c 0%,#333d51 55%,#464f63 100%)',
    'thunder-night':'linear-gradient(180deg,#0b0d16 0%,#14172a 50%,#1e2136 100%)',
    'sleet-day':    'linear-gradient(180deg,#51687e 0%,#6f88a0 55%,#93a7b8 100%)',
    'sleet-night':  'linear-gradient(180deg,#0a1119 0%,#141e2c 50%,#1f2b3c 100%)',
  };

  let GRADIENTS = DARK;
  let lastKey = 'clear-day';

  /* ---------- state ---------- */
  let canvas, ctx;
  let W = 0, H = 0, DPR = 1;
  let running = false;
  let rafId = null;
  let lastT = 0;
  let scene = { type: 'clear', isDay: true, key: 'clear-day' };
  let wind = { speed: 12, dir: 200 }; // km/h, degrees

  /* particle pools */
  let stars = [], clouds = [], rain = [], flakes = [], fogBands = [];
  let sunAngle = 0;
  let shootingStar = null, nextShooting = 0;
  let lightning = { nextAt: 0, active: null };

  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => mq.matches || ecoOff;
  let ecoOff = false; // power mode "eco" or a user pause — no decorative motion

  /* ---------- helpers ---------- */
  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;

  function areaScale() { return Math.min(1.4, Math.max(0.35, (W * H) / (1440 * 900))); }

  /** WMO code + isDay → scene key. */
  function sceneKeyFor(code, isDay) {
    const c = Number(code) || 0;
    let type = 'clear';
    if (c === 1 || c === 2) type = 'partly';
    else if (c === 3) type = 'cloudy';
    else if (c === 45 || c === 48) type = 'fog';
    else if ((c >= 51 && c <= 57) || (c >= 61 && c <= 62) || (c >= 80 && c <= 81)) type = 'rain';
    else if (c === 63 || c === 65 || c === 82) type = 'heavyrain';
    else if ((c >= 71 && c <= 77) || c === 85 || c === 86) type = 'snow';
    else if (c === 56 || c === 57 || c === 66 || c === 67) type = 'sleet';
    else if (c >= 95) type = 'thunder';
    return { type, key: type + (isDay ? '-day' : '-night') };
  }

  /* ---------- gradient cross-fade layer ---------- */
  let gradA, gradB, gradShowingA = true;

  function setGradient(key) {
    lastKey = key;
    const css = GRADIENTS[key] || GRADIENTS['clear-day'];
    if (!gradA || !gradB) return;
    const incoming = gradShowingA ? gradB : gradA;
    const outgoing = gradShowingA ? gradA : gradB;
    incoming.style.background = css;
    incoming.style.opacity = '1';
    outgoing.style.opacity = '0';
    gradShowingA = !gradShowingA;
  }

  /* ---------- particle spawners ---------- */

  function spawnStars() {
    const n = Math.round(rand(90, 130) * areaScale());
    stars = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H * 0.72,
      r: rand(0.4, 1.5), phase: rand(0, TAU), speed: rand(0.4, 1.6),
    }));
  }

  function spawnClouds(count) {
    clouds = Array.from({ length: count }, () => makeCloud(true));
  }

  function makeCloud(anywhere) {
    const scale = rand(0.55, 1.6);
    const blobs = Array.from({ length: Math.round(rand(4, 7)) }, (_, i) => ({
      ox: rand(-70, 70) * scale, oy: rand(-16, 14) * scale,
      r: rand(26, 52) * scale,
    }));
    return {
      x: anywhere ? Math.random() * W * 1.3 - W * 0.15 : W + 200,
      y: rand(H * 0.04, H * 0.42),
      scale, blobs,
      speed: rand(4, 12) * (0.6 + scale * 0.4),
      alpha: rand(0.16, 0.4),
    };
  }

  function spawnRain(count) {
    rain = Array.from({ length: count }, () => ({
      x: Math.random() * W * 1.4 - W * 0.2, y: Math.random() * H, // spread over screen so the scene is instantly full
      len: rand(14, 30), speed: rand(520, 900), alpha: rand(0.3, 0.68),
    }));
  }

  function spawnFlakes(count) {
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      r: rand(1.6, 4.2), speed: rand(26, 72), phase: rand(0, TAU),
      sway: rand(10, 34), alpha: rand(0.55, 1),
    }));
  }

  function spawnFog() {
    fogBands = Array.from({ length: 5 }, (_, i) => ({
      y: H * (0.18 + i * 0.16),
      h: rand(H * 0.08, H * 0.16),
      x: rand(-W * 0.2, 0), speed: rand(6, 16) * (i % 2 ? 1 : -1),
      alpha: rand(0.04, 0.1),
    }));
  }

  function configureScene() {
    const s = scene;
    const a = areaScale();

    stars = [];
    clouds = [];
    rain = [];
    flakes = [];
    fogBands = [];
    // thunder strikes quickly on scene entry so the effect is seen, then randomizes
    lightning = { nextAt: performance.now() + (s.type === 'thunder' ? rand(700, 1800) : rand(1500, 5000)), active: null };
    nextShooting = performance.now() + rand(4000, 14000);

    const t = s.type;
    if (t === 'clear' || t === 'partly') {
      if (!s.isDay) spawnStars();
    }
    if (t === 'partly') spawnClouds(Math.round(5 * a));
    if (t === 'cloudy') spawnClouds(Math.round(10 * a));
    if (t === 'rain') { spawnClouds(Math.round(8 * a)); spawnRain(Math.round(170 * a)); }
    if (t === 'heavyrain') { spawnClouds(Math.round(10 * a)); spawnRain(Math.round(260 * a)); }
    if (t === 'drizzle' || t === 'sleet') { spawnClouds(Math.round(7 * a)); spawnRain(Math.round(80 * a)); }
    if (t === 'snow') { spawnClouds(Math.round(7 * a)); spawnFlakes(Math.round(150 * a)); }
    if (t === 'thunder') { spawnClouds(Math.round(10 * a)); spawnRain(Math.round(210 * a)); }
    if (t === 'fog') spawnFog();

    setGradient(s.key);
    // fade canvas content during scene swap to avoid a hard cut
    if (canvas) { canvas.style.transition = 'opacity .9s ease'; canvas.style.opacity = '0'; }
    setTimeout(() => { if (canvas) canvas.style.opacity = '1'; }, 30);
  }

  /* ---------- draw helpers ---------- */

  function drawSun(dt) {
    const cx = W * 0.76, cy = H * 0.3, R = Math.min(W, H) * 0.075;
    sunAngle += dt * 0.06;

    // halo
    const halo = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 4);
    halo.addColorStop(0, 'rgba(255,214,120,0.5)');
    halo.addColorStop(0.4, 'rgba(255,190,90,0.14)');
    halo.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - R * 4, cy - R * 4, R * 8, R * 8);

    // rotating rays
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sunAngle);
    ctx.strokeStyle = 'rgba(255,224,150,0.55)';
    ctx.lineWidth = Math.max(2, R * 0.09);
    ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const r1 = R * 1.35, r2 = R * (1.75 + 0.1 * Math.sin(sunAngle * 3 + i));
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // core
    const core = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
    core.addColorStop(0, '#fff6d8');
    core.addColorStop(0.55, '#ffd66e');
    core.addColorStop(1, '#ffb347');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();
  }

  function drawMoon(dt) {
    const cx = W * 0.76, cy = H * 0.28, R = Math.min(W, H) * 0.062;

    const halo = ctx.createRadialGradient(cx, cy, R * 0.3, cx, cy, R * 3.8);
    halo.addColorStop(0, 'rgba(205,220,255,0.4)');
    halo.addColorStop(0.5, 'rgba(205,220,255,0.12)');
    halo.addColorStop(1, 'rgba(205,220,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - R * 4, cy - R * 4, R * 8, R * 8);

    ctx.fillStyle = '#eef3ff';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();

    // crescent bite
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx + R * 0.45, cy - R * 0.3, R * 0.94, 0, TAU);
    ctx.fill();
    ctx.restore();

    // craters on lit part
    ctx.fillStyle = 'rgba(150,168,210,0.55)';
    ctx.beginPath(); ctx.arc(cx - R * 0.45, cy + R * 0.1, R * 0.15, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx - R * 0.2, cy + R * 0.42, R * 0.1, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx - R * 0.6, cy + R * 0.45, R * 0.07, 0, TAU); ctx.fill();
  }

  function drawStars(dt, t) {
    for (const s of stars) {
      const tw = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
      ctx.fillStyle = `rgba(238,243,255,${(0.58 * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    // shooting star
    if (shootingStar) {
      const p = shootingStar;
      p.progress += dt / p.dur;
      if (p.progress >= 1) { shootingStar = null; }
      else {
        const x = p.x0 + (p.x1 - p.x0) * p.progress;
        const y = p.y0 + (p.y1 - p.y0) * p.progress;
        const fade = Math.sin(p.progress * Math.PI);
        const grad = ctx.createLinearGradient(x - p.dx * 60, y - p.dy * 60, x, y);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(1, `rgba(255,255,255,${(0.85 * fade).toFixed(3)})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - p.dx * 60, y - p.dy * 60);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    } else if (t > nextShooting) {
      const x0 = rand(W * 0.1, W * 0.9), y0 = rand(0, H * 0.25);
      const ang = rand(Math.PI * 0.15, Math.PI * 0.35);
      const len = rand(W * 0.2, W * 0.4);
      shootingStar = {
        x0, y0, x1: x0 + Math.cos(ang) * len, y1: y0 + Math.sin(ang) * len,
        dx: Math.cos(ang), dy: Math.sin(ang), progress: 0, dur: rand(0.6, 1.1),
      };
      nextShooting = t + rand(9000, 26000);
    }
  }

  function drawClouds(dt) {
    const windPx = 8 + wind.speed * 1.4; // px/s drift
    for (const c of clouds) {
      c.x += (c.speed + windPx * 0.4) * dt * 0.35;
      if (c.x - 160 * c.scale > W) { c.x = -180 * c.scale; c.y = rand(H * 0.04, H * 0.42); }
      for (const b of c.blobs) {
        const bx = c.x + b.ox, by = c.y + b.oy;
        const g = ctx.createRadialGradient(bx, by, b.r * 0.1, bx, by, b.r);
        const day = scene.isDay;
        g.addColorStop(0, day ? `rgba(255,255,255,${c.alpha})` : `rgba(190,205,230,${c.alpha * 0.62})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawRain(dt) {
    // slant from wind: horizontal drift proportional to speed
    const slant = Math.min(2.2, wind.speed / 22) * (Math.cos((wind.dir + 180) * Math.PI / 180));
    for (const d of rain) {
      d.y += d.speed * dt;
      d.x += d.speed * dt * slant * 0.35;
      if (d.y > H + 30) { d.y = rand(-80, -10); d.x = Math.random() * W * 1.4 - W * 0.2; }
      if (d.x < -60) d.x += W + 120;
      if (d.x > W + 60) d.x -= W + 120;
      ctx.strokeStyle = `rgba(195,220,245,${d.alpha})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.len * slant * 0.35, d.y - d.len);
      ctx.stroke();
    }
  }

  function drawFlakes(dt, t) {
    const drift = 6 + wind.speed * 0.5;
    for (const f of flakes) {
      f.y += f.speed * dt;
      f.x += Math.sin(t * 0.7 + f.phase) * f.sway * dt + drift * dt;
      if (f.y > H + 10) { f.y = rand(-60, -8); f.x = Math.random() * W; }
      if (f.x > W + 12) f.x = -10;
      if (f.x < -12) f.x = W + 10;
      ctx.fillStyle = `rgba(255,255,255,${f.alpha})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }
  }

  function drawFog(dt) {
    for (const b of fogBands) {
      b.x += b.speed * dt;
      if (b.x > W * 0.3) b.x = -W * 0.3;
      if (b.x < -W * 0.3) b.x = W * 0.3;
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      const day = scene.isDay;
      const col = day ? '210,222,230' : '120,135,155';
      g.addColorStop(0, `rgba(${col},0)`);
      g.addColorStop(0.5, `rgba(${col},${b.alpha})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(b.x, b.y, W * 1.6, b.h);
    }
  }

  function drawLightning(dt, now) {
    if (!lightning.active && now > lightning.nextAt) {
      spawnBolt(now);
    }
    if (!lightning.active) return;
    const L = lightning.active;
    const age = (now - L.start) / 1000;
    let alpha = 0;
    for (const f of L.flashes) {
      const fa = age - f.delay;
      if (fa >= 0 && fa < 0.16) alpha = Math.max(alpha, 0.95 * (1 - fa / 0.16));
    }
    if (age > 0.85) { lightning.active = null; return; }
    if (alpha > 0) {
      // ambient flash
      ctx.fillStyle = `rgba(220,230,255,${alpha * 0.32})`;
      ctx.fillRect(0, 0, W, H);
      // bolt
      ctx.save();
      ctx.strokeStyle = `rgba(240,246,255,${alpha})`;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(180,200,255,1)';
      ctx.shadowBlur = 26;
      ctx.beginPath();
      ctx.moveTo(L.pts[0][0], L.pts[0][1]);
      for (let i = 1; i < L.pts.length; i++) ctx.lineTo(L.pts[i][0], L.pts[i][1]);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Create a bolt immediately (also used by the public strike() test hook). */
  function spawnBolt(now) {
    const x0 = rand(W * 0.2, W * 0.8);
    const pts = [[x0, rand(-10, H * 0.12)]];
    let x = x0, y = pts[0][1];
    const groundY = rand(H * 0.55, H * 0.8);
    while (y < groundY) {
      y += rand(24, 52);
      x += rand(-34, 34);
      pts.push([x, y]);
    }
    lightning.active = { pts, flashes: [0, 0.12, 0.26].map(f => ({ delay: f, done: false })), start: now };
    lightning.nextAt = now + rand(3500, 9000);
  }

  /* ---------- main loop ---------- */
  function frame(ts) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016);
    lastT = ts;

    ctx.clearRect(0, 0, W, H);
    const t = ts / 1000;

    if (scene.type === 'clear' || scene.type === 'partly') {
      if (scene.isDay) drawSun(dt); else { drawMoon(dt); drawStars(dt, t); }
    }
    if (clouds.length) drawClouds(dt);
    if (rain.length) drawRain(dt);
    if (flakes.length) drawFlakes(dt, t);
    if (fogBands.length) drawFog(dt);
    if (scene.type === 'thunder') drawLightning(dt, ts);
  }

  /* ---------- sizing ---------- */
  function resize() {
    if (!canvas) return;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    configureScene(); // reseed particles for the new size
  }

  /* ---------- public API ---------- */
  function init(canvasEl, gradAEl, gradBEl) {
    canvas = canvasEl;
    gradA = gradAEl;
    gradB = gradBEl;
    if (!canvas || !canvas.getContext) return;
    ctx = canvas.getContext('2d');
    window.addEventListener('resize', () => { clearTimeout(Sky._rz); Sky._rz = setTimeout(resize, 180); }, { passive: true });
    document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
    resize();
  }

  function start() {
    if (reducedMotion() || running || !ctx) return;
    running = true;
    lastT = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function pause() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function resume() {
    if (!running && !reducedMotion() && ctx) start();
  }

  /** Set the scene from a WMO weather code and day/night flag. */
  function setScene(code, isDay, windSpeed, windDir) {
    const s = sceneKeyFor(code, isDay);
    if (windSpeed != null) wind.speed = windSpeed;
    if (windDir != null) wind.dir = windDir;
    if (s.key === scene.key && windSpeed == null) return;
    scene = { ...s, isDay: !!isDay };
    configureScene();
    resume();
  }

  /** Force a default pleasant scene (welcome screen). */
  function setDefault() {
    scene = { type: 'clear', isDay: true, key: 'clear-day' };
    configureScene();
    resume();
  }

  /** Trigger a lightning strike immediately (dramatic effect / testing). */
  function strike() {
    spawnBolt(performance.now());
  }

  /** 'dark' | 'light' — swaps the palette and re-applies the current scene. */
  function setPalette(mode) {
    GRADIENTS = mode === 'light' ? LIGHT : DARK;
    if (lastKey) setGradient(lastKey);
  }

  /** Pause/resume decorative motion (power mode, reduced motion, user preference). */
  function setActive(on) {
    ecoOff = !on;
    if (!on) pause(); else resume();
  }

  return { init, start, pause, resume, setScene, setDefault, strike, setPalette, setActive, _rz: 0 };
})();

export default Sky;
