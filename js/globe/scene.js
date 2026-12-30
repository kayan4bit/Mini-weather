/**
 * scene.js — the 3D Earth (three.js). One reusable scene with:
 *  · day/night shaded globe (NASA Blue Marble + Black Marble, ocean specular)
 *  · atmospheric rim glow, stars, faint graticule
 *  · weather-layer overlay (DataTexture + colormap, optional isobars)
 *  · wind particles advected by the forecast wind at the selected time
 *  · radar overlay (RainViewer tiles merged into a Web-Mercator atlas)
 *  · city markers with live conditions, NWS alert polygons, model storm cells
 *  · custom orbit controls (mouse · touch · pinch · keyboard), fly-to, auto-rotate
 * Orientation: three.js SphereGeometry has uv.y = 1 at the NORTH pole and
 * Greenwich at +X. latLonToVec3() is the single source of truth for that mapping.
 * Memory: everything created here is disposed in destroy(); the loop idles when
 * the container is hidden or the tab is in the background.
 */
import * as THREE from '../../vendor/three/three.module.min.js';
import { subsolarPoint } from '../core/format.js';
import { esc } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { LAYERS, colormap, buildLayerTexture, makeSampler, stormCells } from './grid.js';

const DEG = Math.PI / 180;
const TEX = { day: 'assets/earth/earth-day.jpg', night: 'assets/earth/earth-night.jpg', water: 'assets/earth/earth-water.jpg' };

export const latLonToVec3 = (lat, lon, r = 1, out = new THREE.Vector3()) => out.set(r * Math.cos(lat * DEG) * Math.cos(lon * DEG), r * Math.sin(lat * DEG), -r * Math.cos(lat * DEG) * Math.sin(lon * DEG));
export const vec3ToLatLon = (v) => ({ lat: Math.asin(Math.min(1, Math.max(-1, v.y / v.length()))) / DEG, lon: -Math.atan2(v.z, v.x) / DEG });
/** Shortest signed angular difference b − a, wrapped to [−π, π]. */
export const dAngle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

const EARTH_VERT = `
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const EARTH_FRAG = `
uniform sampler2D dayMap; uniform sampler2D nightMap; uniform sampler2D waterMap; uniform vec3 sunDir; uniform vec3 camPos; uniform float texReady; uniform float lightBoost;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 N = normalize(vN); vec3 L = normalize(sunDir); vec3 V = normalize(camPos - vP);
  float ndl = dot(N, L); float day = smoothstep(-0.10, 0.28, ndl);
  vec3 dayCol = texture2D(dayMap, vUv).rgb;
  vec3 nightCol = texture2D(nightMap, vUv).rgb;
  vec3 lights = nightCol * vec3(1.1, 1.25, 1.6) * lightBoost;
  vec3 col = mix(lights + dayCol * 0.11 + vec3(0.02, 0.035, 0.08), dayCol * (0.30 + 0.90 * max(ndl, 0.0)), day);
  float water = texture2D(waterMap, vUv).r;
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 70.0) * water * day * 0.55;
  col += spec * vec3(1.0, 0.95, 0.85);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  vec3 rim = mix(vec3(0.04, 0.10, 0.30), vec3(0.20, 0.60, 1.0), day);
  col += rim * fres * 1.1;
  if (texReady < 0.5) { float band = smoothstep(0.015, 0.0, abs(fract(vUv.y * 12.0) - 0.5) - 0.47); col = mix(vec3(0.03, 0.08, 0.22), vec3(0.08, 0.22, 0.45), day) + band * 0.08 + rim * fres * 1.2; }
  gl_FragColor = vec4(col, 1.0);
}`;
const ATMO_VERT = `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const ATMO_FRAG = `uniform vec3 sunDir; uniform vec3 camPos; varying vec3 vN; varying vec3 vP;
void main(){ vec3 N = normalize(vN); vec3 V = normalize(camPos - vP); vec3 L = normalize(sunDir);
  float rim = pow(1.0 - abs(dot(N, V)), 3.2); float day = smoothstep(-0.3, 0.4, dot(-N, L));
  vec3 col = mix(vec3(0.05, 0.12, 0.40), vec3(0.30, 0.70, 1.0), day);
  gl_FragColor = vec4(col, rim * (0.35 + 0.65 * day)); }`;
const LAYER_VERT = `varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const LAYER_FRAG = `uniform sampler2D dataTex; uniform sampler2D cmap; uniform float opacity; uniform float isobars; uniform float nightDim; uniform vec3 sunDir; varying vec2 vUv; varying vec3 vN;
void main(){
  vec4 d = texture2D(dataTex, vUv);
  if (d.a < 0.02) discard;
  vec3 col = texture2D(cmap, vec2(d.r, 0.5)).rgb;
  float day = smoothstep(-0.2, 0.3, dot(normalize(vN), normalize(sunDir)));
  float a = opacity * d.a;
  if (isobars > 0.5) { // sea-level pressure: faint fill, isobar every 4 hPa (domain 960–1055)
    float hpa = 960.0 + d.r * 95.0; float f = abs(fract(hpa / 4.0) - 0.5) * 2.0; float line = 1.0 - smoothstep(0.0, 0.14, f);
    col = mix(col * 0.7, vec3(0.95), line); a = a * (0.25 + line * 0.7);
  }
  a *= mix(1.0, nightDim, 1.0 - day);
  gl_FragColor = vec4(col, a);
}`;
const RADAR_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RADAR_FRAG = `uniform sampler2D atlas; uniform float opacity; varying vec2 vUv;
void main(){ float lat = (vUv.y - 0.5) * 180.0; if (abs(lat) > 85.0) discard;
  float m = 0.5 - log(tan(1.5707963 / 2.0 + lat * 0.01745329252 / 2.0)) / 6.28318530718; // Web-Mercator y
  vec4 c = texture2D(atlas, vec2(vUv.x, m)); if (c.a < 0.03) discard;
  gl_FragColor = vec4(c.rgb, c.a * opacity); }`;

function loadTexture(url, srgb, onDone) {
    return new Promise((resolve) => new THREE.TextureLoader().load(url, (tx) => { if (srgb) tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; onDone?.(); resolve(tx); }, undefined, () => resolve(null)));
}
function glowTexture(color) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, color); gr.addColorStop(0.35, color.replace('1)', '0.55)')); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}
const SEV_COLOR = { extreme: 0xdc2626, severe: 0xfb7185, moderate: 0xfbbf24, minor: 0x60a5fa, unknown: 0x94a3b8 };

export function createGlobe(container, opts = {}) {
    const mini = !!opts.mini;
    const eco = !!opts.eco;
    const canvasHost = opts.canvasHost || container;
    let disposed = false, visible = true, raf = 0, lastT = 0, lastInteract = 0, flying = null, needRender = true;
    let grid = null, layerKey = null, timeIdx = 0, particlesOn = !!opts.particles, autoRotate = !!opts.autoRotate, labelsOn = true, stormsOn = false;

    /* ---------- renderer / scene / camera ---------- */
    const renderer = new THREE.WebGLRenderer({ antialias: !eco, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, eco ? 1 : 2));
    renderer.setClearColor(0x000000, 0);
    const el = renderer.domElement;
    el.className = 'globe-canvas'; el.tabIndex = 0;
    el.setAttribute('aria-label', opts.ariaLabel || t('globe.aria', 'Interactive 3D Earth. Drag to rotate, scroll or pinch to zoom, arrow keys rotate when focused, plus and minus zoom.'));
    el.setAttribute('role', 'application');
    canvasHost.append(el);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 100);
    const cam = { theta: -0.6, phi: 1.25, dist: 3.1, tTheta: -0.6, tPhi: 1.25, tDist: 3.1, minDist: 1.5, maxDist: 6 };

    /* ---------- earth + atmosphere + graticule + stars ---------- */
    const uniforms = { dayMap: { value: null }, nightMap: { value: null }, waterMap: { value: null }, sunDir: { value: new THREE.Vector3(1, 0, 0) }, camPos: { value: camera.position }, texReady: { value: 0 }, lightBoost: { value: 2.4 } };
    const seg = eco ? 64 : 96;
    const blank = new THREE.DataTexture(new Uint8Array([10, 20, 40, 255]), 1, 1); blank.needsUpdate = true;
    uniforms.dayMap.value = blank; uniforms.nightMap.value = blank; uniforms.waterMap.value = blank;
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, seg, seg), new THREE.ShaderMaterial({ uniforms, vertexShader: EARTH_VERT, fragmentShader: EARTH_FRAG }));
    scene.add(earth);
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.045, 48, 48), new THREE.ShaderMaterial({ uniforms: { sunDir: uniforms.sunDir, camPos: uniforms.camPos }, vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    const grat = [];
    for (let la = -60; la <= 60; la += 30) for (let i = 0; i < 180; i++) grat.push(latLonToVec3(la, i * 2, 1.002), latLonToVec3(la, i * 2 + 2, 1.002));
    for (let lo = -180; lo < 180; lo += 30) for (let i = 0; i < 90; i++) grat.push(latLonToVec3(i * 2 - 89, lo, 1.002), latLonToVec3(i * 2 - 87, lo, 1.002));
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grat), new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.07 })));
    if (!mini) {
        const n = eco ? 600 : 1800, pos = new Float32Array(n * 3), v = new THREE.Vector3();
        for (let i = 0; i < n; i++) { v.randomDirection().multiplyScalar(30 + Math.random() * 20); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xbfe3ff, size: 0.12, transparent: true, opacity: 0.7 })));
    }

    /* ---------- weather layer overlay ---------- */
    const layerUniforms = { dataTex: { value: null }, cmap: { value: null }, opacity: { value: 0.8 }, isobars: { value: 0 }, nightDim: { value: 0.62 }, sunDir: uniforms.sunDir };
    const layerMesh = new THREE.Mesh(new THREE.SphereGeometry(1.004, seg, seg), new THREE.ShaderMaterial({ uniforms: layerUniforms, vertexShader: LAYER_VERT, fragmentShader: LAYER_FRAG, transparent: true, depthWrite: false }));
    layerMesh.visible = false; scene.add(layerMesh);
    const cmapCache = {};
    function refreshLayer() {
        if (!grid || !layerKey) { layerMesh.visible = false; needRender = true; return; }
        const tex = buildLayerTexture(grid, timeIdx, layerKey, { width: eco ? 180 : 288, height: eco ? 90 : 144 });
        layerUniforms.dataTex.value?.dispose();
        const dt = new THREE.DataTexture(tex.data, tex.width, tex.height, THREE.RGBAFormat); dt.needsUpdate = true; dt.flipY = true; dt.magFilter = THREE.LinearFilter; dt.minFilter = THREE.LinearFilter;
        layerUniforms.dataTex.value = dt;
        if (!cmapCache[layerKey]) { const c = new THREE.DataTexture(colormap(LAYERS[layerKey].stops), 256, 1, THREE.RGBAFormat); c.needsUpdate = true; c.colorSpace = THREE.SRGBColorSpace; cmapCache[layerKey] = c; }
        layerUniforms.cmap.value = cmapCache[layerKey];
        layerUniforms.isobars.value = LAYERS[layerKey].isobars ? 1 : 0;
        layerUniforms.opacity.value = layerKey === 'clouds' ? 0.5 : ['precip', 'humidity', 'visibility'].includes(layerKey) ? 0.62 : 0.48;
        layerMesh.visible = true; needRender = true;
        api.lastTextureInfo = tex;
    }

    /* ---------- radar overlay ---------- */
    const radarUniforms = { atlas: { value: null }, opacity: { value: 0.85 } };
    const radarMesh = new THREE.Mesh(new THREE.SphereGeometry(1.006, seg, seg), new THREE.ShaderMaterial({ uniforms: radarUniforms, vertexShader: RADAR_VERT, fragmentShader: RADAR_FRAG, transparent: true, depthWrite: false }));
    radarMesh.visible = false; scene.add(radarMesh);
    function setRadarAtlas(canvas) {
        radarUniforms.atlas.value?.dispose();
        radarUniforms.atlas.value = canvas ? new THREE.CanvasTexture(canvas) : null;
        radarMesh.visible = !!canvas; needRender = true;
    }

    /* ---------- markers & labels ---------- */
    const labelLayer = document.createElement('div'); labelLayer.className = 'globe-labels'; if (!mini) container.append(labelLayer);
    const markerGroup = new THREE.Group(); scene.add(markerGroup);
    const alertGroup = new THREE.Group(); scene.add(alertGroup);
    const glow = { red: glowTexture('rgba(251,113,133,1)'), cyan: glowTexture('rgba(34,211,238,1)'), amber: glowTexture('rgba(251,191,36,1)') };
    const markers = [];
    function addMarker(lat, lon, kind, texture, size, data, labelText) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
        s.position.copy(latLonToVec3(lat, lon, 1.012)); s.scale.setScalar(size); s.userData.base = size;
        markerGroup.add(s);
        let node = null;
        if (labelText && !mini) {
            node = document.createElement('button'); node.type = 'button'; node.className = `glabel glabel--${kind}`; node.innerHTML = labelText;
            node.addEventListener('click', (e) => { e.stopPropagation(); opts.onMarkerClick?.(data, { lat, lon }); });
            labelLayer.append(node);
        }
        const m = { obj: s, el: node, kind, data, base: size };
        markers.push(m); return m;
    }
    function clearMarkers(kind) {
        for (let i = markers.length - 1; i >= 0; i--) { const m = markers[i]; if (kind && m.kind !== kind) continue; markerGroup.remove(m.obj); m.obj.material.dispose(); m.el?.remove(); markers.splice(i, 1); }
    }
    function clearGroup(g) { while (g.children.length) { const c = g.children.pop(); c.geometry?.dispose(); c.material?.dispose(); } }
    function setAlerts(alerts) {
        clearGroup(alertGroup); clearMarkers('alert');
        const seen = new Set();
        for (const a of alerts || []) {
            if (!a.geometry) continue;
            const key = `${a.event}:${a.onset}`; if (seen.has(key) && a.severity !== 'extreme') continue; seen.add(key);
            const polys = a.geometry.type === 'MultiPolygon' ? a.geometry.coordinates : [a.geometry.coordinates];
            let cx = 0, cy = 0, cz = 0, n = 0;
            for (const poly of polys) for (const ring of poly || []) {
                if (!Array.isArray(ring) || ring.length < 3) continue;
                const pts = ring.map(([lo, la]) => { const v = latLonToVec3(la, lo, 1.01); cx += v.x; cy += v.y; cz += v.z; n++; return v; });
                alertGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: SEV_COLOR[a.severity] || SEV_COLOR.unknown, transparent: true, opacity: 0.9 })));
            }
            if (n) addMarker(0, 0, 'alert', a.severity === 'extreme' || a.severity === 'severe' ? glow.red : glow.amber, a.severity === 'extreme' ? 0.09 : 0.065, a, `<b>${esc(a.event)}</b><span>${esc(a.area || '')}</span>`).obj.position.set(cx / n, cy / n, cz / n).normalize().multiplyScalar(1.012);
        }
        needRender = true;
    }
    function setStorms(cells) {
        clearMarkers('storm');
        for (const c of cells || []) addMarker(c.lat, c.lon, 'storm', glow.red, 0.07, c, `<b>${esc(t('globe.storm', 'Thunderstorm'))}</b><span>${c.wind != null ? Math.round(c.wind) + ' km/h' : ''}</span>`);
        needRender = true;
    }
    function setCities(cities) {
        clearMarkers('city');
        for (const c of cities || []) addMarker(c.lat, c.lon, 'city', glow.cyan, 0.028, c, `<b>${esc(c.name)}</b><span class="num">${c.temp != null ? Math.round(c.temp) + '°' : ''}</span>`);
        needRender = true;
    }
    function setLocation(lat, lon) { clearMarkers('loc'); if (lat != null) addMarker(lat, lon, 'loc', glow.cyan, 0.075, { lat, lon }, ''); needRender = true; }

    /* ---------- wind particles (forecast wind at the selected time) ---------- */
    const P = eco ? 0 : mini ? 500 : 1400, TRAIL = 5;
    const parts = Array.from({ length: P }, () => ({ lat: 0, lon: 0, life: 0, trail: Array.from({ length: TRAIL }, () => new THREE.Vector3()) }));
    const respawn = (p) => { p.lat = (Math.random() * 2 - 1) * 80; p.lon = Math.random() * 360 - 180; p.life = 0.5 + Math.random(); latLonToVec3(p.lat, p.lon, 1.01, p.trail[0]); p.trail.forEach(x => x.copy(p.trail[0])); };
    parts.forEach(respawn);
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(P * TRAIL * 6), pCol = new Float32Array(P * TRAIL * 6);
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    const particles = new THREE.LineSegments(pGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false }));
    particles.visible = particlesOn; scene.add(particles);
    const _pos = new THREE.Vector3(), _east = new THREE.Vector3(), _north = new THREE.Vector3(), _wind = new THREE.Vector3();
    function stepParticles(dt) {
        if (!particlesOn || !grid) return;
        const u = makeSampler(grid, 'wind', timeIdx), d = makeSampler(grid, 'windDir', timeIdx);
        const f = Math.min(3, dt * 60);
        for (let i = 0; i < P; i++) {
            const p = parts[i];
            const sp = u(p.lat, p.lon), dir = d(p.lat, p.lon);
            if (sp == null || dir == null || sp < 3) { p.life -= dt * 2; if (p.life <= 0) respawn(p); continue; }
            latLonToVec3(p.lat, p.lon, 1, _pos);
            _east.set(-Math.sin(p.lon * DEG), 0, -Math.cos(p.lon * DEG));
            _north.crossVectors(_pos, _east).normalize();                       // cross(normal, east) = north
            const rad = dir * DEG;                                              // meteorological "from" direction → blow the opposite way
            _wind.set(0, 0, 0).addScaledVector(_east, -Math.sin(rad)).addScaledVector(_north, -Math.cos(rad)).normalize();
            const step = (0.00012 + (sp / 100) * 0.0009) * f;
            _pos.multiplyScalar(1).addScaledVector(_wind, step).normalize();
            const ll = vec3ToLatLon(_pos); p.lat = ll.lat; p.lon = ll.lon;
            p.life -= dt * 0.25;
            if (Math.abs(p.lat) > 85 || p.life <= 0) { respawn(p); continue; }
            p.trail.pop(); p.trail.unshift(_pos.clone().multiplyScalar(1.01));
            const speed = Math.min(1, sp / 70);
            for (let k = 0; k < TRAIL; k++) {
                const a = p.trail[k], b = p.trail[Math.min(TRAIL - 1, k + 1)], o = i * TRAIL * 6 + k * 6;
                pPos[o] = a.x; pPos[o + 1] = a.y; pPos[o + 2] = a.z; pPos[o + 3] = b.x; pPos[o + 4] = b.y; pPos[o + 5] = b.z;
                const al = (1 - k / TRAIL) * (0.35 + 0.65 * speed);
                pCol[o] = pCol[o + 3] = 0.3 * al + 0.5 * al * speed; pCol[o + 1] = pCol[o + 4] = 0.85 * al; pCol[o + 2] = pCol[o + 5] = al;
            }
        }
        pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
    }

    /* ---------- textures (lazy, same-origin; stylised fallback if missing) ---------- */
    let loaded = 0;
    Promise.all([loadTexture(TEX.day, true, bump), loadTexture(TEX.night, true, bump), loadTexture(TEX.water, false, bump)]).then(([day, night, water]) => {
        if (disposed) return;
        if (day && night) { uniforms.dayMap.value = day; uniforms.nightMap.value = night; uniforms.waterMap.value = water || day; uniforms.texReady.value = 1; }
        else opts.onTextureFail?.();
        blank.dispose(); needRender = true;
    });
    function bump() { loaded++; opts.onProgress?.(loaded / 3); }

    /* ---------- controls ---------- */
    let dragging = false, px = 0, py = 0, pinch = 0, moved = 0;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const interact = () => { lastInteract = performance.now(); flying = null; needRender = true; };
    const zoom = (f) => { cam.tDist = Math.max(cam.minDist, Math.min(cam.maxDist, cam.tDist * f)); interact(); };
    const onDown = (e) => { dragging = true; px = e.clientX; py = e.clientY; moved = 0; el.setPointerCapture?.(e.pointerId); };
    const onMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
        const k = 0.0045 * (cam.dist - 0.8);
        cam.tTheta -= dx * k; cam.tPhi = Math.max(0.08, Math.min(Math.PI - 0.08, cam.tPhi - dy * k));
        interact();
    };
    const onUp = (e) => { dragging = false; if (moved < 8) pick(e); };
    const onWheel = (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); };
    const onTouch = (e) => { if (e.touches.length === 2) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) zoom(pinch / d); pinch = d; e.preventDefault(); } else pinch = 0; };
    function pick(e) {
        const r = el.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera); const hit = ray.intersectObject(earth)[0];
        if (hit) opts.onPick?.(vec3ToLatLon(hit.point.clone().normalize()), { clientX: e.clientX, clientY: e.clientY });
    }
    const onKey = (e) => {
        const k = 0.12; let used = true;
        if (e.key === 'ArrowLeft') cam.tTheta += k; else if (e.key === 'ArrowRight') cam.tTheta -= k;
        else if (e.key === 'ArrowUp') cam.tPhi = Math.max(0.08, cam.tPhi - k); else if (e.key === 'ArrowDown') cam.tPhi = Math.min(Math.PI - 0.08, cam.tPhi + k);
        else if (e.key === '+' || e.key === '=') zoom(0.85); else if (e.key === '-' || e.key === '_') zoom(1.18);
        else if (e.key === 'Home') { cam.tDist = 3.1; cam.tTheta = -0.6; cam.tPhi = 1.25; } else used = false;
        if (used) { e.preventDefault(); interact(); }
    };
    el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', () => { dragging = false; });
    el.addEventListener('wheel', onWheel, { passive: false }); el.addEventListener('touchmove', onTouch, { passive: false }); el.addEventListener('keydown', onKey);

    function flyTo(lat, lon, dist = 2.4) {
        const from = cam.theta, d = dAngle(from, -lon * DEG);
        flying = { t0: performance.now(), dur: 1400, fromTheta: from, fromPhi: cam.phi, fromDist: cam.dist, toTheta: from + d, toPhi: (90 - lat) * DEG, toDist: dist };
        lastInteract = performance.now() + 1700;
    }

    /* ---------- label projection ---------- */
    const v3 = new THREE.Vector3(), camDir = new THREE.Vector3();
    function projectLabels() {
        if (mini || !labelsOn) return;
        const r = el.getBoundingClientRect(), w = r.width, h = r.height, zoomedIn = cam.dist < 2.6;
        camDir.copy(camera.position).normalize();
        for (const m of markers) {
            if (!m.el) continue;
            const facing = latLonToVec3(m.data.lat ?? vec3ToLatLon(m.obj.position).lat, m.data.lon ?? vec3ToLatLon(m.obj.position).lon, 1).dot(camDir);
            const show = facing > 0.15 && (m.kind !== 'city' || m.data.major || zoomedIn);
            if (!show) { m.el.style.display = 'none'; continue; }
            v3.copy(m.obj.position).project(camera);
            if (v3.z > 1) { m.el.style.display = 'none'; continue; }
            m.el.style.display = ''; m.el.style.opacity = facing < 0.3 ? '0.55' : '1';
            m.el.style.transform = `translate(-50%,-100%) translate(${((v3.x + 1) / 2 * w).toFixed(1)}px,${((1 - v3.y) / 2 * h).toFixed(1)}px)`;
        }
    }

    /* ---------- resize ---------- */
    const fit = () => { const w = canvasHost.clientWidth || 300, h = canvasHost.clientHeight || 300; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); needRender = true; };
    const ro = new ResizeObserver(fit); ro.observe(canvasHost); fit();

    /* ---------- loop ---------- */
    const sun = new THREE.Vector3();
    function frame(ts) {
        if (disposed) return;
        raf = requestAnimationFrame(frame);
        if (!visible || document.hidden) { lastT = ts; return; }
        const dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016); lastT = ts;
        if (autoRotate && !flying && performance.now() - lastInteract > 2500) cam.tTheta -= dt * 0.07;
        if (flying) {
            const k = Math.min(1, (ts - flying.t0) / flying.dur), e = 1 - Math.pow(1 - k, 3);
            cam.theta = flying.fromTheta + (flying.toTheta - flying.fromTheta) * e; cam.phi = flying.fromPhi + (flying.toPhi - flying.fromPhi) * e; cam.dist = flying.fromDist + (flying.toDist - flying.fromDist) * e;
            cam.tTheta = cam.theta; cam.tPhi = cam.phi; cam.tDist = cam.dist;
            if (k >= 1) flying = null;
        } else {
            cam.theta += dAngle(cam.theta, cam.tTheta) * 0.18; cam.phi += (cam.tPhi - cam.phi) * 0.18; cam.dist += (cam.tDist - cam.dist) * 0.18;
        }
        camera.position.set(cam.dist * Math.sin(cam.phi) * Math.cos(cam.theta), cam.dist * Math.cos(cam.phi), cam.dist * Math.sin(cam.phi) * Math.sin(cam.theta));
        camera.lookAt(0, 0, 0);
        const s = subsolarPoint(new Date(opts.getTime ? opts.getTime() : Date.now()));
        sun.copy(latLonToVec3(s.lat, s.lon, 1)).normalize(); uniforms.sunDir.value.copy(sun);
        const pulse = 1 + 0.18 * Math.sin(ts / 260);
        for (const m of markers) if (m.kind === 'storm' || m.kind === 'alert') m.obj.scale.setScalar(m.base * pulse);
        if (particlesOn) stepParticles(dt);
        const animating = particlesOn || autoRotate || flying || markers.some(m => m.kind === 'storm' || m.kind === 'alert') || Math.abs(dAngle(cam.theta, cam.tTheta)) > 1e-4 || Math.abs(cam.tDist - cam.dist) > 1e-4 || Math.abs(cam.tPhi - cam.phi) > 1e-4;
        if (animating || needRender) { renderer.render(scene, camera); needRender = false; }
        projectLabels();
    }
    raf = requestAnimationFrame(frame);

    /* ---------- public API ---------- */
    const api = {
        el, flyTo, zoom,
        setLayer(key) { layerKey = key; refreshLayer(); },
        setGrid(g) { grid = g; refreshLayer(); if (stormsOn) setStorms(stormCells(grid, timeIdx)); },
        setTime(idx) { timeIdx = idx; refreshLayer(); if (stormsOn) setStorms(stormCells(grid, timeIdx)); needRender = true; },
        setStorms(on) { stormsOn = on; if (on) setStorms(stormCells(grid, timeIdx)); else clearMarkers('storm'); },
        setRadarAtlas,
        setAlerts, setCities, setLocation,
        setParticles(on) { particlesOn = !!on && P > 0; particles.visible = particlesOn; needRender = true; },
        setAutoRotate(on) { autoRotate = !!on; lastInteract = 0; },
        setLabels(on) { labelsOn = !!on; labelLayer.style.display = labelsOn ? '' : 'none'; needRender = true; },
        setActive(v) { visible = !!v; if (visible) { fit(); } },
        focus() { el.focus({ preventScroll: true }); },
        getView() { return { theta: cam.theta, phi: cam.phi, dist: cam.dist }; },
        setView(theta, phi, dist) { cam.tTheta = theta; cam.tPhi = phi; cam.tDist = dist; needRender = true; },
        renderer,
        destroy() {
            disposed = true; cancelAnimationFrame(raf); ro.disconnect();
            el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp); el.removeEventListener('wheel', onWheel); el.removeEventListener('touchmove', onTouch); el.removeEventListener('keydown', onKey);
            clearMarkers(); clearGroup(alertGroup);
            scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(mm => { Object.values(mm).forEach(v => v?.isTexture && v.dispose()); mm.dispose(); }); } });
            Object.values(glow).forEach(x => x.dispose()); Object.values(cmapCache).forEach(x => x.dispose());
            layerUniforms.dataTex.value?.dispose(); radarUniforms.atlas.value?.dispose();
            renderer.dispose(); renderer.forceContextLoss?.(); el.remove(); labelLayer.remove();
        },
    };
    return api;
}
