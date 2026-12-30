export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const blocked = ['/.git', '/mobile', '/blood', '/tests', '/scripts', '/docs', '/node_modules', '/freebuff-worker.js', '/deploy.json', '/.freebuff', '/dist'];
    if (blocked.some((p) => url.pathname === p || url.pathname.startsWith(p + '/'))) {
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
      return new Response('Not found', { status: 404 });
    }
    // Private by default: no referrer, no sniffing, no framing.
    const res = await env.ASSETS.fetch(request);
    const h = new Headers(res.headers);
    h.set('Referrer-Policy', 'no-referrer');
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('X-Frame-Options', 'DENY');
    h.set('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), interest-cohort=()');
    h.set('Cross-Origin-Opener-Policy', 'same-origin');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  },
};
