// BloodyWeather edge worker — static assets + security headers.
// No server code, no secrets, no analytics. The site is private by default.
const PRIVATE = ['/.git', '/.github', '/.freebuff', '/mobile', '/blood', '/tests', '/scripts', '/docs', '/node_modules', '/freebuff-sites-build', '/dist'];
const PRIVATE_FILES = ['/freebuff-worker.js', '/deploy.json', '/wrangler.jsonc', '/README.md', '/README-BLOOD.md', '/AUDIT_REPORT.md', '/DESIGN.md', '/package.json', '/package-lock.json'];

// Same policy as the <meta> tag in index.html, plus frame-ancestors (headers only).
// connect-src stays https: so the optional "bring your own model" assistant can
// reach the HTTPS endpoint the user typed in Settings. Nothing else loads remotely.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tilecache.rainviewer.com https://basemaps.cartocdn.com",
  "font-src 'self'",
  "connect-src 'self' https:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const blocked = PRIVATE.some((p) => url.pathname === p || url.pathname.startsWith(p + '/')) || PRIVATE_FILES.includes(url.pathname);
    if (blocked) {
      // The website fetches the Blood engine from /blood/wx.wasm; everything else under blocked paths is private.
      if (url.pathname === '/blood/wx.wasm') {
        const asset = await env.ASSETS.fetch(new Request(new URL('/blood/wx.wasm', url), request));
        if (asset.ok) {
          const h = new Headers(asset.headers);
          h.set('Content-Type', 'application/wasm');
          h.set('Cache-Control', 'public, max-age=3600');
          return new Response(asset.body, { status: 200, headers: h });
        }
      }
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    // Private by default: no referrer, no sniffing, no framing, strict CSP, HTTPS only.
    const res = await env.ASSETS.fetch(request);
    const h = new Headers(res.headers);
    h.set('Content-Security-Policy', CSP);
    h.set('Referrer-Policy', 'no-referrer');
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('X-Frame-Options', 'DENY');
    h.set('Cross-Origin-Opener-Policy', 'same-origin');
    h.set('Cross-Origin-Resource-Policy', 'same-origin');
    h.set('X-Permitted-Cross-Domain-Policies', 'none');
    h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    h.set('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=(), usb=(), interest-cohort=()');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  },
};
