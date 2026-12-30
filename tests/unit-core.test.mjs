// Unit tests — core: settings, storage/consent, formatting, i18n, map math.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* ---- localStorage mock (settings.js / storage.js read it at import time) ---- */
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
  clear: () => mem.clear(),
};
const settings = (await import('../js/core/settings.js')).settings;
const storage = await import('../js/core/storage.js');
const fmt = await import('../js/core/format.js');
const i18n = await import('../js/core/i18n.js');
const slippy = await import('../js/ui/slippy.js');
// formatting, feels-like and astronomy now run in the Blood engine
const blood = await import('../js/blood.js');
blood.engineBytes(readFileSync(new URL('../blood/wx.wasm', import.meta.url)));
await blood.engine();

test('settings: schema coerces invalid values and rejects unknown keys', () => {
  settings.set('tempUnit', 'K'); assert.equal(settings.get('tempUnit'), 'C', 'invalid enum falls back to default');
  settings.set('refreshMinutes', 9999); assert.ok(settings.get('refreshMinutes') <= 120, 'int clamped to max');
  settings.set('fontSize', 'huge'); assert.equal(settings.get('fontSize'), 'medium');
  assert.throws(() => settings.get('nope'), /Unknown setting/);
  assert.throws(() => settings.set('nope', 1), /Unknown setting/);
});
test('settings: toggle + change notifications', () => {
  let seen = [];
  const un = settings.onChange('highContrast', (v) => seen.push(v));
  settings.set('highContrast', false); settings.toggle('highContrast'); settings.toggle('highContrast');
  assert.deepEqual(seen, [true, false]); un();
});
test('settings: nothing persists before storage consent', () => {
  mem.clear(); mem.delete('mw6:consent');
  settings.set('windUnit', 'mph');
  assert.equal(localStorage.getItem('mw6:settings'), null, 'no write without consent');
  storage.grantConsent();
  settings.set('windUnit', 'ms');
  assert.ok(localStorage.getItem('mw6:settings')?.includes('"ms"'), 'writes after consent');
  storage.denyConsent();
  assert.equal(localStorage.getItem('mw6:settings'), null, 'deny erases everything');
  assert.equal(storage.consentState(), 'denied');
});

test('units convert per settings', () => {
  settings.set('tempUnit', 'F'); assert.equal(fmt.fmtTemp(0), '32°');
  settings.set('tempUnit', 'C'); assert.equal(fmt.fmtTemp(21.4), '21°');
  settings.set('windUnit', 'ms'); assert.deepEqual(fmt.windParts(36), { value: '10.0', unit: 'm/s' });
  settings.set('windUnit', 'mph'); assert.equal(fmt.windParts(100).value, 62);
  settings.set('windUnit', 'kmh'); settings.set('precipUnit', 'in'); assert.equal(fmt.precipParts(25.4).value, '1.00');
  settings.set('precipUnit', 'mm'); settings.set('pressureUnit', 'inhg'); assert.equal(fmt.pressureParts(1013.25).value, '29.92');
  settings.set('pressureUnit', 'hpa');
});
test('time helpers: 12h→24h, clock format, day labels', () => {
  assert.equal(fmt.time12to24('12:30 AM'), '00:30'); assert.equal(fmt.time12to24('12:30 PM'), '12:30'); assert.equal(fmt.time12to24('06:05 pm'), '18:05'); assert.equal(fmt.time12to24('nope'), null);
  settings.set('timeFormat', '12'); assert.equal(fmt.fmtClock('00:05'), '12:05 AM'); assert.equal(fmt.fmtClock('18:30'), '6:30 PM');
  settings.set('timeFormat', '24'); assert.equal(fmt.fmtClock('9:05'), '09:05');
  assert.equal(fmt.dayLabel('2026-01-01', '2026-01-01'), 'Today'); assert.equal(fmt.dayLabel('2026-01-02', '2026-01-01'), 'Tomorrow');
  assert.equal(fmt.compassLabel(0), 'N'); assert.equal(fmt.compassLabel(90), 'E'); assert.equal(fmt.compassLabel(225), 'SW'); assert.equal(fmt.compassLabel(359), 'N');
  assert.equal(fmt.locWallClock(3600, new Date('2026-12-30T23:30:00Z')), '2026-12-31T00:30');
});
test('feels-like science only fires in its valid range', () => {
  assert.equal(fmt.windChill(15, 30), null, 'wind chill undefined above 10°C');
  assert.ok(fmt.windChill(-10, 40) < -10, 'wind chill below air temperature');
  assert.equal(fmt.heatIndex(20, 90), null, 'heat index undefined below 27°C');
  assert.ok(fmt.heatIndex(34, 80) > 34, 'heat index above air temperature');
  const c = fmt.feelsLikeCauses(-5, -12, 40, 60); assert.equal(c[0].type, 'wind');
});
test('subsolar point matches almanac equation-of-time references', () => {
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  assert.ok(near(fmt.subsolarPoint(new Date('2026-11-03T12:00:00Z')).lon, -4.1, 0.5));
  assert.ok(near(fmt.subsolarPoint(new Date('2026-02-11T12:00:00Z')).lon, 3.5, 0.5));
  assert.ok(near(fmt.subsolarPoint(new Date('2026-12-30T12:00:00Z')).lat, -23.1, 0.3));
  assert.ok(near(fmt.subsolarPoint(new Date('2026-06-21T12:00:00Z')).lat, 23.44, 0.3));
});
test('sunrise/sunset within ±4 minutes of almanac values; polar day/night detected', () => {
  const a = fmt.sunTimes(52.37, 4.9, '2026-12-30', 3600); assert.ok(Math.abs(+a.sunrise.slice(3) - 50) <= 4 && a.sunrise.startsWith('08'), a.sunrise); assert.equal(a.sunset, '16:35');
  const s = fmt.sunTimes(52.37, 4.9, '2026-06-21', 7200); assert.equal(s.sunrise, '05:18'); assert.equal(s.sunset, '22:06');
  assert.deepEqual(fmt.sunTimes(69.65, 18.96, '2026-12-30', 3600), { polar: 'night' });
  assert.deepEqual(fmt.sunTimes(69.65, 18.96, '2026-06-21', 7200), { polar: 'day' });
});
test('moon phase near a known full moon (2026-01-03)', () => {
  const m = fmt.moonPhase(new Date('2026-01-03T12:00:00Z')); assert.ok(Math.abs(m.phase - 0.5) < 0.04, String(m.phase)); assert.ok(m.illum > 0.95);
});
test('i18n: translations keep English placeholders and are non-empty strings', () => {
  const used = JSON.parse(readFileSync(new URL('./i18n-keys.json', import.meta.url)));
  const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
  for (const [loc, d] of Object.entries(i18n.DICT)) {
    assert.ok(Object.keys(d).length > 100, `${loc} has a meaningful dictionary`);
    for (const [k, v] of Object.entries(d)) {
      assert.equal(typeof v, 'string'); assert.ok(v.trim().length > 0, `${loc}:${k} empty`);
      assert.ok(!/[\u0000-\u001f]/.test(v), `${loc}:${k} has control characters`);
      if (used[k] != null) assert.equal(ph(v), ph(used[k]), `${loc}:${k} placeholders differ from English`);
    }
  }
});
test('i18n: locale detection and fallback', () => {
  assert.equal(i18n.detectLocale(), 'en');
  assert.equal(i18n.t('missing.key', 'Fallback {x}', { x: 1 }), 'Fallback 1');
});
test('slippy map math round-trips', () => {
  for (const [lat, lon] of [[0, 0], [35.68, 139.69], [-33.87, 151.21], [60, -120]]) {
    const x = slippy.lon2x(lon, 5), y = slippy.lat2y(lat, 5);
    assert.ok(Math.abs(slippy.x2lon(x, 5) - lon) < 1e-9 && Math.abs(slippy.y2lat(y, 5) - lat) < 1e-9);
  }
  assert.ok(Math.abs(slippy.lat2y(85.05112878, 3)) < 1e-6, 'top of the mercator world'); assert.ok(Math.abs(slippy.lat2y(-85.05112878, 3) - 8) < 1e-6, 'bottom');
});
