// Deploy plumbing only: Freebuff Sites needs one ES module entry to serve the
// static Blood Native build. It has no app logic. The app is 100% Blood
// (app.wasm + the Blood Native web runtime). It serves six files and adds
// strict security headers.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://api.open-meteo.com https://air-quality-api.open-meteo.com https://geocoding-api.open-meteo.com https://ipwho.is",
  "worker-src 'none'",
  "manifest-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const FILES = new Set(["/index.html", "/app.wasm", "/runtime.js", "/blood-native.css", "/site.css", "/favicon.svg"]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    if (url.pathname === "/") url.pathname = "/index.html";
    if (!FILES.has(url.pathname)) {
      return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const res = await env.ASSETS.fetch(request);
    if (!res.ok) return res;
    const h = new Headers(res.headers);
    h.set("Content-Security-Policy", CSP);
    h.set("Referrer-Policy", "no-referrer");
    h.set("X-Content-Type-Options", "nosniff");
    h.set("X-Frame-Options", "DENY");
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    h.set("Cross-Origin-Resource-Policy", "same-origin");
    h.set("X-Permitted-Cross-Domain-Policies", "none");
    h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    h.set("Permissions-Policy", "geolocation=(), camera=(), microphone=(), payment=(), usb=()");
    if (url.pathname === "/app.wasm") {
      h.set("Content-Type", "application/wasm");
      h.set("Cache-Control", "public, max-age=3600");
    } else if (url.pathname === "/runtime.js") {
      h.set("Cache-Control", "public, max-age=300, must-revalidate");
    } else {
      h.set("Cache-Control", "no-cache");
    }
    return new Response(request.method === "HEAD" ? null : res.body, { status: 200, headers: h });
  },
};
