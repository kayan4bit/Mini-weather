# BloodyWeather 7.0 — weather written in Blood

Live weather for the whole planet: current conditions, the next 24 hours, 7 days,
air quality, forecast advisories and a 14-card weather lab. Every line of app
code on the website and on Android is **Blood**, built with **Blood Native**.

- **Website**: <https://bloodyweather.freebuff.site> — a Blood Native web app
  (`app.wasm` + the Blood Native runtime). No JavaScript framework. No
  three.js. No service worker. No external fonts, images or scripts.
  The website is unchanged in 7.0.0.
- **Android**: Blood Native (Plasma) APK, arm64-v8a, version 7.0.0 build 8.
  Releases: <https://github.com/kayan4bit/Mini-weather/releases>
- **Engine**: 57 Blood files in `blood/src` (89 tests). The Android app uses 38
  `wx.*` modules; the website uses 36 (unchanged). Forecast decoding, consensus
  blending, advisories, comfort, UV, wind, pressure, pollen, laundry,
  stargazing, fishing, garden, roast, and more.

## Why it is fast
- One WebAssembly file and one small runtime file. Nothing else loads.
- `app.wasm` is shrunk with `wasm-opt -Oz` at build time: 865 KB raw, 294 KB
  gzipped. The runtime is 90 KB raw, 25 KB gzipped.
- Every asset name carries a content hash, so the browser keeps it forever
  (`Cache-Control: immutable`). A new build changes the hash and the URL.
- `runtime.js` is module-preloaded and `app.wasm` is preloaded while the HTML
  parses, so both download at once.
- Air quality loads beside the forecast, not after it (one less round trip).
- No 3D globe, no map tiles, no icon fonts, no client-side framework. Views are
  drawn by Blood Native straight to the DOM.

On Android in 7.0.0:
- All five requests (Open-Meteo, MET Norway, air quality, wttr.in, plus Bright
  Sky in Germany or NWS in the US) start in the same frame.
- The first forecast shows when the core pair answers, or after 2.5 seconds
  when one of them is back. A late answer upgrades the blend in the background.
- The wait cap is 7 seconds (was 12).
- The last forecast is cached in encrypted storage. The next open shows it at
  once while the network refreshes.
- The APK is 480,099 bytes (was 820,067 in 6.0.0). The DEX is shrunk with R8
  and the Blood libraries use `--opt z --lto full`.

## Security and privacy
- Strict Content-Security-Policy in both the HTML meta tag and the worker
  header: `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`,
  `script-src-attr 'none'`, `frame-src 'none'`, `upgrade-insecure-requests`.
  No inline scripts, no inline event handlers, no remote scripts.
- `connect-src` allows only `'self'` and the four provider hosts:
  `api.open-meteo.com`, `air-quality-api.open-meteo.com`,
  `geocoding-api.open-meteo.com`, `ipwho.is`.
- HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, COOP, CORP, `Permissions-Policy` (no camera,
  microphone, geolocation, payment or USB).
- No cookies, no analytics, no server logic, no accounts. The deploy worker
  serves six static files and adds headers. All app logic is in Blood.
- Website coordinates are rounded to 3 decimals before every request.
  `ipwho.is` is called only when the user taps "Find me by IP (approximate)".
  It is never called in the background.
- The Android app sends coordinates only to Open-Meteo, MET Norway and wttr.in
  for the forecast, to Bright Sky only inside Germany, and to api.weather.gov
  only for US positions. The saved place, alert switch and last forecast are
  stored encrypted with AES-256-GCM through the Android Keystore. No WebView,
  no JavaScript, no push server.
- Saved website data stays in the browser: one key `blood-native:bw` holds the
  last place, saved places (max 20), unit choices and theme. "Erase all saved
  data" in the More tab removes it after a confirmation. Invalid saved records
  are dropped on load.

## The website (all Blood)
```
web/
  src/main.blood      the whole site: state, update, views, tests (all Blood)
  src/engine/         36 wx.* Blood modules synced from blood/src (unchanged)
  src/package.blood   Blood Native package
  index.html          static shell (loads runtime.js, no inline script)
  blood-native.css    Blood Native web framework styles
  site.css            page frame styles
  worker.js           deploy plumbing: serves dist/ with security headers
  scripts/build-web.sh
```
The site has five tabs, drawn by Blood Native from Blood state:

- **Now** — city search, popular city chips (one tap), hero (temperature, feels-like cause, high/low, UV,
  sunrise/sunset, humidity dots, cloud, air quality), six reading tiles
  (wind, humidity, pressure with 3-hour trend, UV, visibility, rain chance),
  advisories, Refresh, Share and Copy buttons, Save this place.
- **Hours** — next 24 hours with conditions, rain chance and temperature.
- **7 Days** — week rows with weekday names, high/low, rain chance, sun times,
  UV, rain total and the best day outdoors.
- **Lab** — 14 readings: comfort (dew point, wet bulb, humidex), wind, UV,
  pressure, hydration, running, cycling, stargazing, laundry, sleep, pollen,
  painting, fishing and mood.
- **More** — saved places (open/remove), units (°C/°F, km/h/mph), theme
  (Dark dot matrix / Light paper), privacy details, erase all data, about.

## Android app (all Blood)
`mobile/src/main.blood` (1493 lines + 38 engine files) is a Blood Native app.
New in 7.0.0:

- **Four key-free forecast sources.**
  - Open-Meteo + MET Norway make the 60/40 core blend.
  - wttr.in adds a third global forecast (WorldWeatherOnline data), blended at
    10% after the core mix for current, hourly and daily values.
  - Bright Sky (German DWD open data) adds a station observation at 15% for
    current conditions inside Germany. It has no hours or days, so those stay
    from the full forecasts.
  - If Open-Meteo fails, MET Norway is used alone; if MET Norway fails,
    Open-Meteo is used alone. If both fail, the app shows an error or the cached
    forecast.
- **Fewer waits.** All requests start together. The first forecast shows when
  the core pair answers, or after 2.5 seconds if only one is back. Late answers
  upgrade the blend. The total wait cap is 7 seconds.
- **Instant cached start.** The last forecast sits in the encrypted saved
  record and shows immediately while the refresh runs.
- **Smaller and cheaper to run.** 480,099 bytes (6.0.0: 820,067). DEX
  201,692 bytes (was 704,928); `libbloodapp.so` 517,816 bytes (was 750,480);
  `liblayout.so` 65,440 (was 105,576); `libbloodnative.so` 27,336 (was 34,152).
- **Exact coordinates.** The shared formatter now supports 4 decimals.
  MET Norway, NWS, wttr.in and Bright Sky get 4-decimal coordinates. In 6.0.0
  those requests were rounded to whole degrees.
- **Correct wttr.in weather codes.** The full WorldWeatherOnline code table is
  mapped to WMO codes. Haze code 149 maps to a fog-like code.
- **Official US alerts.** For US positions the app asks the National Weather
  Service (`api.weather.gov`, public domain, no key). The three most severe
  alerts show in a separate **OFFICIAL ALERTS · US NWS** section. Severe official
  alerts also notify when alerts are on.
- **Air quality.** US AQI, PM2.5, PM10 and EU AQI from Open-Meteo Air Quality.
- The 5.0.0 work stays: wet bulb/humidex/UV lab line, encrypted saved place and
  alert switch, city search on every screen, share forecast, local severe alerts.

The latest APK is `mobile/build/BloodyWeather-7.0.0.apk` (SHA-256 in the
`.sha256` file beside it). A GitHub Actions workflow
`.github/workflows/release.yml` publishes the tag `v<version>` and the release
with the APK and checksum whenever the app version changes.

## Build and test
```sh
# Web (needs Blood 0.0.28, Clang and wasm-ld, and a blood-native checkout)
./web/scripts/build-web.sh          # writes dist/
cd $HOME/blood-native
node packages/blood-native/bin/blood-native.mjs test --project <repo>/web

# Engine
cd blood && blood test              # 89 engine tests

# Android app (18 tests)
node packages/blood-native/bin/blood-native.mjs test --project <repo>/mobile

# Android APK (size optimized: --opt z --lto full, R8, stripped bridge)
./mobile/scripts/build-apk.sh       # writes mobile/build/BloodyWeather-7.0.0.apk
```
See README-BLOOD.md for the detailed Blood build and test record.

## Data
All data sources are key-free.

- **Android app**: forecast from [Open-Meteo](https://open-meteo.com/)
  (CC-BY 4.0), [MET Norway](https://api.met.no/) Locationforecast 2.0
  (CC-BY 4.0 / NLOD) and [wttr.in](https://wttr.in/) (WorldWeatherOnline);
  current observation inside Germany from [Bright Sky](https://brightsky.dev/)
  (DWD open data, CC-BY 4.0). Air quality from Open-Meteo Air Quality
  (Copernicus CAMS, CC-BY 4.0). Official US alerts from the
  [US National Weather Service](https://www.weather.gov/) (public domain), for
  US positions only. City search from Open-Meteo Geocoding.
- **Website**: Open-Meteo for forecast, air quality and geocoding, as in 5.0.0.
- Approximate IP location, only on request, comes from ipwho.is.
- Forecast advisories are derived from the forecast and are not official
  weather warnings. Outside the US there is no key-free official alert feed in
  the app.

## Licence & credits
Engine and apps written in Blood ([blood-lang.org](https://blood-lang.org)).
UI runtime and layout by Blood Native. Weather data by Open-Meteo, MET Norway,
wttr.in (WorldWeatherOnline) and Bright Sky (DWD). US alerts by the US National
Weather Service.
