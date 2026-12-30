// Static checks — syntax, module graph, security, privacy, honesty labels, PWA, a11y.
// These read the source tree directly; nothing here needs a browser or a network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => path.join(ROOT, p);
const read = (p) => readFileSync(rel(p), 'utf8');
const walk = (dir, out = []) => { for (const e of readdirSync(rel(dir), { withFileTypes: true })) { const p = dir === '.' ? e.name : `${dir}/${e.name}`; if (e.isDirectory()) { if (!/^(vendor|node_modules|\.git|fixtures|\.zcode-site)$/.test(e.name)) walk(p, out); } else out.push(p); } return out; };
const APP_FILES = walk('.').filter((f) => /\.(?:js|mjs|css|html|json|jsonc|blood|md|svg|toml|webmanifest|txt)$/i.test(f) && !/^(tests|scripts|docs|screenshots)\//.test(f) && f !== 'blood/wx.wasm');
const APP_JS = walk('js').filter((f) => f.endsWith('.js'));
const TEXT = Object.fromEntries(APP_FILES.map((f) => [f, read(f)]));

/* ---------------- 1. syntax + module graph ---------------- */
test('every JavaScript file parses (node --check)', () => {
  for (const f of [...APP_JS, 'sw.js']) execFileSync(process.execPath, ['--check', rel(f)], { stdio: 'pipe' });
});
test('every relative import in the module graph resolves to a real file', () => {
  const missing = [];
  for (const f of [...APP_JS, 'sw.js']) {
    const src = TEXT[f];
    for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g)) {
      const target = path.normalize(path.join(path.dirname(f), m[1]));
      if (!existsSync(rel(target))) missing.push(`${f} → ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});
test('index.html references only files that exist, and every CSS/JS file is referenced', () => {
  const html = TEXT['index.html'];
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((p) => !/^(https?:|data:|mailto:|#)/.test(p));
  for (const r of refs) assert.ok(existsSync(rel(r)), `index.html references ${r}`);
  const local = refs.filter((r) => /\.(css|js)$/.test(r));
  for (const f of [...APP_JS, ...walk('css')]) if (!f.endsWith('i18n-dict.js')) assert.ok(local.includes(f) || APP_JS.some((j) => TEXT[j].includes(`'./${path.basename(f)}'`) || TEXT[j].includes(`'../${path.basename(f)}'`) || TEXT[j].includes(`/${path.basename(f)}'`)), `${f} is unreachable`);
});

/* ---------------- 2. secrets + unsafe APIs ---------------- */
test('no secrets or credentials anywhere in the app tree', () => {
  const patterns = [
    /sk-[A-Za-z0-9]{20,}/, /AKIA[0-9A-Z]{16}/, /gh[pousr]_[A-Za-z0-9]{30,}/, /github_pat_[A-Za-z0-9_]{20,}/, /AIza[0-9A-Za-z_\-]{35}/, /xox[baprs]-[A-Za-z0-9-]{10,}/,
    /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/, /Bearer [A-Za-z0-9._\-]{24,}/,
    /\b(?:api[_-]?key|apikey|app[_-]?id|access[_-]?token|client[_-]?secret|secret[_-]?key|password)\s*[:=]\s*['"][A-Za-z0-9_\-]{12,}['"]/i,
  ];
  const hits = [];
  for (const [f, src] of Object.entries(TEXT)) for (const re of patterns) if (re.test(src)) hits.push(`${f}: ${re}`);
  assert.deepEqual(hits, []);
  assert.ok(!existsSync(rel('.env')), 'no .env file');
  const wr = TEXT['wrangler.jsonc'] || ''; assert.ok(!/"vars"\s*:\s*\{[^}]*\w+\s*:\s*"\w{12,}"/.test(wr), 'no embedded secrets in wrangler config');
  assert.equal(JSON.parse(TEXT['manifest.json']).name.includes('BloodyWeather'), true);
});
test('no eval / dynamic code / document.write / external script injection', () => {
  const bad = [];
  for (const f of [...APP_JS, 'sw.js']) {
    const src = TEXT[f];
    for (const re of [/\beval\s*\(/, /\bnew\s+Function\s*\(/, /\bdocument\.write\s*\(/, /\.insertAdjacentHTML\s*\(/, /\.outerHTML\s*=/, /setTimeout\s*\(\s*['"`]/, /setInterval\s*\(\s*['"`]/]) if (re.test(src)) bad.push(`${f}: ${re}`);
  }
  assert.deepEqual(bad, []);
  const html = TEXT['index.html'];
  assert.ok(!/<script[^>]*>\s*\S/.test(html.replace(/<script[^>]*src=[^>]*><\/script>/g, '')), 'no inline script blocks');
  assert.ok(!/<script[^>]*src="https?:/.test(html), 'no remote scripts');
  assert.ok(!/<iframe|<object|<embed/i.test(html), 'no frames or plugins');
});
test('innerHTML is only used in modules that import the esc() helper', () => {
  for (const f of APP_JS) if (/innerHTML\s*=/.test(TEXT[f])) assert.ok(/import\s*\{[^}]*\besc\b[^}]*\}\s*from\s*'\.\.\/core\/dom\.js'|import\s*\{[^}]*\besc\b[^}]*\}\s*from\s*'\.\/core\/dom\.js'/.test(TEXT[f]) || /function esc\(/.test(TEXT[f]), `${f} writes innerHTML without esc()`);
});

/* ---------------- 3. privacy contract ---------------- */
const PROVIDER_HOSTS = ['api.open-meteo.com', 'air-quality-api.open-meteo.com', 'archive-api.open-meteo.com', 'geocoding-api.open-meteo.com', 'api.met.no', 'api.weather.gov', 'api.rainviewer.com', 'tilecache.rainviewer.com', 'basemaps.cartocdn.com', 'api.bigdatacloud.net', 'ipwho.is', 'wttr.in'];
test('the app can only talk to the documented key-free providers', () => {
  // request targets + attribution hyperlinks + one input placeholder — nothing else may appear anywhere in the source
  const ATTRIBUTION_LINKS = ['open-meteo.com', 'www.ecmwf.int', 'www.met.no', 'wttr.in', 'www.weather.gov', 'www.rainviewer.com', 'www.openstreetmap.org', 'carto.com', 'api.example.com'];
  const hosts = new Set();
  for (const f of [...APP_JS, 'sw.js', 'index.html', ...walk('css')]) for (const m of TEXT[f].matchAll(/https:\/\/([a-z0-9.-]+)/g)) hosts.add(m[1]);
  assert.deepEqual([...hosts].filter((h) => !PROVIDER_HOSTS.includes(h) && !ATTRIBUTION_LINKS.includes(h)).sort(), [], 'undocumented host');
  for (const f of APP_JS) for (const m of TEXT[f].matchAll(/fetch(?:JSON)?\(\s*`?https:\/\/([a-z0-9.-]+)/g)) assert.ok(PROVIDER_HOSTS.includes(m[1]), `${f} requests ${m[1]}`);
  const csp = TEXT['index.html'].match(/Content-Security-Policy" content="([^"]+)"/)[1];
  const img = csp.match(/img-src ([^;]+)/)[1].split(' ').filter((s) => s.startsWith('https://')).map((s) => s.slice(8));
  assert.ok(img.every((h) => PROVIDER_HOSTS.includes(h)));
  const scriptTokens = csp.match(/script-src ([^;]+)/)[1].trim().split(/\s+/);
  assert.deepEqual(scriptTokens, ["'self'", "'wasm-unsafe-eval'"], 'script-src: same-origin scripts + WebAssembly, no JS eval');
  assert.match(csp, /object-src 'none'/); assert.match(csp, /base-uri 'self'/); assert.match(csp, /default-src 'self'/); assert.match(csp, /frame-ancestors|default-src 'self'/);
  assert.match(TEXT['index.html'], /<meta name="referrer" content="no-referrer">/);
});
test('every network request omits cookies and the referrer; all fetchers live in js/data (plus the Blood engine loader)', () => {
  for (const f of APP_JS) {
    const n = (TEXT[f].match(/\bfetch\s*\(/g) || []).length; if (!n) continue;
    // js/blood.js fetches exactly one thing: the same-origin Blood engine (blood/wx.wasm)
    assert.ok(f.startsWith('js/data/') || (f === 'js/blood.js' && /fetch\('blood\/wx\.wasm'/.test(TEXT[f]) && n === 1), `${f} calls fetch outside js/data`);
    if (f === 'js/blood.js') { assert.match(TEXT[f], /fetch\('blood\/wx\.wasm', \{ credentials: 'omit', referrerPolicy: 'no-referrer' \}\)/, 'the engine is fetched cookie-less'); continue; }
    assert.ok((TEXT[f].match(/credentials: 'omit'/g) || []).length >= n, `${f}: credentials omit`);
    assert.ok((TEXT[f].match(/referrerPolicy: 'no-referrer'/g) || []).length >= n, `${f}: referrer policy`);
  }
  assert.match(TEXT['js/core/assistant.js'], /credentials: 'omit', referrerPolicy: 'no-referrer'/, 'remote assistant request is cookie-less');
  assert.ok(TEXT['js/core/assistant.js'].includes("if (!/^https:\\/\\//i.test(base)) throw new Error('Endpoint must be an https URL');"), 'remote assistant refuses non-https endpoints');
  assert.match(TEXT['sw.js'], /url\.origin !== SCOPE\.origin/, 'service worker never touches other origins');
});
test('every provider fetcher flags HTTP 429 as rate limiting', () => {
  for (const f of ['js/data/openmeteo.js', 'js/data/metno.js', 'js/data/nws.js', 'js/data/geocoding.js', 'js/data/radar.js']) assert.match(TEXT[f], /status === 429\) \{ const e(?:rr)? = new Error\('rate-limited'\); e(?:rr)?\.rateLimited = true; throw e(?:rr)?; \}/, f);
});
test('storage discipline: one module touches localStorage; boot reads only; no cookies, no IndexedDB', () => {
  const WHITELIST = new Set(['js/core/storage.js', 'js/boot.js', 'js/data/cache.js', 'js/core/legal.js']);
  for (const f of APP_JS) if (/localStorage/.test(TEXT[f])) assert.ok(WHITELIST.has(f), `${f} touches localStorage`);
  assert.doesNotMatch(TEXT['js/data/cache.js'], /localStorage\./, 'cache.js only mentions localStorage in a comment');
  assert.doesNotMatch(TEXT['js/core/legal.js'], /localStorage\./, 'legal.js only mentions localStorage in the privacy copy');
  assert.ok(!/setItem|removeItem|\.clear\(/.test(TEXT['js/boot.js']), 'boot.js never writes');
  assert.match(TEXT['js/core/storage.js'], /if \(persisted\(\)\) rawSet/, 'writes are consent-gated');
  for (const f of [...APP_JS, 'index.html', 'sw.js']) assert.doesNotMatch(TEXT[f], /document\.cookie|indexedDB|sessionStorage/, f);
  assert.doesNotMatch(read('vendor/three/three.module.min.js'), /document\.cookie|indexedDB|localStorage/, 'vendored three.js touches no web storage');
});
test('no analytics, beacons, tags or third-party embeds', () => {
  for (const f of [...APP_FILES.map((x) => x), 'index.html']) if (TEXT[f] != null) assert.doesNotMatch(TEXT[f], /googletagmanager|google-analytics|gtag\(|facebook\.net|sentry|posthog|mixpanel|segment\.io|plausible|umami|hotjar|clarity\.ms|sendBeacon|<noscript><img/i, f);
  assert.doesNotMatch(TEXT['index.html'], /fonts\.googleapis|cdnjs|unpkg|jsdelivr|esm\.sh|skypack/, 'no CDN');
});

/* ---------------- 4. honesty about data ---------------- */
test('weather values are never random: simulations are seeded or cosmetic only', () => {
  for (const f of [...walk('js/data'), 'js/core/assistant.js', 'js/core/format.js', 'js/blood.js'].flat()) if (TEXT[f]) assert.doesNotMatch(TEXT[f], /Math\.random\(/, f);
  assert.match(TEXT['blood/src/garden.blood'], /pub fn rand\(seed: u64, salt: u64\) -> f64/, 'garden uses a seeded PRNG (Blood)');
  assert.match(TEXT['blood/src/garden.blood'], /let seed = hash_str\("\$\{month\}\|\$\{latq\}\|\$\{lonq\}"\)/);
  assert.doesNotMatch(TEXT['blood/src/garden.blood'], /Math\.random/, 'no JS randomness in the Blood source');
});
test('the UI distinguishes observations, model output, fallbacks, estimates and simulations', () => {
  const all = APP_JS.map((f) => TEXT[f]).join('\n');
  for (const s of ["'Nowcast (model)'", "'Observed'", "'not an official warning'", "'Saved data'", "'limited fallback'", "derived from the forecast"]) assert.ok(all.includes(s), `missing honesty label: ${s}`);
  assert.match(TEXT['js/data/providers.js'], /export function fillSunTimes/, 'fallbacks get computed sun times');
  // the fallback `limited: true` flags now live in the bridge mapper (js/blood.js), not the thin fetch wrappers
  assert.match(TEXT['js/blood.js'], /source: 'MET Norway', license: 'NLOD \/ CC-BY 4\.0', limited: true/); assert.match(TEXT['js/blood.js'], /source: 'US National Weather Service', license: 'Public domain', limited: true/); assert.match(TEXT['js/blood.js'], /source: 'wttr\.in', license: 'Custom', limited: true/, 'wttr.in bundle is flagged limited');
  assert.match(TEXT['js/data/providers.js'], /stale: true, offline: true, errors/, 'stale cache is labelled');
  assert.match(TEXT['js/views/garden.js'], /estimatedDays > 0/, 'estimated garden days are disclosed');
});
test('WMO code → text table covers every code the providers can emit (Blood component)', () => {
  const src = TEXT['blood/src/icons.blood'];
  for (const c of [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]) assert.ok(new RegExp(`^\\s*${c} => `, 'm').test(src), `code ${c}`);
  assert.match(TEXT['js/icons.js'], /iconSvgBlood/, 'weather icons render in the Blood engine');
});

/* ---------------- 5. PWA ---------------- */
test('manifest, icons and service worker shell are complete and consistent', () => {
  const man = JSON.parse(TEXT['manifest.json']);
  assert.equal(man.start_url, './'); assert.equal(man.scope, './'); assert.ok(man.name && man.short_name && man.theme_color && man.display === 'standalone');
  for (const ic of man.icons) { const p = rel(ic.src); assert.ok(existsSync(p), ic.src); if (ic.type === 'image/png') { const b = readFileSync(p); assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, ic.sizes, `${ic.src} declared ${ic.sizes}`); } }
  assert.ok(man.icons.some((i) => i.purpose === 'maskable'), 'maskable icon present');
  for (const s of man.shortcuts) assert.ok(existsSync(rel(s.icons[0].src)) && /^\.\/#\/\w+$/.test(s.url));
  const sw = TEXT['sw.js'];
  const shell = sw.match(/const SHELL = \[([\s\S]*?)\]\.map/)[1].match(/'([^']*)'/g).map((s) => s.slice(1, -1));
  for (const p of shell) assert.ok(existsSync(rel(p || 'index.html')), `shell asset ${p}`);
  for (const css of walk('css')) assert.ok(shell.includes(css), `${css} pre-cached`);
  assert.match(sw, /req\.mode === 'navigate'/, 'network-first navigation'); assert.match(sw, /caches\.keys\(\)/, 'old caches purged on activate');
});

/* ---------------- 6. accessibility + UX static checks ---------------- */
test('static accessibility contract in the shell', () => {
  const html = TEXT['index.html'];
  assert.match(html, /<html lang="en"/); assert.match(html, /class="skip" href="#main"/); assert.match(html, /<nav class="nav" aria-label="Primary"/); assert.match(html, /role="status" aria-live="polite"/);
  assert.match(html, /id="consent" role="dialog" aria-labelledby="consent-title" aria-describedby="consent-text"/);
  for (const m of html.matchAll(/<button\b[^>]*>/g)) assert.match(m[0], /type="/, `button without type: ${m[0]}`);
  for (const m of html.matchAll(/<input\b[^>]*>/g)) assert.match(m[0], /type="[^"]*"/);
  for (const m of html.matchAll(/<a\s([^>]*?)>([\s\S]*?)<\/a>/g)) { const attrs = m[1], text = m[2].replace(/<[^>]+>/g, '').trim(); assert.ok(/aria-label="[^"]+"/.test(attrs) || text.length > 0, `link "${(attrs.match(/href="([^"]*)"/) || [])[1]}" has an accessible name`); }
  for (const m of html.matchAll(/<canvas\b[^>]*>/g)) assert.match(m[0], /aria-label=|aria-hidden="true"/, 'canvas has a label or is hidden from assistive tech');
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});
test('every route has a view container and a nav link; every view module exists', () => {
  const html = TEXT['index.html'], app = TEXT['js/app.js'];
  const routes = [...app.matchAll(/register\('(\w+)', \(\) => import\('\.\/views\/(\w+)\.js'\)\)/g)];
  assert.ok(routes.length >= 7, `routes registered (${routes.length})`);
  for (const [, route, mod] of routes) { assert.ok(existsSync(rel(`js/views/${mod}.js`))); assert.match(html, new RegExp(`id="view-${route}"`), `container for ${route}`); }
  for (const m of html.matchAll(/data-nav="(\w+)"/g)) assert.ok(routes.some((r) => r[1] === m[1]), `nav link ${m[1]} has a route`);
});
test('CSS: no external loads, focus rings and reduced-motion are honoured', () => {
  const css = walk('css').map((f) => TEXT[f]).join('\n');
  assert.doesNotMatch(css, /@import|url\(\s*['"]?https?:/);
  assert.match(css, /prefers-reduced-motion/); assert.match(css, /:focus-visible/); assert.match(css, /prefers-contrast/);
  assert.match(css, /\[data-theme="light"\]/); assert.match(css, /\[data-accent="violet"\]/); assert.match(css, /\[data-glass="off"\]/);
});
test('i18n: Spanish covers the UI; partial locales keep core strings', async () => {
  const { DICT } = await import('../js/core/i18n-dict.js');
  const used = new Set(); for (const f of APP_JS) for (const m of TEXT[f].matchAll(/\bt\('([a-z][\w.]*)'/g)) used.add(m[1]);
  for (const m of TEXT['js/ui/assistant.js'].matchAll(/key: '([\w.]+)'/g)) used.add(m[1]);
  const lit = [...used];
  const es = DICT.es, missingEs = lit.filter((k) => !(k in es));
  assert.ok(lit.length > 350, `keys in use (${lit.length})`);
  assert.ok(missingEs.length / lit.length < 0.06, `Spanish coverage ${((1 - missingEs.length / lit.length) * 100).toFixed(1)}% — missing: ${missingEs.slice(0, 12).join(', ')}`);
  for (const loc of ['fr', 'de', 'hi']) assert.ok(Object.keys(DICT[loc]).length >= 150, `${loc} core dictionary`);
});

/* ---------------- 7. leftovers + documentation ---------------- */
test('no debug leftovers in shipped code', () => {
  for (const f of [...APP_JS, ...walk('css'), 'index.html', 'sw.js']) assert.doesNotMatch(TEXT[f], /console\.(log|debug)\(|\bdebugger\b|\bTODO\b|\bFIXME\b|XXX|HACK\b|localhost:8765|127\.0\.0\.1/, f);
  assert.ok(!APP_FILES.some((f) => /\.(tmp|bak|orig|log|core|zip)$/i.test(f)), 'no stray temp files');
  assert.ok(APP_FILES.every((f) => statSync(rel(f)).size < 1.6e6), 'no oversized files (the core dump is gone)');
});
test('vendored three.js carries its licence; README documents the no-key setup', () => {
  const lic = read('vendor/three/LICENSE'); assert.match(lic, /MIT License/);
  assert.match(read('vendor/three/three.module.min.js').slice(0, 900), /three\.js|Three\.js|MIT/i);
  const md = read('README.md');
  for (const s of [/no API key/i, /Open-Meteo/, /MET Norway/, /RainViewer/, /National Weather Service|api\.weather\.gov/, /install/i, /privacy/i, /audit/i]) assert.match(md, s, `README: ${s}`);
});
