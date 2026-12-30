/**
 * icons.js — hand-crafted animated SVG icon set
 *
 * Zero emoji. Weather glyphs are composed scenes (sun, moon, clouds, rain…)
 * animated via CSS in styles.css. UI icons are 24×24 stroke glyphs.
 */
'use strict';

/* ============================================================
   WEATHER ICONS (64×64 composed scenes)
   ============================================================ */

export const WI = {
  sun: `<g class="wi-sun-glyph">
    <g class="wi-sun-rays">
      ${[...Array(12)].map((_, i) => {
        const a = (i * 30) * Math.PI / 180;
        const x1 = 32 + Math.cos(a) * 21, y1 = 32 + Math.sin(a) * 21;
        const x2 = 32 + Math.cos(a) * 27, y2 = 32 + Math.sin(a) * 27;
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" />`;
      }).join('')}
    </g>
    <circle class="wi-sun-core" cx="32" cy="32" r="13" />
  </g>`,

  moon: `<g class="wi-moon-glyph">
    <circle class="wi-moon-halo" cx="34" cy="30" r="16" />
    <path class="wi-moon-crescent" d="M42 16a17 17 0 1 0 6 26 14 14 0 1 1-6-26z" />
    <circle class="wi-moon-crater" cx="30" cy="30" r="2.4" />
    <circle class="wi-moon-crater" cx="36" cy="38" r="1.7" />
    <circle class="wi-moon-crater" cx="27" cy="38" r="1.2" />
  </g>`,

  cloud: `<path class="wi-cloud-glyph" d="M20 42a9 9 0 0 1 .8-18 13 13 0 0 1 24.4-3.2A9.5 9.5 0 0 1 46 42z" />`,

  cloudSun: `<g>
    <g class="wi-cloudsun-star"><circle class="wi-sun-core" cx="24" cy="22" r="8" />
    ${[...Array(8)].map((_, i) => {
      const a = (i * 45) * Math.PI / 180;
      const x1 = 24 + Math.cos(a) * 11, y1 = 22 + Math.sin(a) * 11;
      const x2 = 24 + Math.cos(a) * 15, y2 = 22 + Math.sin(a) * 15;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" />`;
    }).join('')}</g>
    <path class="wi-cloud-glyph" d="M26 48a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 49 48z" />
  </g>`,

  cloudMoon: `<g>
    <path class="wi-moon-crescent wi-cloudmoon-star" d="M30 12a11 11 0 1 0 4 17 9 9 0 1 1-4-17z" />
    <path class="wi-cloud-glyph" d="M26 50a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 49 50z" />
  </g>`,

  clouds: `<g>
    <path class="wi-cloud-glyph wi-cloud-back" d="M16 34a7 7 0 0 1 .6-13.8A10 10 0 0 1 35 17a7.4 7.4 0 0 1 .5 17z" />
    <path class="wi-cloud-glyph wi-cloud-front" d="M24 48a9 9 0 0 1 .8-17.6 13 13 0 0 1 24.2-3.2A9.4 9.4 0 0 1 50 48z" />
  </g>`,

  fog: `<g>
    <path class="wi-cloud-glyph" d="M20 36a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 46 36z" />
    <g class="wi-fog-lines">
      <line x1="18" y1="44" x2="50" y2="44" />
      <line x1="22" y1="50" x2="46" y2="50" />
      <line x1="18" y1="56" x2="50" y2="56" />
    </g>
  </g>`,

  drizzle: `<g>
    <path class="wi-cloud-glyph" d="M20 38a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 46 38z" />
    <g class="wi-drops">
      <line class="wi-drop d1" x1="26" y1="42" x2="24" y2="50" />
      <line class="wi-drop d2" x1="34" y1="42" x2="32" y2="52" />
      <line class="wi-drop d3" x1="42" y1="42" x2="40" y2="49" />
    </g>
  </g>`,

  rain: `<g>
    <path class="wi-cloud-glyph" d="M20 38a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 46 38z" />
    <g class="wi-drops">
      <line class="wi-drop d1" x1="25" y1="42" x2="22" y2="56" />
      <line class="wi-drop d2" x1="33" y1="42" x2="30" y2="58" />
      <line class="wi-drop d3" x1="41" y1="42" x2="38" y2="54" />
      <line class="wi-drop d4" x1="29" y1="42" x2="27" y2="52" />
      <line class="wi-drop d5" x1="37" y1="42" x2="35" y2="52" />
    </g>
  </g>`,

  sleet: `<g>
    <path class="wi-cloud-glyph" d="M20 38a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 46 38z" />
    <g class="wi-drops">
      <line class="wi-drop d1" x1="24" y1="42" x2="21" y2="55" />
      <line class="wi-drop d3" x1="40" y1="42" x2="37" y2="53" />
    </g>
    <g class="wi-flakes">
      <circle class="wi-flake f1" cx="31" cy="48" r="1.8" />
      <circle class="wi-flake f2" cx="33" cy="54" r="1.4" />
      <circle class="wi-flake f3" cx="30" cy="58" r="1.1" />
    </g>
  </g>`,

  snow: `<g>
    <path class="wi-cloud-glyph" d="M20 38a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 46 38z" />
    <g class="wi-flakes">
      <circle class="wi-flake f1" cx="25" cy="46" r="2" />
      <circle class="wi-flake f2" cx="33" cy="49" r="2.6" />
      <circle class="wi-flake f3" cx="41" cy="46" r="2" />
      <circle class="wi-flake f4" cx="29" cy="56" r="1.6" />
      <circle class="wi-flake f5" cx="38" cy="57" r="2.2" />
      <circle class="wi-flake f6" cx="33" cy="61" r="1.3" />
    </g>
  </g>`,

  thunder: `<g>
    <path class="wi-cloud-glyph wi-cloud-dark" d="M20 36a8 8 0 0 1 .7-16 11.5 11.5 0 0 1 21.6-2.8A8.4 8.4 0 0 1 46 36z" />
    <path class="wi-bolt" d="M33 38l-7 12h6l-4 12 13-16h-7l5-8z" />
    <g class="wi-drops">
      <line class="wi-drop d1" x1="23" y1="42" x2="21" y2="50" />
      <line class="wi-drop d3" x1="43" y1="42" x2="41" y2="50" />
    </g>
  </g>`,
};

/** WMO weather code → icon key. */
export function weatherIconKey(code, isDay = true) {
  const c = Number(code) || 0;
  if (c === 0) return isDay ? 'sun' : 'moon';
  if (c === 1 || c === 2) return isDay ? 'cloudSun' : 'cloudMoon';
  if (c === 3) return 'clouds';
  if (c === 45 || c === 48) return 'fog';
  if (c === 56 || c === 57 || c === 66 || c === 67) return 'sleet';
  if (c >= 51 && c <= 55) return 'drizzle';
  if (c >= 61 && c <= 65) return 'rain';
  if (c >= 71 && c <= 77) return 'snow';
  if (c >= 80 && c <= 82) return 'rain';
  if (c === 85 || c === 86) return 'snow';
  if (c >= 95) return 'thunder';
  return isDay ? 'cloudSun' : 'cloudMoon';
}

/** Render a weather icon as an inline SVG string. */
export function weatherIcon(code, isDay = true, cls = '') {
  const key = weatherIconKey(code, isDay);
  return `<svg class="wi ${key}${cls ? ' ' + cls : ''}" viewBox="0 0 64 64" role="img" aria-hidden="true" focusable="false">${WI[key]}</svg>`;
}

/** WMO weather code → short description. */
export function weatherDescription(code) {
  const c = Number(code) || 0;
  const map = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
    56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain',
    65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow',
    73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers',
    81: 'Showers', 82: 'Violent showers', 85: 'Snow showers', 86: 'Heavy snow showers',
    95: 'Thunderstorm', 96: 'Thunderstorm · hail', 99: 'Severe thunderstorm · hail',
  };
  return map[c] || 'Unknown';
}

/* ============================================================
   UI ICONS (24×24 stroke glyphs, lucide-style)
   ============================================================ */

export const UI_PATHS = {
  search:   `<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>`,
  locate:   `<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/>`,
  refresh:   `<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>`,
  bell:      `<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>`,
  settings:  `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`,
  shield:    `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>`,
  palette:   `<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.68-.75 1.68-1.68 0-.44-.16-.85-.44-1.15a1.64 1.64 0 0 1-.44-1.15c0-.93.75-1.69 1.68-1.69h1.98c3.5 0 6.34-2.87 6.34-6.41C21.8 5.41 17.31 2 12 2z"/>`,
  close:     `<path d="M18 6 6 18M6 6l12 12"/>`,
  chevronR:  `<path d="m9 18 6-6-6-6"/>`,
  chevronD:  `<path d="m6 9 6 6 6-6"/>`,
  heart:     `<path d="M19 14c1.5-1.4 3-3.1 3-5.3A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .7-4.5 2.3C10.5 3.7 9.3 3 7.5 3A5.5 5.5 0 0 0 2 8.7c0 2.2 1.5 3.9 3 5.3l7 6.6z"/>`,
  star:      `<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8l-6.2 3.3L7 14.2 2 9.3l6.9-1z"/>`,
  pin:       `<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>`,
  wind:      `<path d="M9.6 4.6A2 2 0 1 1 11 8H2m10.6 11.4A2 2 0 1 0 14 16H2m15.7-8.7A2.5 2.5 0 1 1 19.5 12H2"/>`,
  droplet:   `<path d="M12 2.7 6.7 8A8 8 0 1 0 17.3 8z"/>`,
  gauge:     `<path d="M15.6 2.8a10 10 0 1 0 5.9 8.5"/><path d="M12 12 16 8"/>`,
  eye:       `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>`,
  sunrise:   `<path d="M12 2v6m-5-3 5 5 5-5M2 16h20M5 20h14M4.2 11.2l1.4 1.4M18.4 12.6l1.4-1.4"/>`,
  sunset:    `<path d="M12 10V4m-5 5 5-5 5 5M2 16h20M5 20h14M4.2 11.2l1.4 1.4M18.4 12.6l1.4-1.4"/>`,
  cloudPct:  `<path d="M17.5 19a4.5 4.5 0 1 0-.9-8.9 7 7 0 1 0-13 2.4"/><path d="M8 17v3M12 16v5M16 17v3"/>`,
  thermo:    `<path d="M14 4v10.5a4 4 0 1 1-8 0V4a2 2 0 0 1 4 0v10.5a2.5 2.5 0 0 0 4 0"/>`,
  sunrise2:  `<path d="M12 2v8m4-4-4 4-4-4M2 16h20M5 20h14M4.2 10.2l1.4 1.4M18.4 11.6l1.4-1.4"/>`,
  compass:   `<circle cx="12" cy="12" r="10"/><path class="icon-needle" d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>`,
  clock:     `<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>`,
  alert:     `<path d="m21.7 18.7-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-2.3z"/><path d="M12 9v4M12 17h.01"/>`,
  info:      `<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>`,
  export:    `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>`,
  trash:     `<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>`,
  spark:     `<path d="M12 2v4m0 12v4M2 12h4m12 0h4M4.9 4.9l2.8 2.8m8.6 8.6 2.8 2.8M4.9 19.1l2.8-2.8m8.6-8.6 2.8-2.8"/><circle cx="12" cy="12" r="3"/>`,
  calendar:  `<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/>`,
  keyboard:  `<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>`,
  check:     `<path d="M20 6 9 17l-5-5"/>`,
  play:      `<path d="m6 4 14 8-14 8z"/>`,
  home:      `<path d="m3 11 9-8 9 8v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>`,
  globe:     `<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>`,
  radar:     `<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/>`,
  leaf:      `<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>`,
  columns:   `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18"/>`,
  chat:      `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>`,
  layers:    `<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>`,
  volume:    `<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/>`,
  volumeOff: `<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m23 9-6 6M17 9l6 6"/>`,
  pause:     `<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>`,
  plus:      `<path d="M12 5v14M5 12h14"/>`,
  minus:     `<path d="M5 12h14"/>`,
  arrowUp:   `<path d="m5 12 7-7 7 7M12 19V5"/>`,
  arrowDown: `<path d="m5 12 7 7 7-7M12 5v14"/>`,
  history:   `<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>`,
  umbrella:  `<path d="M12 2v1M23 12a11.05 11.05 0 0 0-22 0zm-1 9v2a2 2 0 0 1-2 2h-4a2 2 0 0 1 0-4h4M12 12v8"/>`,
  shirt:     `<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>`,
  run:       `<path d="M13 4h2l1 3 3 1v3h-3l-2-1-1 3 3 3v5h-2l-2-4-3 2v4H7v-6l3-2-1-4-3 2H3v-2l4-3 3-1 2-3z"/>`,
  snow:      `<path d="M12 2v20M4.9 6.1l14.2 11.8M4.9 17.9 19.1 6.1"/>`,
  drag:      `<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>`,
  satellite: `<path d="M13 7 9 3 5 7l4 4M17 11l4 4-4 4-4-4M8 12l4 4 6-6-4-4zM16 8l-5-5-1.5 1.5M19.5 12.5 21 11l-5-5"/>`,
  sparkles:  `<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/>`,
  sun:       `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>`,
  moon:      `<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>`,
  list:      `<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>`,
  send:      `<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>`,
  target:    `<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>`,
  plane:     `<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>`,
  external:  `<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>`,
  cloudOff:  `<path d="m22 6-3.5 3.5M2 22l3.5-3.5M20.5 15.5A5.5 5.5 0 0 0 13 8.3"/><path d="M6.4 10A6 6 0 0 0 6 22h12a5.5 5.5 0 0 0 2.5-.6"/>`,
  mountain:  `<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>`,
  flower:    `<circle cx="12" cy="12" r="3"/><path d="M12 3a3 3 0 0 1 3 3 3 3 0 1 1-6 0 3 3 0 0 1 3-3zM12 21a3 3 0 0 1-3-3 3 3 0 1 1 6 0 3 3 0 0 1-3 3zM3 12a3 3 0 0 1 3-3 3 3 0 1 1 0 6 3 3 0 0 1-3-3zM21 12a3 3 0 0 1-3 3 3 3 0 1 1 0-6 3 3 0 0 1 3 3z"/>`,
  logo:      `<g><path d="M38 30a9 9 0 0 0-17-3.5A7 7 0 0 0 22 40h15a5.7 5.7 0 0 0 1-11.3z" fill="currentColor" opacity=".92"/><circle cx="41" cy="16" r="8" fill="currentColor"/><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="41" y1="2" x2="41" y2="5"/><line x1="55" y1="16" x2="52" y2="16"/><line x1="51" y1="6" x2="49" y2="8"/><line x1="31" y1="6" x2="33" y2="8"/><line x1="41" y1="30" x2="41" y2="27"/><line x1="29" y1="24" x2="31" y2="22"/></g></g>`,
};

/** Render a UI icon. */
export function ui(name, cls = '') {
  return `<svg class="ui-ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-hidden="true" focusable="false">${UI_PATHS[name] || ''}</svg>`;
}

/** Brand logo (48 viewBox). */
export function logoSvg(cls = '') {
  return `<svg class="logo-mark${cls ? ' ' + cls : ''}" viewBox="0 0 64 48" role="img" aria-hidden="true" focusable="false">${UI_PATHS.logo}</svg>`;
}
