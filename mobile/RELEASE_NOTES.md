# BloodyWeather 6.0.0 for Android

**Blood Native app · arm64-v8a · minSdk 28 (Android 9+) · signed debug APK · no JavaScript, no WebView**

The whole app is written in Blood with Blood Native (Plasma). It reads the GPS, fetches **two independent forecasts** (Open-Meteo and MET Norway), blends them with the shared Blood engine, adds **official US National Weather Service alerts**, and schedules local alerts on the device. There is no server, no account, no analytics and no tracking.

## Download

- `BloodyWeather-6.0.0.apk` — install on an arm64 Android phone (Android 9 or newer).
- `BloodyWeather-6.0.0.apk.sha256` — SHA-256 checksum of the APK.

Package: `dev.bloodnative.plasma.bloodyweather` · version 6.0.0 · build 7 (versionCode 7).
Permissions: internet, fine + coarse location, notifications (optional, asked only when you enable alerts).

## What is new in 6.0.0
- **Two weather models, one consensus forecast.** The app asks Open-Meteo (high-resolution local models) and MET Norway (ECMWF + MEPS, no API key) at the same time. The shared `wx.blend` engine makes a weighted 60/40 blend of the current reading, the hours and the 7-day high/low. The hero card shows the sources and the model gap (for example `Consensus: Open-Meteo + MET Norway · model gap 0.4°`).
- **A second source, not only Open-Meteo.** If Open-Meteo is down or slow, MET Norway still gives the forecast. If MET Norway fails or takes longer than 12 seconds, Open-Meteo is used alone. The weather screen never stops on one provider.
- **Official US alerts.** For US locations the app asks the National Weather Service (`api.weather.gov`, public domain, no key) for active watches, warnings and advisories. They appear in a separate **OFFICIAL ALERTS · US NWS** section, the three most severe first. Severe official alerts also notify when alerts are on.
- **Safer weather codes.** When the models disagree, the more severe code wins: thunder beats ice, ice beats rain and snow, rain and snow beat fog, fog beats dry.
- **More air quality data.** Beside the US AQI the app now shows PM2.5, PM10 and the European AQI from the Copernicus CAMS data (Open-Meteo air quality, no key).
- **Visible data sources.** Every forecast shows its sources. Share text names the sources and adds the top official alert.
- The 5.0.0 work is included: wet bulb, humidex and UV lab line, encrypted saved place and alert switch, city search on every screen, share forecast, local severe alerts.

## Data sources (all key-free)
- Forecast: [Open-Meteo](https://open-meteo.com/) (CC-BY 4.0) and [MET Norway](https://api.met.no/) Locationforecast 2.0 (CC-BY 4.0 / NLOD).
- Air quality: Open-Meteo Air Quality (Copernicus CAMS, CC-BY 4.0).
- Official US alerts: [US National Weather Service](https://www.weather.gov/) (public domain).
- City search: Open-Meteo Geocoding (GeoNames, CC-BY 4.0).

MET Norway and NWS get an identifying User-Agent (`BloodyWeather/6.0.0` and the project link), as their terms require. No API key is used anywhere.

## Honest limits
- The APK contains only arm64-v8a native code. The Blood compiler emits android-arm64 only, so x86_64 emulators refuse it.
- The app is checked with 13 Blood app tests, 80 engine tests (including 7 new consensus, MET Norway and NWS tests) and `apksigner verify`. It was **not run on a real phone or an arm64 emulator** while building this release.
- Outside the US there is no key-free official alert feed in the app. The advisories shown there are derived from the forecast and are not official warnings.
- MET Norway has no precipitation probability, UV index or gusts. The blend keeps those values from Open-Meteo; when MET Norway is used alone the app computes feels-like and sun times in Blood.

## Privacy
- Coordinates go only to Open-Meteo, MET Norway and (for US positions only) api.weather.gov.
- The saved place is stored encrypted with an Android Keystore key (AES-256-GCM).
- No account, no cookies, no analytics, no push server. Alerts are local notifications only.
