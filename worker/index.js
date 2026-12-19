// SnapPages edge worker (Cloudflare Workers + static assets).
// Static files (dist/) are served by Cloudflare. This worker only handles "/api/*" paths that reach it, which are
// the media URLs (videos, images, emoji, channel photos). Free (public) media is cached at the edge so Render
// only sends each file once, which saves most of its bandwidth. Everything else is passed straight to Render.
const MEDIA = /^\/api\/(videoStream|tgImage|tgVideo|customEmoji|channelPhoto|badgeEmoji|founderEmoji)(\/|$)/;

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const origin = (env.API_ORIGIN || 'https://snappage-h0fa.onrender.com').replace(/\/+$/, '');
        const target = origin + url.pathname + url.search;

        if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
        const cacheable = (request.method === 'GET' || request.method === 'HEAD') && MEDIA.test(url.pathname) && !url.searchParams.has('t');   // ?t= = paid, signed, never cached
        if (!cacheable) return fetch(new Request(target, request));

        const cache = caches.default;
        const key = new Request(url.origin + url.pathname + url.search, { method: 'GET' });   // same key for every Range request
        const hit = await cache.match(request.headers.has('range') ? new Request(key, { headers: { range: request.headers.get('range') } }) : key);
        if (hit) return hit;

        // miss: always pull the whole file from Render so the cache is complete, then answer (ranges are sliced by the cache)
        const origRes = await fetch(target, { headers: { accept: request.headers.get('accept') || '*/*' } });
        const cc = origRes.headers.get('cache-control') || '';
        if (origRes.status !== 200 || !/public/i.test(cc) || /no-store|private/i.test(cc)) return origRes;
        if (!request.headers.has('range')) {
            ctx.waitUntil(cache.put(key, origRes.clone()));
            return origRes;
        }
        await cache.put(key, origRes);
        return (await cache.match(new Request(key, { headers: { range: request.headers.get('range') } }))) || fetch(new Request(target, request));
    }
};
