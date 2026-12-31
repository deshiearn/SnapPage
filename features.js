// ===== Feature switches ("Maintenance sectors"): the admin can turn single parts of the app off =====
// Stored in app_settings: features_off = "posts,reels"  and  feature_msg = optional custom message.
// A switched-off part answers 503 + X-Feature-Off and the app shows a maintenance card in its place.
// Admins and the founder keep full access. chat / random reuse the existing chat_on / random_on settings.
const FEATURES = {
    posts:   { label: 'Posts & Feed',        paths: ['/api/getPosts', '/api/createPost', '/api/editPost', '/api/getMyPosts', '/api/likePost', '/api/getPostById', '/api/feedReels'] },
    reels:   { label: 'Reels / Videos',      paths: ['/api/getShorts', '/api/getVideoById', '/api/createVideo', '/api/likeVideo', '/api/saveVideo', '/api/topReels'] },
    stories: { label: 'Stories',             paths: ['/api/getStories', '/api/createStory', '/api/reactStory', '/api/viewStory', '/api/storyInsights'] },
    comments:{ label: 'Comments',            paths: ['/api/getComments', '/api/addComment', '/api/likeComment'] },
    search:  { label: 'Search',              paths: ['/api/searchAll', '/api/searchPosts', '/api/trendingTags'] },
    wallet:  { label: 'Wallet & Stars',      prefixes: ['/api/stars/wallet', '/api/stars/unlock', '/api/stars/tip', '/api/stars/payout', '/api/stars/createDeposit', '/api/stars/checkDeposit'] },
    earn:    { label: 'Monetization & Earn', prefixes: ['/api/monet/'] },
    ads:     { label: 'Ads',                 paths: ['/api/getAds', '/api/adEvent'] },
    pages:   { label: 'Pages & Blogs',       prefixes: ['/api/pages/'] },
    chat:    { label: 'Chat (DM)',           setting: 'chat_on' },
    random:  { label: 'Random Chat',         setting: 'random_on' },
};
function register({ app, supabase, validateTGData }) {
    let cache = { ts: 0, off: new Set(), msg: '' };
    async function load(force) {
        if (!force && Date.now() - cache.ts < 8000) return cache;
        try {
            const { data } = await supabase.from('app_settings').select('key,value').in('key', ['features_off', 'feature_msg', 'chat_on', 'random_on']);
            const m = {}; (data || []).forEach(r => { m[r.key] = String(r.value); });
            const off = new Set(String(m.features_off || '').split(',').filter(k => FEATURES[k] && !FEATURES[k].setting));
            if (m.chat_on === 'false') off.add('chat'); if (m.random_on === 'false') off.add('random');
            cache = { ts: Date.now(), off, msg: m.feature_msg || '' };
        } catch (e) { cache.ts = Date.now(); }
        return cache;
    }
    const featureOfPath = (p) => {
        for (const k in FEATURES) { const f = FEATURES[k]; if ((f.paths && f.paths.includes(p)) || (f.prefixes && f.prefixes.some(x => p.startsWith(x)))) return k; }
        return null;
    };
    const adminC = new Map();
    async function privileged(req) {
        const u = validateTGData(req.body && req.body.initData); if (!u) return false;
        const id = String(u.id);
        if (id === String(process.env.FOUNDER_ID || '7767338426')) return true;
        const h = adminC.get(id); if (h && h.exp > Date.now()) return h.v;
        const { data } = await supabase.from('users').select('is_admin').eq('tg_id', id).maybeSingle();
        const v = !!(data && data.is_admin); adminC.set(id, { v, exp: Date.now() + 60000 }); return v;
    }
    app.use('/api', async (req, res, next) => {
        try {
            if (req.path.startsWith('/admin') || req.path === '/status' || req.path === '/appStatus') return next();
            const k = featureOfPath('/api' + req.path);
            if (!k) return next();
            const c = await load();
            if (!c.off.has(k) || await privileged(req)) return next();
            res.set('X-Feature-Off', k).status(503).json({ featureOff: k, error: 'Under maintenance', message: c.msg || `${FEATURES[k].label} is under maintenance. Please come back soon.` });
        } catch (e) { next(); }
    });
    // public: which parts are off (the app reads this once at start)
    app.get('/api/features', async (req, res) => {
        const c = await load();
        res.set('Cache-Control', 'public, max-age=10').json({ off: [...c.off], msg: c.msg });
    });
    return { load, FEATURES };
}
function routes({ app, supabase, requireAdminUser, requireAdminPassword, features }) {
    const g = [requireAdminUser, requireAdminPassword];
    app.post('/api/admin/features/get', ...g, async (req, res) => {
        const c = await features.load(true);
        res.json({ list: Object.keys(features.FEATURES).map(k => ({ key: k, label: features.FEATURES[k].label, on: !c.off.has(k) })), msg: c.msg });
    });
    app.post('/api/admin/features/save', ...g, async (req, res) => {
        try {
            const off = req.body.off; if (!Array.isArray(off)) return res.status(400).json({ error: 'Bad request' });
            const F = features.FEATURES, rows = [];
            rows.push({ key: 'features_off', value: off.filter(k => F[k] && !F[k].setting).join(',') });
            rows.push({ key: 'feature_msg', value: String(req.body.msg || '').slice(0, 200) });
            if (F.chat) rows.push({ key: 'chat_on', value: off.includes('chat') ? 'false' : 'true' });
            if (F.random) rows.push({ key: 'random_on', value: off.includes('random') ? 'false' : 'true' });
            const { error } = await supabase.from('app_settings').upsert(rows); if (error) throw error;
            await features.load(true); res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
}
module.exports = { register, routes };
