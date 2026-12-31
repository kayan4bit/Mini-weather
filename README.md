# BloodyWeather — the 3D global weather platform, written in Blood

**An interactive 3D Earth with live global weather. Every computation — every
normaliser, forecast insight and garden — is written in
[Blood](https://blood-lang.org) and compiled to WebAssembly.**

BloodyWeather pairs a WebGL 3D globe with a real meteorological engine:
multi-provider open data with an honest fallback chain, Doppler radar, air
quality, official alerts, a weather-grown garden and a roast machine. The
visual identity follows the Blood language's dark crimson aesthetic.

**No API keys. No cookies. No tracking. No ads. No accounts. Your device fetches
the data directly from the providers.**

![BloodyWeather](icons/icon.svg)

## The architecture — Blood all the way down

```
┌──────────────────────────────────────────────────────────────────┐
│  blood/                          the engine — 100% Blood           │
│    src/providers.blood             Open-Meteo JSON → typed bundle │
│    src/metno.blood                 MET Norway symbol/time decode  │
│    src/nws.blood                   NWS alerts + gridpoints        │
│    src/wttr.blood                   wttr.in j1 (all-string values) │
│    src/chrono.blood                 civil dates, ISO/12h/durations│
│    src/astro.blood                   subsolar, sun times, moon     │
│    src/feels.blood                   wind chill + heat index      │
│    src/insights.blood                outfit, windows, advisories   │
│    src/garden.blood                  the weather garden           │
│    src/roast.blood                   the roast machine            │
│    src/bridge.blood                  the wasm export surface       │
│    wx.wasm                           built engine (~470 KB)        │
├──────────────────────────────────────────────────────────────────┤
│  js/                             the browser platform layer        │
│    blood.js                          the bridge to wx.wasm         │
│    data/*.js                         fetching, caching, fallbacks  │
│    views/*.js                          the UI, WebGL globe, charts │
│    sw.js                            offline shell                  │
└──────────────────────────────────────────────────────────────────┘
```

Every normaliser and every piece of advice math runs inside the Blood engine:
Open-Meteo, MET Norway, wttr.in and NWS gridpoints decoding, astronomy,
feels-like science, activity windows, daily briefings, derived advisories,
the garden and the roast. JavaScript fetches (with `credentials: 'omit'`,
`referrerPolicy: 'no-referrer'`), renders, and owns the browser-only APIs —
WebGL, the service worker, geolocation — which no compiled language replaces.

`blood test` runs the engine's 48 fixture- and almanac-verified tests natively;
`node --test tests/` runs the 68 app tests, which load `wx.wasm` and exercise
the real engine.

## Install and develop

No build step, no dependencies, no configuration:

```sh
git clone https://github.com/kayan4bit/Mini-weather
cd Mini-weather
bash scripts/setup.sh               # restore the sha256-pinned vendor assets
bash blood/scripts/build.sh          # build the engine (needs Blood 0.0.28+ and Clang 16+)
python3 -m http.server 8000     # any static server
open http://localhost:8000
```

That's the whole setup. There are no API keys to obtain and no environment
variables to set — every provider is key-free (see below). The
[engine CI](.github/workflows/engine.yml) builds `wx.wasm` and restores the
vendored assets on every push, so a fresh clone is usually already runnable.

## The providers — all open, all key-free

Your browser talks to the providers directly. Nothing proxies through us.

| Provider | Provides | Licence |
|---|---|---|
| **Open-Meteo** | Primary forecast: hourly + 16-day, cross-checked against ECMWF IFS | CC-BY 4.0 |
| **MET Norway** (Yr) | Fallback forecast, Nordic-RR | NLOD / CC-BY 4.0 |
| **US National Weather Service** | Official severe alerts + US fallback | Public domain |
| **RainViewer** | Doppler radar composites + nowcast | Free tier |
| **CARTO** (OSM data) | Dark radar basemap tiles | ODbL data / free tiles |
| **Open-Meteo Archive** (ERA5) | Historical weather for the garden | CC-BY 4.0 |
| **Open-Meteo Geocoding** | City search | CC-BY 4.0 |
| **BigDataCloud** | Reverse geocoding for GPS locate | Free tier |
| **ipwho.is** | Opt-in only: approximate location when GPS is denied (off by default) | Free tier |
| **wttr.in** | Last-resort text weather | Custom |

If a provider is down or rate-limited, the app says so honestly — a badge
shows which source produced the data and whether it is a limited fallback or
stale cache. Simulated things (the garden's plant layout, the roast machine,
soundscapes) are labelled as such; they never masquerade as measurements.

## The features

- **3D Earth** — day/night shading from the real subsolar point, city lights,
  atmospheric glow, stars, 7 weather layers (temperature, precipitation, wind,
  pressure, humidity, clouds, visibility), animated wind particles, storm
  cells, NWS warning polygons, radar overlay, fly-to search, timeline.
- **Real location** — GPS when you allow it. Coordinates are rounded to
  about 110 m before any request. If GPS is denied, you search for a place —
  an IP-based city estimate is opt-in in Settings → Privacy.
- **Share & read aloud** — copy or share a plain-text weather summary, or
  let the browser read the briefing out loud (on-device speech, no network).
- **Weather lab** — 20 Blood modules on the dashboard: dew point, wet bulb,
  humidex, Beaufort, UV burn time, pressure trend, hydration, running, cycling,
  stargazing, laundry, sleep, pollen, paint drying, fishing and mood.
- **Forecasts** — interactive hourly chart, 16-day detail, feels-like science
  with physical causes, UV guidance, air quality (CAMS), 10-day calendar,
  travel planner, history with CSV export.
- **Alerts** — official NWS warnings (US) with polygons on the globe, plus
  clearly-labelled forecast-derived advisories elsewhere.
- **The Weather Garden** — a plot that grows from the *real* weather of the
  current month at your location: frost, heat, storms and drought leave marks,
  and the layout is deterministic so everyone in the same place sees the same
  garden. Three robots keep the log.
- **The Roast Machine** — 175,200 deterministic insults; ~35% of burns weave
  in the actual sky over you.
- **Assistant** — answers about your actual data; optional remote model
  (bring your own https endpoint, key stored only with consent).
- **PWA** — installable, offline shell, cached last-known weather.
- **Privacy** — consent-gated storage, no cookies, no analytics, erase-all,
  opt-in IP location, rounded coordinates, cached weather expires after 7
  days, full in-app Privacy Notice and Terms of Service.
- **Security** — strict Content-Security-Policy (meta + worker header), pinned
  SHA-256 of the Blood WebAssembly engine, no third-party scripts or CDNs,
  no-referrer and no-sniff headers, HSTS, frame denial, validated storage.
- **Android app** — a Blood Native APK (no JavaScript, no WebView) with the
  same Blood engine: live weather, 7 days, air quality, advisories, local
  severe-alert notifications, encrypted last-place memory, share and city
  search. Releases: <https://github.com/kayan4bit/Mini-weather/releases>
- **Full i18n** — English and Spanish; French, German, Hindi cores.

## Testing

```sh
cd blood && blood test          # 71 engine tests (almanac + real fixtures)
cd .. && node --test tests/     # 68 site tests, including the wasm engine
cd mobile && blood test         # 10 Android app tests (Blood Native)
```

Engine tests verify sunrise/sunset against USNO almanac values, the real
52 KB Open-Meteo fixture, the real MET Norway, wttr.in and NWS payloads,
garden determinism and roast combinatorics. App tests cover units, i18n
placeholders, the provider fallback chain, static security/privacy/a11y
checks, and the wasm bridge.

See [AUDIT_REPORT.md](AUDIT_REPORT.md) for the audit passes and their findings.

## Licence & credits

Weather data by Open-Meteo, MET Norway, the US National Weather Service,
RainViewer and BigDataCloud. Map data © OpenStreetMap contributors, tiles by
CARTO. Globe rendering by self-hosted three.js. Typefaces: Inter and Space
Grotesk (self-hosted subsets). The engine is written in Blood
([blood-lang.org](https://blood-lang.org)).
