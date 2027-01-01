# BloodyWeather 7.0.0 for Android

**Blood Native app · arm64-v8a · minSdk 28 (Android 9+) · same debug key as 6.0.0 · no JavaScript, no WebView**

The whole app is written in Blood with Blood Native (Plasma). It reads the GPS, fetches **four independent weather sources without any API key**, blends them with the shared Blood engine, adds **official US National Weather Service alerts**, and schedules local alerts on the device. There is no server, no account, no analytics and no tracking.

## Download

- `BloodyWeather-7.0.0.apk` — install on an arm64 Android phone (Android 9 or newer). It upgrades 6.0.0 in place (same signing key).
- `BloodyWeather-7.0.0.apk.sha256` — SHA-256 checksum of the APK.

Package: `dev.bloodnative.plasma.bloodyweather` · version 7.0.0 · build 8 (versionCode 8).
Permissions: internet, network state, fine + coarse location, notifications (optional, asked only when you enable alerts).

## What is new in 7.0.0

- **More sources, all key-free.**
  - [Open-Meteo](https://open-meteo.com/) — base forecast (high-resolution local models).
  - [MET Norway](https://api.met.no/) Locationforecast 2.0 — independent ECMWF/MEPS cross-check. Open-Meteo and MET Norway form the 60/40 core blend.
  - [wttr.in](https://wttr.in/) — a third global forecast (WorldWeatherOnline data). It is blended at 10% after the core mix, for the current reading, the hours and the days.
  - [Bright Sky](https://brightsky.dev/) — open data from the German weather service DWD. Inside Germany, its station observation is blended at 15% into the current reading. Hours and days stay from the full forecasts.
  - US National Weather Service alerts stay as before. Air quality still comes from Open-Meteo (Copernicus CAMS) with PM2.5, PM10 and EU AQI.
- **Faster first forecast.** All requests start at the same time. The screen shows a forecast when Open-Meteo and MET Norway answer, or at 2.5 seconds if only one of them is back. A late answer then upgrades the blend in the background. The total wait cap is 7 seconds (was 12).
- **Instant open from cache.** The last forecast is cached inside the encrypted saved record. On the next open it shows at once with “Updating forecast…”, while the network refresh runs. When the refresh fails, the cached forecast stays with a clear notice.
- **Much smaller APK.** 480,099 bytes, down from 820,067 bytes in 6.0.0 (about 41% smaller).
  - Blood native code is built with `--opt z --lto full`: `libbloodapp.so` 517,816 bytes (was 750,480).
  - `classes.dex` is shrunk with R8: 201,692 bytes (was 704,928).
  - `liblayout.so` 65,440 bytes (was 105,576); `libbloodnative.so` 27,336 bytes (was 34,152).
- **More accurate coordinates.** The shared formatter now supports 4 decimals. MET Norway, NWS, wttr.in and Bright Sky requests use 4-decimal coordinates (about 11 m). In 6.0.0 the 4-decimal formatter rounded those requests to whole degrees. Open-Meteo still gets the full coordinates.
- **Better wttr.in decoding.** The wttr weather-code table now covers the full WorldWeatherOnline table (rain, snow, sleet, freezing rain, ice pellets, fog, thunder). Haze code 149 maps to a fog-like code instead of overcast.
- **Clearer source lines.** The hero card names every source that is in the blend and shows the largest current model gap. Share text names the sources too.
- 6.0.0 features stay: consensus weather codes (the more severe code wins), fallback to MET Norway or Open-Meteo, official US alerts section with notifications, wet bulb/humidex/UV line, encrypted saved place and alerts switch, city search on every screen, share forecast.

## Data sources (all key-free)

- Forecast core: Open-Meteo (CC-BY 4.0) + MET Norway Locationforecast 2.0 (CC-BY 4.0 / NLOD), 60/40.
- Extra forecast: wttr.in (data from WorldWeatherOnline), 10% of the running blend.
- Germany current observation: Bright Sky (DWD open data, CC-BY 4.0), 15% of the current reading.
- Air quality: Open-Meteo Air Quality (Copernicus CAMS, CC-BY 4.0).
- Official US alerts: US National Weather Service (public domain).
- City search: Open-Meteo Geocoding (GeoNames, CC-BY 4.0).

MET Norway, NWS, wttr.in and Bright Sky get an identifying User-Agent (`BloodyWeather/7.0.0` and the project link). No API key is used anywhere.

## Honest limits

- The APK contains only arm64-v8a native code. The Blood compiler emits android-arm64 only, so x86_64 emulators refuse it.
- The app is checked with 18 Blood app tests, 89 engine tests, live endpoint checks with curl, `aapt2 dump badging` and `apksigner verify`. It was **not run on a real phone or an arm64 emulator** while building this release.
- wttr.in has lower fidelity: 3 days, 3-hourly steps, no gusts/UV/rain-chance fields. The blend keeps those fields from Open-Meteo, and wttr gets only 10%.
- Bright Sky is a current observation only and covers Germany only. It never supplies hours or days.
- If Open-Meteo and MET Norway both fail, the app shows an error (or the cached forecast when one exists). wttr.in and Bright Sky are add-ons, not a replacement for the core pair.
- Outside the US there is no key-free official alert feed in the app. The advisories shown there are derived from the forecast and are not official warnings.
- The debug signing key is the same one used for 6.0.0 (`CN=Tour Debug`), so Android accepts it as an in-place update. It is not a Play Store release key.

## Privacy

- Coordinates go only to Open-Meteo, MET Norway and wttr.in for the forecast; to Bright Sky only inside Germany; and to api.weather.gov only for US positions (alerts).
- The saved place, alert switch and last forecast are stored encrypted with an Android Keystore key (AES-256-GCM).
- No account, no cookies, no analytics, no push server. Alerts are local notifications only.
- The website is unchanged in 7.0.0 and still uses Open-Meteo only.
