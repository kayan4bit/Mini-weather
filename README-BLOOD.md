# BloodyWeather — Blood build and test record (v6.0.0)

## Layout
- `blood/` — the shared Blood engine, 55 files, namespace `wx.*`. 80 engine tests.
  - New in 6.0.0: `blend.blood` (consensus blend, model gap, fallback helpers)
    and `blend_tests.blood` (5 synthetic tests + 2 real-payload tests).
  - `metno.blood` (MET Norway Locationforecast 2.0 compact decoder) and
    `nws.blood` (US National Weather Service alert decoder) were synced into
    the mobile app for the first time.
- `web/` — the all-Blood website as a Blood Native project. Unchanged in 6.0.0.
  - `web/src/main.blood` — state, update, views and 13 app tests.
  - `web/src/engine/` — 36 engine modules copied from `blood/src` by
    `web/scripts/sync-engine.sh`, whose list now also includes `blend`.
  - `web/index.html`, `web/blood-native.css`, `web/site.css`, `web/favicon.svg`
    — static shell and styles. No inline script, no app JavaScript.
  - `web/worker.js` — deploy plumbing only: serves the six files in `dist/`
    with security headers. It contains no app logic.
  - `web/scripts/build-web.sh` — syncs the engine, runs
    `blood-native export --project web dist`, shrinks `app.wasm` with
    `wasm-opt -Oz`, adds content hashes to asset names and `index.html`, and
    adds the shell files.
- `mobile/` — the Blood Native Android app (`src/main.blood`, 1216 lines, 37
  engine files) and the APK builds. Version 6.0.0, build 7 (versionCode 7).

## Build and test
```sh
# Web app tests — Blood Native test runner
cd $HOME/blood-native
node packages/blood-native/bin/blood-native.mjs test --project <repo>/web

# Web build → dist/
./web/scripts/build-web.sh

# Engine tests (80)
cd blood && blood test

# Android app (13 tests)
node packages/blood-native/bin/blood-native.mjs test --project <repo>/mobile
```
Mobile app test list: 5.0.0 tests (welcome/search, hero, hours, days, lab,
alerts, saved place, share, units, errors) plus 6.0.0 tests: consensus blend
of Open-Meteo and MET Norway, MET-only fallback, provider timeout, US NWS
official alert and notify, and air details (PM2.5, PM10, EU AQI).

New engine tests in `blood/src/blend_tests.blood`: `pick_code` severity order,
60/40 consensus (current, hourly matched by UTC hour across clock offsets,
daily high/low), `model_gap`, empty second source, `solo` with feels-like and
sun times, real MET Norway payload (`fixtures/met-oslo.json`), real NWS alert
payload (`fixtures/nws-alerts-real.json`).

## v6.0.0 Android app
- **Sources**: Open-Meteo (60%) + MET Norway Locationforecast 2.0 compact
  (40%), no API key. Blended current reading, hourly rows and daily high/low.
  Full fields stay from Open-Meteo (gusts, UV, rain chance, visibility).
  MET Norway and NWS requests send the User-Agent `BloodyWeather/6.0.0
  (https://github.com/kayan4bit/Mini-weather)`, as their terms require.
- **Fallback**: Open-Meteo fails → MET Norway alone (feels-like and sun times
  computed in Blood by `wx.feels` and `wx.astro`). MET Norway fails or both
  take more than 12 s → Open-Meteo alone. Both fail → error with retry.
- **Official US alerts**: `https://api.weather.gov/alerts/active?point=lat,lon`
  only for positions inside the NWS area (`wx.nws.in_nws_area`). Top 3 by
  severity in a separate **OFFICIAL ALERTS · US NWS** section. Severe alerts
  notify once (`nws-<id>` tag).
- **Air quality**: Open-Meteo Air Quality request adds `current=us_aqi,pm2_5,
  pm10,european_aqi`; the UI shows PM2.5, PM10 and the EU AQI.
- **Live endpoint checks** (curl, 2027-01-01): MET Norway exact app URL for
  New York (`?lat=40.7128&lon=-74.0060`) → 200 with 90 steps and
  `clearsky_night`; NWS `/alerts/active?point=40.7128,-74.0060` → 200 (0
  features); NWS national active alerts → 200 (543 features, first is a Severe
  Thunderstorm Warning); Open-Meteo air quality exact URL → 200 with
  `us_aqi 20, pm2_5 4.7, pm10 8.4, european_aqi 35`.
- `mobile/build/BloodyWeather-6.0.0.apk` — SHA-256 in the `.sha256` file
  beside it.
- GitHub Release: <https://github.com/kayan4bit/Mini-weather/releases/tag/v6.0.0>
- Not run on a phone or an arm64 emulator: this x86_64 host cannot run an
  arm64 Android guest. Checked with `blood check` / Blood Native tests,
  13 app tests, 80 engine tests, `aapt2 dump badging` and `apksigner verify`.

## Honest limits
- The site needs WebAssembly and a modern browser (Blood Native web runtime).
  The website is unchanged in 6.0.0: it still uses Open-Meteo only.
- The Blood Native web host has no GPS and no notifications; the site therefore
  offers city search and an opt-in approximate IP button instead of GPS.
- Site UI was checked in a Chromium browser at a 390 px viewport in 5.0.0:
  welcome, search, live weather, Hours, 7 Days, Lab, More, dark and light
  themes, and saved-place restore after reload. Other browsers and sizes were
  not checked.
- The Android APK was not installed or run on a device.
- MET Norway has no precipitation probability, UV index or gusts. The blend
  keeps those from Open-Meteo; when MET Norway is used alone the app computes
  feels-like and sun times in Blood.
- Outside the US there is no key-free official alert feed in the app. Forecast
  advisories are derived from the forecast and are not official warnings.

## Engine bug fixed in 5.0.0
- `wx.fmt.fixed(x, 3)` treated 3 digits as 0 digits (it only had scales for 0,
  1 and 2). The web app uses its own `coord()` three-decimal formatter for
  request URLs, so coordinates are always rounded correctly.
