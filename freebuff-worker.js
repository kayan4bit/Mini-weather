export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const blocked = ['/.git', '/mobile', '/blood', '/tests', '/scripts', '/docs', '/node_modules', '/freebuff-worker.js', '/deploy.json', '/.freebuff'];
    if (blocked.some((p) => url.pathname === p || url.pathname.startsWith(p + '/'))) {
      return new Response('Not found', { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
};
