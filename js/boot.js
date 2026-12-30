/* BloodyWeather boot — runs before first paint (plain script, ~500 bytes).
   Applies the saved theme / accent to <html> so there is no flash.
   Reads ONLY the consent record + settings; writes nothing. No cookies. */
(function () {
  try {
    var de = document.documentElement;
    var s = {};
    if (localStorage.getItem('mw6:consent') === 'granted') { try { s = JSON.parse(localStorage.getItem('mw6:settings') || '{}') || {}; } catch (e) { s = {}; } }
    var light = window.matchMedia('(prefers-color-scheme: light)').matches;
    de.setAttribute('data-theme', s.theme === 'light' || s.theme === 'dark' ? s.theme : (light ? 'light' : 'dark'));
    de.setAttribute('data-accent', ['blood', 'rose', 'violet', 'azure', 'emerald', 'amber', 'mono'].indexOf(s.accent) >= 0 ? s.accent : 'blood');
    de.setAttribute('data-font', ['small', 'medium', 'large'].indexOf(s.fontSize) >= 0 ? s.fontSize : 'medium');
    if (s.highContrast) de.setAttribute('data-contrast', 'high');
    if (s.glass === false) de.setAttribute('data-glass', 'off');
    var eco = s.powerMode === 'eco' || (s.powerMode !== 'full' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    de.setAttribute('data-motion', eco ? 'off' : 'on');
  } catch (e) { /* private mode: defaults apply */ }
})();
