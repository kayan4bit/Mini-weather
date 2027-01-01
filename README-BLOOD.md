# BloodyWeather — Blood build and test record (v7.0.0)

## Layout
- `blood/` — the shared Blood engine, 57 files, namespace `wx.*`. 89 engine tests.
  - New in 7.0.0: `brightsky.blood` (Bright Sky / DWD current-weather decoder)
    and `brightsky_tests.blood` (6 tests, including a real captured Berlin
    payload in `fixtures/brightsky-current-berlin.json`).
  - `blend.blood`: added `weighted(primary, second, w)` (any weight, accepts
    current-only observations), `retime(bundle, off_sec)` and a local-clock
    fallback in hourly matching. `consensus` is now `weighted(..., 0.4)` and
    keeps the 60/40 result.
  - `wttr.blood`: weather-code table now covers the full WorldWeatherOnline
    table (rain, snow, sleet, freezing rain, ice pellets, fog, thunder).
  - `fmt.blood`: `fixed(x, 4)` now emits 4 decimals. Before, digits=4 used a
    scale of 1 and rounded to whole degrees (with `.000`). Tests cover
    `52.5200`, `-74.0060`, `40.7128`, `4.9000`, `-0.0001`.
- `web/` — the all-Blood website as a Blood Native project. Unchanged in 7.0.0.
  - `web/src/main.blood` — state, update, views and 13 app tests.
  - `web/src/engine/` — 36 engine modules. The shared engine changes in
    `blood/src` were not synced into the website, so the live site is the same.
  - `web/scripts/sync-engine.sh` — list now also includes `brightsky` for a
    future web rebuild.
  - `web/index.html`, `web/blood-native.css`, `web/site.css`, `web/favicon.svg`
    — static shell and styles. No inline script, no app JavaScript.
  - `web/worker.js` — deploy plumbing only: serves the six files in `dist/`
    with security headers. It contains no app logic.
  - `web/scripts/build-web.sh` — syncs the engine, runs
    `blood-native export --project web dist`, shrinks `app.wasm` with
    `wasm-opt -Oz`, adds content hashes to asset names and `index.html`, and
    adds the shell files.
- `mobile/` — the Blood Native Android app (`src/main.blood`, 1493 lines, 38
  engine files) and the APK builds. Version 7.0.0, build 8 (versionCode 8).
  - New `mobile/scripts/build-apk.sh`: builds the same Blood Native Android
    app with size options (`--opt z --lto full`), R8 DEX shrinking, a stripped
    bridge library, `zip -9`, `zipalign` and `apksigner`, then copies the APK
    and `.sha256` to `mobile/build/`.

## Build and test
```sh
# Engine tests (89)
cd blood && blood test

# Android app (18 tests)
cd $HOME/blood-native
node packages/blood-native/bin/blood-native.mjs test --project <repo>/mobile

# Android APK
<repo>/mobile/scripts/build-apk.sh

# Web app tests — Blood Native test runner (website unchanged, not rerun for 7.0.0)
node packages/blood-native/bin/blood-native.mjs test --project <repo>/web
```
Mobile app test list: the 13 tests from 6.0.0, updated for the new fetch order,
plus 5 new tests:
- a slow second source does not block the first forecast (Open-Meteo shows at
  2.5 s, late MET Norway upgrades to the consensus);
- a failed first source does not stop the second source (Open-Meteo fails, the
  screen waits for MET Norway instead of ending early at 2.5 s);
- wttr.in arrives after the first display and blends 10%;
- Bright Sky adds a DWD observation in Germany (and sends 4-decimal coordinates);
- the cached forecast shows at once while it refreshes, then the network reply
  replaces it and the new cache is saved.

Engine test groups added in 7.0.0:
- `brightsky_tests`: condition/icon mapping, Germany coverage, real Berlin
  payload, clear-day payload, null weather object, malformed JSON.
- `blend_tests`: weighted third source (25%), current-only observation,
  `retime` alignment; plus the existing 60/40 consensus, `model_gap`, empty
  second, `solo`, real MET Norway payload and real NWS alert tests.
- `wttr_tests`: full WWO code map (including 149 haze), real Oslo payload,
  empty current condition, malformed JSON.
- `fmt_tests`: 4-decimal output assertions added.

## v7.0.0 Android app
- **Sources (all key-free)**:
  - Open-Meteo (base) + MET Norway Locationforecast 2.0 compact (ECMWF/MEPS):
    60/40 core consensus for current, hours and days.
  - wttr.in (`?format=j1`, WorldWeatherOnline): 10% added to the core blend for
    current, hourly (local-clock matched after `retime`) and daily rows.
  - Bright Sky (`api.brightsky.dev/current_weather`, DWD open data): inside
    Germany (lat 47.2..55.2, lon 5.5..15.5) only; 15% weight on current
    conditions; current-only, no hours or days.
  - Air quality: Open-Meteo Air Quality (unchanged).
  - Official US alerts: NWS `/alerts/active?point=lat,lon` (unchanged).
  - Weights after chaining: Open-Meteo + MET Norway + wttr.in = 54/36/10.
    With Bright Sky in Germany = 45.9/30.6/8.5/15.
- **Fallback**: OM fails → MET Norway alone (`solo` adds feels-like and sun
  times); MET fails → Open-Meteo alone; both fail → cached forecast if present,
  else error with retry. wttr.in and Bright Sky never block the first display.
- **Speed**:
  - All provider fetches are registered in the same draw and run in parallel.
  - `QuickDone` timer at 2.5 s: if one core source is done, build with it; the
    late core source upgrades in the background.
  - `WaitDone` timer at 7.0 s (was 12 s): marks missing sources done and fails
    over.
  - Cached forecast in `SavedState` (encrypted `secure` storage): on restore,
    `stage = "fetching"` with `days` already filled, so `draw_weather` shows
    the last forecast at once with “Updating forecast…”. New places clear old
    forecast data before saving, so the cache cannot belong to old coordinates.
  - Fresh forecast saved at the end of `apply_bundle`.
- **Size (bytes)**:

  | Part | 6.0.0 | 7.0.0 |
  |---|---:|---:|
  | APK | 820,067 | 480,099 |
  | classes.dex | 704,928 | 201,692 |
  | libbloodapp.so | 750,480 | 517,816 |
  | liblayout.so | 105,576 | 65,440 |
  | libbloodnative.so | 34,152 | 27,336 |

  - Blood libs built with `blood build ... --release --opt z --lto full`.
  - DEX built with R8 (`com.android.tools.r8.R8` from build-tools `d8.jar`),
    keep rule `-keep class dev.bloodnative.tour.** { *; }`; unreachable ZXing
    classes are removed.
  - Bridge compiled with `-O2 -ffunction-sections -fdata-sections
    -Wl,--gc-sections -Wl,--strip-all`.
  - APK zip uses `-9`; `extractNativeLibs=true` keeps libs compressed.
- **Accuracy fix**: 4-decimal coordinates for MET Norway, NWS, wttr.in and
  Bright Sky. In 6.0.0 `wx.fmt.fixed(lat, 4)` rounded to whole degrees, so
  those providers received coarse coordinates. Open-Meteo uses the full
  coordinates.
- **Live endpoint checks** (curl, 2027-01-01, exact app URLs with UA
  `BloodyWeather/7.0.0 (https://github.com/kayan4bit/Mini-weather)`):
  - MET Norway `?lat=52.3700&lon=4.9000` → 200, 41,938 bytes, 0.83 s.
  - wttr.in `/52.3700,4.9000?format=j1` → 200, 39,761 bytes, 0.84 s,
    `5°C Light rain` (code 296).
  - Bright Sky Berlin `?lat=52.5200&lon=13.4100` → 200, 1,624 bytes, 0.56 s,
    `5.8°C dry cloudy`.
  - NWS alerts `?point=40.7128,-74.0060` with `Accept: application/geo+json` →
    200, 232 bytes, 0 features at test time.
  - The earlier American and Berlin fixtures are real captured payloads
    (`wttr-oslo.json`, `met-oslo.json`, `brightsky-current-berlin.json`,
    `nws-alerts-real.json`, `nws-grid-nyc.json`).
- **APK checks**:
  - `aapt2 dump badging`: package `dev.bloodnative.plasma.bloodyweather`,
    versionCode 8, versionName 7.0.0, targetSdk 36, native-code arm64-v8a,
    permissions INTERNET, ACCESS_NETWORK_STATE, ACCESS_COARSE_LOCATION,
    ACCESS_FINE_LOCATION, POST_NOTIFICATIONS; label `bloodyweather`.
  - `apksigner verify --print-certs`: exit 0, v3 scheme true, v1/v2 false,
    certificate `CN=Tour Debug`, SHA-256
    `e3cd532aa5506cd514b973addbef4600db5d36c57f6b04c622933497e45bfeba` —
    same as 6.0.0, so in-place update works.
  - SHA-256 of `mobile/build/BloodyWeather-7.0.0.apk`:
    `2053c4b112c88dc739b0160740ad08e351c159243389cb2948f64e9a3c6ea5cf`.
  - Not run on a phone or an arm64 emulator: this x86_64 host cannot run an
    arm64 Android guest. Checked with 18 app tests, 89 engine tests, badging and
    signature checks.
- GitHub Release: <https://github.com/kayan4bit/Mini-weather/releases/tag/v7.0.0>

## Honest limits
- The site needs WebAssembly and a modern browser (Blood Native web runtime).
  The website is unchanged in 7.0.0: it still uses Open-Meteo only and is not
  part of the new size/source work.
- The Blood Native web host has no GPS and no notifications; the site therefore
  offers city search and an opt-in approximate IP button instead of GPS.
- Site UI was checked in a Chromium browser at a 390 px viewport in 5.0.0:
  welcome, search, live weather, Hours, 7 Days, Lab, More, dark and light
  themes, and saved-place restore after reload. Other browsers and sizes were
  not checked.
- The Android APK was not installed or run on a device.
- wttr.in is lower fidelity: 3 days, 3-hourly steps, no gusts, UV or rain
  chance. The blend keeps those fields from Open-Meteo. wttr receives only
  10% weight and never replaces the core pair.
- Bright Sky is current-only and Germany-only.
- MET Norway has no precipitation probability, UV index or gusts. The blend
  keeps those from Open-Meteo; when MET Norway is used alone the app computes
  feels-like and sun times in Blood.
- Outside the US there is no key-free official alert feed in the app. Forecast
  advisories are derived from the forecast and are not official warnings.
- R8 keeps all app Java classes for JNI/reflection safety. Only unreachable
  ZXing classes are removed. The APK still contains the Blood Native QR/camera
  Java code and its license file, even though BloodyWeather has no camera
  permission and does not use the camera or QR views.
- The APK is signed with the debug/tool key from the Blood Native build
  (`CN=Tour Debug`), same as 6.0.0. It is not a Play Store release key.

## Engine bug fixed in 7.0.0
- `wx.fmt.fixed(x, 4)` had no 4-decimal branch. It used `p = 1.0` and returned
  e.g. `52.000` for `52.37`, so 6.0.0 sent whole-degree coordinates to MET
  Norway and NWS (and the new wttr/Bright Sky URLs would have had the same
  bug). Fixed with a `10000.0` scale and a 4-digit fraction branch, with tests.
