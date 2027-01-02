// SnapPages edge worker (Cloudflare Workers + static assets).
// Static files (dist/) are served by Cloudflare. This worker only handles "/api/*" paths that reach it, which are
// the media URLs (videos, images, emoji, channel photos). Free (public) media is cached at the edge so Render
// only sends each file once, which saves most of its bandwidth. Everything else is passed straight to Render.
const MEDIA = /^\/api\/(videoStream|tgImage|tgVideo|customEmoji|channelPhoto|badgeEmoji|founderEmoji|premBadgeEmoji|starEmoji)(\/|$)/;

const TGDIRECT = /^\/api\/(tgImage|tgVideo)\/([A-Za-z0-9_-]{20,})$/;
const TGEMOJI = /^\/api\/customEmoji\/(\d{5,30})$/;
const TGCHAN = /^\/api\/channelPhoto\/(-100\d{5,20})$/;

// custom emoji id / channel id -> Telegram file_id (answer cached; emoji never change, channel photos can)
async function tgResolve(env, kind, id, cache) {
    const k = new Request(`https://tgresolve.internal/${kind}/${id}`);
    const h = await cache.match(k); if (h) { const t = await h.text(); return t || null; }
    const api = (m, q) => fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${m}?${q}`).then(r => r.json());
    let fid = null, ttl = 3600;
    if (kind === 'emoji') {
        const j = await api('getCustomEmojiStickers', 'custom_emoji_ids=' + encodeURIComponent(JSON.stringify([id])));
        const st = j.ok && j.result && j.result[0];
        if (st) { fid = (st.is_animated || st.is_video) ? (st.thumbnail && st.thumbnail.file_id) : st.file_id; ttl = 2592000; }
    } else {
        const j = await api('getChat', 'chat_id=' + encodeURIComponent(id));
        if (j.ok && j.result && j.result.photo) { fid = j.result.photo.small_file_id; ttl = 21600; }
        else return null;   // no photo / bot not in chat: let Render answer (avatar fallback)
    }
    if (!fid) return null;
    await cache.put(k, new Response(fid, { headers: { 'cache-control': 'public, max-age=' + ttl } }));
    return fid;
}

// Fetch a Telegram file straight from Telegram (needs the BOT_TOKEN secret on this Worker) so Render sends 0 bytes.
// The file path lookup is cached ~50 min. Returns null on any problem so the caller can fall back to Render.
async function tgDirect(env, kind, fileId, cache, maxAge) {
    try {
        const pk = new Request('https://tgpath.internal/' + fileId);
        let path;
        const ph = await cache.match(pk);
        if (ph) path = await ph.text();
        else {
            const j = await (await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`)).json();
            if (!j.ok || !j.result || !j.result.file_path) return null;
            path = j.result.file_path;
            await cache.put(pk, new Response(path, { headers: { 'cache-control': 'public, max-age=3000' } }));
        }
        const up = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${path}`);
        if (!up.ok) return null;
        const h = new Headers();
        h.set('content-type', kind === 'tgImage' ? (/\.png$/i.test(path) ? 'image/png' : /\.webp$/i.test(path) ? 'image/webp' : 'image/jpeg') : 'video/mp4');
        h.set('accept-ranges', 'bytes');
        h.set('cache-control', maxAge ? 'public, max-age=' + maxAge : kind === 'tgImage' ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
        return new Response(up.body, { status: 200, headers: h });
    } catch (e) { return null; }
}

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

        let td = env.BOT_TOKEN ? TGDIRECT.exec(url.pathname) : null, maxAge = 0;
        if (env.BOT_TOKEN && !td) {
            const em = TGEMOJI.exec(url.pathname), ch = TGCHAN.exec(url.pathname);
            if (em || ch) {
                try { const fid = await tgResolve(env, em ? 'emoji' : 'chan', (em || ch)[1], cache); if (fid) { td = [null, 'tgImage', fid]; maxAge = em ? 31536000 : 21600; } } catch (e) {}
            }
        }
        if (td) {
            const direct = await tgDirect(env, td[1], td[2], cache, maxAge);
            if (direct) {
                await cache.put(key, direct.clone());
                if (!request.headers.has('range')) return direct;
                return (await cache.match(new Request(key, { headers: { range: request.headers.get('range') } }))) || direct;
            }
        }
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
