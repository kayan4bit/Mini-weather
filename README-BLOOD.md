# BloodyWeather — Blood build and test record (v5.0.0)

## Layout
- `blood/` — the shared Blood engine, 52 files, namespace `wx.*`. 71 engine tests.
- `web/` — the all-Blood website as a Blood Native project.
  - `web/src/main.blood` — state, update, views and 12 app tests.
  - `web/src/engine/` — 36 engine modules copied from `blood/src` by
    `web/scripts/sync-engine.sh` (same copy as the Android app).
  - `web/index.html`, `web/blood-native.css`, `web/site.css`, `web/favicon.svg`
    — static shell and styles. No inline script, no app JavaScript.
  - `web/worker.js` — deploy plumbing only: serves the six files in `dist/`
    with security headers. It contains no app logic.
  - `web/scripts/build-web.sh` — syncs the engine, runs
    `blood-native export --project web dist`, and adds the shell files.
- `mobile/` — the Blood Native Android app (`src/main.blood`, 921 lines) and
  the APK builds. Version 5.0.0, build 6 (versionCode 6).

## Build and test
```sh
# Web app tests (12) — Blood Native test runner
cd $HOME/blood-native
node packages/blood-native/bin/blood-native.mjs test --project <repo>/web

# Web build → dist/
./web/scripts/build-web.sh

# Engine tests (71)
cd blood && blood test

# Android app (10 tests + check)
node packages/blood-native/bin/blood-native.mjs test --project <repo>/mobile
```
Web app test list: welcome brand + saved place restore, real Open-Meteo
geocoding shape + save, bad payload error + retry, failed refresh keeps the
last forecast, approximate IP opt-in, failing IP service message, save/open/
remove place, corrupt saved record ignored, erase confirm + forget, share and
copy briefing, units and theme persist, tabs (hours, days, lab).

## v5.0.0 website build
- `dist/app.wasm` — the Blood app compiled to WebAssembly (~912 KB raw,
  289 KB over the wire with gzip).
- `dist/runtime.js` — Blood Native web runtime (89 KB raw, 28 KB over the wire).
- `dist/index.html`, `dist/blood-native.css`, `dist/site.css`,
  `dist/favicon.svg`, `dist/freebuff-worker.js`.
- Full screen build: `runtime.js` 323 ms, `app.wasm` 389 ms in the cold-load
  test over the preview proxy; DOM complete 854 ms; live Berlin weather on
  screen about 1.4 s after navigation start.
- CSP (meta + header): `default-src 'self'; script-src 'self'
  'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
  font-src 'self'; connect-src 'self' https://api.open-meteo.com
  https://air-quality-api.open-meteo.com https://geocoding-api.open-meteo.com
  https://ipwho.is; worker-src 'none'; manifest-src 'none'; object-src 'none';
  base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
- Worker also sends HSTS, COOP, CORP, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: no-referrer`, `X-Permitted-Cross-Domain-Policies: none` and
  `Permissions-Policy` with geolocation/camera/microphone/payment/usb off.
- Only paths served: `/`, `/index.html`, `/app.wasm`, `/runtime.js`,
  `/blood-native.css`, `/site.css`, `/favicon.svg`. Everything else is 404.
- Site: <https://bloodyweather.freebuff.site>

## v5.0.0 Android app
- `mobile/build/BloodyWeather-5.0.0.apk` —
  SHA-256 `e080185c816bdb7827e6ce45264c98d648717f8a6139eebaaa62e6ff8aed3943`
- GitHub Release: <https://github.com/kayan4bit/Mini-weather/releases/tag/v5.0.0>
- New since 4.1.0: wet bulb, humidex (with band) and UV band on the main card.
- Still not run on a phone or an arm64 emulator: this x86_64 host cannot run an
  arm64 Android guest. Checked with `blood check`, 10 Blood app tests and
  `apksigner verify`; badging shows version 5.0.0, versionCode 6, arm64-v8a.

## Engine bug fixed in 5.0.0
- `wx.fmt.fixed(x, 3)` treated 3 digits as 0 digits (it only had scales for 0,
  1 and 2). The web app uses its own `coord()` three-decimal formatter for
  request URLs, so coordinates are always rounded correctly.

## Honest limits
- The site needs WebAssembly and a modern browser (Blood Native web runtime).
- The Blood Native web host has no GPS and no notifications; the site therefore
  offers city search and an opt-in approximate IP button instead of GPS.
- Site UI was checked in a Chromium browser at a 390 px viewport: welcome,
  search, live weather, Hours, 7 Days, Lab, More, dark and light themes, and
  saved-place restore after reload. Other browsers and sizes were not checked.
- The Android APK was not installed or run on a device.
