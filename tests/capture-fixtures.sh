#!/usr/bin/env bash
# Re-capture real API responses used as test fixtures (all key-free providers).
# Usage: bash tests/capture-fixtures.sh
set -euo pipefail
mkdir -p "$(dirname "$0")/fixtures"; DIR="$(cd "$(dirname "$0")/fixtures" && pwd)"
UA="BloodyWeather/7.0 (open-source; github.com/kayan4bit/Mini-weather)"
j() { curl -sS -m 30 -A "$UA" "$2" -o "$DIR/$1"; echo "  $1 ($(wc -c < "$DIR/$1") bytes)"; }

D2=$(date -u -d "2 days ago" +%F); D0=$(date -u +%F)
echo "Capturing fixtures into $DIR"
j forecast.json        "https://api.open-meteo.com/v1/forecast?latitude=51.5074&longitude=-0.1278&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day,pressure_msl&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_sum,rain_sum,snowfall_sum,precipitation_hours,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant&timezone=auto&past_days=7&forecast_days=16"
j multi-current.json   "https://api.open-meteo.com/v1/forecast?latitude=52.52,48.85,35.68&longitude=13.41,2.35,139.69&current=temperature_2m,weather_code,wind_speed_10m,is_day"
j grid.json            "https://api.open-meteo.com/v1/forecast?latitude=0,15,-15&longitude=0,30,-30&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,relative_humidity_2m,pressure_msl,cloud_cover,visibility&forecast_days=2&past_days=1&temporal_resolution=hourly_6&timeformat=unixtime"
j air-quality.json     "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=51.5074&longitude=-0.1278&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,uv_index&timezone=auto"
j archive.json         "https://archive-api.open-meteo.com/v1/archive?latitude=51.5074&longitude=-0.1278&start_date=$D2&end_date=$D0&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,snowfall_sum,sunshine_duration,wind_speed_10m_max&timezone=auto"
j geocode-search.json  "https://geocoding-api.open-meteo.com/v1/search?name=paris&count=5&language=en&format=json"
j reverse-geocode.json "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=51.5074&longitude=-0.1278&localityLanguage=en"
j radar-maps.json      "https://api.rainviewer.com/public/weather-maps.json"
j nws-point-alerts.json "https://api.weather.gov/alerts/active?point=38.9,-77.0"
curl -sS -m 40 -A "$UA" "https://api.weather.gov/alerts/active" | python3 -c "
import sys, json
d = json.load(sys.stdin)
feats = [f for f in d.get('features', []) if f.get('geometry')][:25]
out = {'title': d.get('title'), 'features': feats}
json.dump(out, open('$DIR/nws-alerts-sample.json', 'w'))
print('  nws-alerts-sample.json (thinned to', len(feats), 'features with geometry)')"

# ---- the Blood engine's own fixtures (also mirrored under blood/fixtures) ----
# MET Norway requires a UA that identifies the app; wttr.in wants an explicit
# format; NWS gridpoints is a two-step (points → grid forecast).
BLOOD_DIR="$(cd "$(dirname "$0")/../blood/fixtures" && pwd)"
b() { curl -sS -m 30 -A "$UA" "$2" -o "$BLOOD_DIR/$1"; echo "  blood/fixtures/$1 ($(wc -c < "$BLOOD_DIR/$1") bytes)"; }
b met-oslo.json  "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=59.91&lon=10.75"
b wttr-oslo.json "https://wttr.in/Oslo?format=j1"
b nws-points-nyc.json "https://api.weather.gov/points/40.7128,-74.0060"
GRID=$(curl -sS -m 30 -A "$UA" "https://api.weather.gov/points/40.7128,-74.0060" | python3 -c "import sys,json; print(json.load(sys.stdin)['properties']['forecastGridData'])")
b nws-grid-nyc.json "$GRID"
curl -fsSL "$GRID" -o "$DIR/nws-grid-nyc.json"
cp "$BLOOD_DIR/met-oslo.json" "$BLOOD_DIR/wttr-oslo.json" "$DIR/"
cp "$DIR/forecast.json" "$BLOOD_DIR/forecast.json" 2>/dev/null || true
echo "Done."
