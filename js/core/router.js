/**
 * router.js — tiny hash router with lazy-loaded views.
 * Views register { path, title, load: () => Promise<{ show, hide }> }.
 */
const routes = new Map();
let current = null;

export function register(path, loader, meta = {}) {
    routes.set(path, { loader, meta, instance: null, loading: null });
}

function parse() {
    const raw = (location.hash || '#/').replace(/^#\/?/, '');
    const [path, query] = raw.split('?');
    return { path: path || 'home', params: new URLSearchParams(query || '') };
}

/** Resolve a path: '#/globe', '#/forecast?day=2026-12-31', '#/compare?ids=a,b'. */
export function go(path) { location.hash = path.startsWith('#') ? path : `#/${path}`; }

export async function start() {
    await handle();
    window.addEventListener('hashchange', handle);
}

async function handle() {
    const { path, params } = parse();
    const route = routes.get(path) || routes.get('home');
    if (!route) return;
    if (!route.instance) {
        if (!route.loading) route.loading = route.loader().then(m => { route.instance = m; return m; }).finally(() => { route.loading = null; });
        await route.loading;
    }
    if (current && current !== route.instance) { current.hide?.(); }
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('is-active', v.id === `view-${path}`));
    document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('is-active', a.getAttribute('href') === `#/${path}`));
    current = route.instance;
    current.show?.(params);
}
