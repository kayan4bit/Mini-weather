# BloodyWeather — Blood build and test record (v5.0.0)

## Layout
- `blood/` — the shared Blood engine, 52 files, namespace `wx.*`. 71 engine tests.
- `web/` — the all-Blood website as a Blood Native project.
  - `web/src/main.blood` — state, update, views and 13 app tests.
  - `web/src/engine/` — 36 engine modules copied from `blood/src` by
    `web/scripts/sync-engine.sh` (same copy as the Android app).
  - `web/index.html`, `web/blood-native.css`, `web/site.css`, `web/favicon.svg`
    — static shell and styles. No inline script, no app JavaScript.
  - `web/worker.js` — deploy plumbing only: serves the six files in `dist/`
    with security headers. It contains no app logic.
  - `web/scripts/build-web.sh` — syncs the engine, runs
    `blood-native export --project web dist`, shrinks `app.wasm` with
    `wasm-opt -Oz`, adds content hashes to asset names and `index.html`, and
    adds the shell files.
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
copy briefing, units and theme persist, tabs (hours, days, lab), popular city
chips start a search in one tap.

## v5.0.0 website build (hardened and faster)
- `dist/app.wasm` — Blood compiled to WebAssembly, shrunk by `wasm-opt -Oz`:
  864,918 bytes raw, 293,989 bytes gzip (was 912,037 / 307,345).
- `dist/runtime.<hash>.js` — Blood Native web runtime: 89,700 bytes raw,
  24,752 bytes gzip.
- Content-hashed names for runtime, styles and favicon; `data-version` on
  `<html>` points the runtime at `app.wasm?<hash>`. The worker sends
  `Cache-Control: public, max-age=31536000, immutable` for all of them and
  `no-cache` only for `index.html`.
- `<link rel="modulepreload">` for the runtime and `<link rel="preload"
  as="fetch" crossorigin="anonymous">` for `app.wasm`; one wasm download only
  (checked in the browser network log).
- Air quality now loads at the same time as the forecast (`stage == fetching`).
  Measured in the browser: both requests start in the same millisecond, one
  round trip less than before.
- Welcome screen shows "Popular cities" chips: London, New York, Tokyo, Paris.
- CSP (meta + header): `default-src 'self'; script-src 'self'
  'wasm-unsafe-eval'; script-src-attr 'none'; style-src 'self'
  'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'
  https://api.open-meteo.com https://air-quality-api.open-meteo.com
  https://geocoding-api.open-meteo.com https://ipwho.is; worker-src 'none';
  manifest-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none';
  form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests`.
- Worker also sends HSTS, COOP, CORP, `X-Frame-Options: DENY`,
  `X-XSS-Protection: 0`, `nosniff`, `Referrer-Policy: no-referrer`,
  `X-Permitted-Cross-Domain-Policies: none` and `Permissions-Policy` with
  geolocation/camera/microphone/payment/usb/interest-cohort off. It returns 405
  with `Allow: GET, HEAD` for other methods and 404 for any other path.
- Files served: `/`, `/index.html`, `/app.wasm`, and hashed names
  `/runtime.<12hex>.js`, `/blood-native.<12hex>.css`, `/site.<12hex>.css`,
  `/favicon.<12hex>.svg`.
- Site: <https://bloodyweather.freebuff.site>. Production check in Chromium: welcome
  on screen 0.47 s after navigation with the assets in browser cache; forecast
  and air quality requests started in the same millisecond; one wasm request.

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
