// ===== Usage tracking: daily requests, bytes sent by Render, unique users; shown in Admin → System =====
const day = () => new Date().toISOString().slice(0, 10);
const T = { day: day(), req: 0, bytes: 0, media: 0, users: new Set(), dirty: false, loaded: false };
const MEDIA = /^\/api\/(videoStream|tgImage|tgVideo|customEmoji|channelPhoto|badgeEmoji|founderEmoji)\//;

function roll() { if (T.day !== day()) { T.day = day(); T.req = T.bytes = T.media = 0; T.users = new Set(); T.dirty = false; T.loaded = true; } }
const uidOf = (req) => { try { const s = req.body && req.body.initData; if (typeof s !== 'string') return null; const m = /(?:^|&)user=([^&]+)/.exec(s); if (!m) return null; const j = JSON.parse(decodeURIComponent(m[1])); return j && j.id ? String(j.id) : null; } catch (e) { return null; } };

function attach(app) {
    app.use((req, res, next) => {
        if (!req.path.startsWith('/api/')) return next();
        const sock = req.socket, b0 = sock ? sock.bytesWritten : 0;
        res.on('finish', () => {
            roll(); T.req++; T.dirty = true;
            const sent = sock ? Math.max(0, sock.bytesWritten - b0) : 0;   // real bytes on the wire (after compression)
            T.bytes += sent; if (MEDIA.test(req.path)) T.media += sent;
            const u = uidOf(req); if (u && T.users.size < 50000) T.users.add(u);
        });
        next();
    });
}

function routes({ app, supabase, requireAdminUser, requireAdminPassword }) {
    const KEY = (d) => 'usage_' + d;
    async function load() {
        try {
            const { data } = await supabase.from('app_settings').select('value').eq('key', KEY(T.day)).maybeSingle();
            if (data && data.value) { const v = JSON.parse(data.value); T.req += v.req || 0; T.bytes += v.bytes || 0; T.media += v.media || 0; (v.users || []).forEach(u => T.users.add(u)); }
        } catch (e) {}
        T.loaded = true;
    }
    load();
    async function save() {
        roll(); if (!T.dirty) return; T.dirty = false;
        try { await supabase.from('app_settings').upsert([{ key: KEY(T.day), value: JSON.stringify({ req: T.req, bytes: T.bytes, media: T.media, users: [...T.users].slice(0, 20000) }) }]); } catch (e) { T.dirty = true; }
    }
    setInterval(save, 5 * 60000).unref();
    for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { save().finally(() => process.exit(0)); });

    app.post('/api/admin/usage', requireAdminUser, requireAdminPassword, async (req, res) => {
        try {
            await save();
            const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
            const { data } = await supabase.from('app_settings').select('key,value').like('key', 'usage_%').gte('key', KEY(since)).order('key', { ascending: false }).limit(31);
            const days = (data || []).map(r => { try { const v = JSON.parse(r.value); return { d: r.key.slice(6), req: v.req || 0, mb: Math.round((v.bytes || 0) / 104857.6) / 10, media: Math.round((v.media || 0) / 104857.6) / 10, users: (v.users || []).length }; } catch (e) { return null; } }).filter(Boolean);
            res.json({ days, tracking: T.loaded });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
}
module.exports = { attach, routes };
