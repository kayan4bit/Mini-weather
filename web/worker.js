// Deploy plumbing only: Freebuff Sites needs one ES module entry to serve the
// static Blood Native build. It has no app logic. The app is 100% Blood
// (app.wasm + the Blood Native web runtime). It serves the static files with
// strict security headers and long cache life for content-hashed assets.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://api.open-meteo.com https://air-quality-api.open-meteo.com https://geocoding-api.open-meteo.com https://ipwho.is",
  "worker-src 'none'",
  "manifest-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

// Content-hashed assets: runtime.<12 hex>.js, blood-native.<12 hex>.css,
// site.<12 hex>.css, favicon.<12 hex>.svg.
const HASHED = /^\/(?:runtime\.[0-9a-f]{12}\.js|(?:blood-native|site)\.[0-9a-f]{12}\.css|favicon\.[0-9a-f]{12}\.svg)$/;
const PLAIN = new Set(["/index.html", "/app.wasm"]);

function allowed(pathname) {
  if (pathname === "/") return true;
  return PLAIN.has(pathname) || HASHED.test(pathname);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
    }
    if (url.pathname !== "/" && !allowed(url.pathname)) {
      return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const res = await env.ASSETS.fetch(request);
    if (!res.ok) return res;
    const h = new Headers(res.headers);
    h.set("Content-Security-Policy", CSP);
    h.set("Referrer-Policy", "no-referrer");
    h.set("X-Content-Type-Options", "nosniff");
    h.set("X-Frame-Options", "DENY");
    h.set("X-XSS-Protection", "0");
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    h.set("Cross-Origin-Resource-Policy", "same-origin");
    h.set("X-Permitted-Cross-Domain-Policies", "none");
    h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    h.set("Permissions-Policy", "geolocation=(), camera=(), microphone=(), payment=(), usb=(), interest-cohort=()");
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (path === "/app.wasm") {
      h.set("Content-Type", "application/wasm");
      h.set("Cache-Control", "public, max-age=31536000, immutable");
    } else if (HASHED.test(path)) {
      h.set("Cache-Control", "public, max-age=31536000, immutable");
    } else {
      h.set("Cache-Control", "no-cache");
    }
    h.delete("ETag");
    return new Response(request.method === "HEAD" ? null : res.body, { status: 200, headers: h });
  },
};
