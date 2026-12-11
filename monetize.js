// ================= Monetization & Earn =================
// Creators who reach the requirements are paid Stars for views, likes, comments and shares (sql/20_monetization.sql).
const DEF = {
    monet_on: 'true', monet_min_level: '3', monet_min_followers: '100', monet_min_posts: '10', monet_min_channels: '1',
    monet_ch_min_members: '100', monet_ch_min_posts: '10',
    monet_rate_view: '2', monet_rate_like: '0.05', monet_rate_comment: '0.2', monet_rate_share: '0.3', monet_daycap: '1000',
    monet_stars_per_ton: '300', monet_stars_per_gram: '0'
};
const KEYS = Object.keys(DEF);
const READ_KEYS = [...KEYS, 'payout_per_unit'];

function register(ctx) {
    const { app, supabase, validateTGData, isRealTgId, requireAdminUser, requireAdminPassword, bot, getLevelData } = ctx;
    const guard = [requireAdminUser, requireAdminPassword];
    const num = (x, d) => { const n = parseFloat(x); return isFinite(n) ? n : d; };

    let cache = { ts: 0, v: { ...DEF } };
    async function settings(force) {
        if (!force && Date.now() - cache.ts < 15000) return cache.v;
        try {
            const { data } = await supabase.from('app_settings').select('key, value').in('key', READ_KEYS);
            const v = { ...DEF, payout_per_unit: '100' };
            (data || []).forEach(r => { if (r.value !== null && r.value !== undefined && r.value !== '') v[r.key] = String(r.value); });
            cache = { ts: Date.now(), v };
        } catch (e) { /* keep old */ }
        return cache.v;
    }
    const rates = (s) => ({ view: num(s.monet_rate_view, 2), like: num(s.monet_rate_like, 0.05), comment: num(s.monet_rate_comment, 0.2), share: num(s.monet_rate_share, 0.3) });

    // Telegram member counts, cached 10 min, capped at 200 entries
    const memberCache = new Map();
    async function members(chId) {
        const c = memberCache.get(chId);
        if (c && Date.now() - c.ts < 600000) return c.n;
        let n = 0;
        try { n = await bot.telegram.getChatMembersCount(chId); } catch (e) { n = c ? c.n : 0; }
        if (memberCache.size > 200) memberCache.delete(memberCache.keys().next().value);
        memberCache.set(chId, { ts: Date.now(), n });
        return n;
    }
    const cnt = async (t, f) => { try { const { count } = await f(supabase.from(t).select('*', { count: 'exact', head: true })); return count || 0; } catch (e) { return 0; } };
    const contentCount = async (id) => (await cnt('posts', q => q.eq('author_id', id))) + (await cnt('videos', q => q.eq('author_id', id)));

    async function auth(req, res) {
        const u = validateTGData(req.body.initData);
        if (!u || !isRealTgId(u.id)) { res.status(403).json({ error: 'Open the app in Telegram.' }); return null; }
        return String(u.id);
    }

    async function evaluate(uid, s) {
        const { data: me } = await supabase.from('users').select('tg_id, is_verified, channels, stars_balance').eq('tg_id', uid).maybeSingle();
        if (!me) return null;
        const [refs, followers, posts] = await Promise.all([
            cnt('users', q => q.eq('referred_by', uid)), cnt('snap_follows', q => q.eq('followee_id', uid)), contentCount(uid)
        ]);
        const level = me.is_verified ? 3 : getLevelData(refs).level;
        const channels = Array.isArray(me.channels) ? me.channels : [];
        const need = { level: parseInt(s.monet_min_level) || 3, followers: parseInt(s.monet_min_followers) || 100, posts: parseInt(s.monet_min_posts) || 10, channels: parseInt(s.monet_min_channels) || 1 };
        const checks = [
            { key: 'level', label: 'Complete all Levels', have: level, need: need.level, ok: level >= need.level },
            { key: 'followers', label: 'Followers', have: followers, need: need.followers, ok: followers >= need.followers },
            { key: 'posts', label: 'Posts & Reels', have: posts, need: need.posts, ok: posts >= need.posts },
            { key: 'channels', label: 'Channel connected', have: channels.length, need: need.channels, ok: channels.length >= need.channels }
        ];
        return { me, channels, checks, eligible: checks.every(c => c.ok) };
    }

    app.post('/api/monet/status', async (req, res) => {
        try {
            const uid = await auth(req, res); if (!uid) return;
            const s = await settings();
            if (s.monet_on === 'false') return res.json({ enabled: false });
            const ev = await evaluate(uid, s);
            if (!ev) return res.status(404).json({ error: 'User not found' });
            const chIds = ev.channels.map(c => String(c.id));
            const owners = [uid, ...chIds];
            const [{ data: accs }, { data: st }, { data: tx }] = await Promise.all([
                supabase.from('monet_accounts').select('owner_id, kind, status, earned, pending, joined_at').in('owner_id', owners),
                supabase.rpc('monet_stats', { p_owners: owners }),
                supabase.from('star_txns').select('amount, created_at').eq('user_id', uid).eq('kind', 'earn').gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString()).order('created_at', { ascending: false }).limit(300)
            ]);
            const accBy = new Map((accs || []).map(a => [a.owner_id, a]));
            const stBy = new Map((st || []).map(r => [r.owner_id, r]));
            const total = (id) => { const r = stBy.get(id) || {}; return { views: +r.views || 0, likes: +r.likes || 0, comments: +r.comments || 0, shares: +r.shares || 0 }; };
            const day0 = new Date(); day0.setUTCHours(0, 0, 0, 0);
            const today = (tx || []).filter(t => new Date(t.created_at) >= day0).reduce((a, t) => a + t.amount, 0);
            const week = (tx || []).reduce((a, t) => a + t.amount, 0);
            const mine = accBy.get(uid);
            const sumAll = owners.reduce((a, id) => { const t = total(id); return { views: a.views + t.views, likes: a.likes + t.likes, comments: a.comments + t.comments, shares: a.shares + t.shares }; }, { views: 0, likes: 0, comments: 0, shares: 0 });
            const chNeedM = parseInt(s.monet_ch_min_members) || 100, chNeedP = parseInt(s.monet_ch_min_posts) || 10;
            const channels = await Promise.all(ev.channels.map(async (c) => {
                const id = String(c.id), a = accBy.get(id);
                const [m, p] = a && a.status === 'active' ? [0, 0] : await Promise.all([members(id), contentCount(id)]);
                return { id, name: c.name, username: c.username === 'private' ? '' : c.username, photo: c.photo || '', active: !!a && a.status === 'active', revoked: !!a && a.status === 'revoked',
                    earned: a ? Math.floor(+a.earned || 0) : 0, members: m, membersNeed: chNeedM, posts: p, postsNeed: chNeedP, eligible: m >= chNeedM && p >= chNeedP, stats: total(id) };
            }));
            res.json({
                enabled: true, joined: !!mine && mine.status === 'active', revoked: !!mine && mine.status === 'revoked', checks: ev.checks, eligible: ev.eligible,
                balance: +ev.me.stars_balance || 0, earned: mine ? Math.floor(+mine.earned || 0) : 0, today, week, stats: sumAll, mineStats: total(uid), channels,
                rates: rates(s), daycap: num(s.monet_daycap, 1000),
                conv: { stars_per_usd: num(s.payout_per_unit, 100), stars_per_ton: num(s.monet_stars_per_ton, 0), stars_per_gram: num(s.monet_stars_per_gram, 0) }
            });
        } catch (e) { console.error('monet/status', e.message || e); res.status(500).json({ error: 'Could not load. Run sql/20_monetization.sql in Supabase.' }); }
    });

    app.post('/api/monet/join', async (req, res) => {
        try {
            const uid = await auth(req, res); if (!uid) return;
            const s = await settings();
            if (s.monet_on === 'false') return res.status(400).json({ error: 'Monetization is paused.' });
            const ev = await evaluate(uid, s);
            if (!ev) return res.status(404).json({ error: 'User not found' });
            const chId = req.body.channelId ? String(req.body.channelId) : '';
            let owner = uid, kind = 'user';
            if (chId) {
                if (!ev.channels.some(c => String(c.id) === chId)) return res.status(403).json({ error: 'This is not your channel.' });
                const [m, p] = await Promise.all([members(chId), contentCount(chId)]);
                if (m < (parseInt(s.monet_ch_min_members) || 100) || p < (parseInt(s.monet_ch_min_posts) || 10)) return res.status(400).json({ error: 'This channel does not meet the requirements yet.' });
                owner = chId; kind = 'channel';
            } else if (!ev.eligible) return res.status(400).json({ error: 'Complete all requirements first.' });
            const { data: ex } = await supabase.from('monet_accounts').select('status').eq('owner_id', owner).maybeSingle();
            if (ex && ex.status === 'revoked') return res.status(403).json({ error: 'Monetization was turned off for this account by an admin.' });
            if (!ex) {
                const { error } = await supabase.from('monet_accounts').insert([{ owner_id: owner, kind, payee_id: uid }]);
                if (error) throw error;
            }
            res.json({ success: true });
        } catch (e) { console.error('monet/join', e.message || e); res.status(500).json({ error: e.message || 'Failed' }); }
    });

    // ---------- hourly accrual (all the maths runs inside Postgres) ----------
    let running = false;
    async function accrue() {
        if (running) return; running = true;
        try {
            const s = await settings(true);
            if (s.monet_on === 'false') return;
            const r = rates(s);
            const { data, error } = await supabase.rpc('monet_accrue', { r_view: r.view, r_like: r.like, r_comment: r.comment, r_share: r.share, p_days: 30, p_daycap: num(s.monet_daycap, 1000) });
            if (error && !/monet_accrue|schema cache/i.test(error.message || '')) console.error('monet_accrue:', error.message || error);
            else if (data) console.log(`monetization: paid ${data} account(s)`);
        } catch (e) { console.error('monet accrue failed:', e.message || e); } finally { running = false; }
    }
    setTimeout(accrue, 2 * 60 * 1000);
    setInterval(accrue, 60 * 60 * 1000);

    // ---------- admin ----------
    app.post('/api/admin/monet/get', ...guard, async (req, res) => {
        const s = await settings(true);
        const { data: accs } = await supabase.from('monet_accounts').select('owner_id, kind, payee_id, status, earned, joined_at').order('earned', { ascending: false }).limit(100);
        const ids = [...new Set((accs || []).map(a => a.payee_id))];
        const { data: us } = ids.length ? await supabase.from('users').select('tg_id, name').in('tg_id', ids) : { data: [] };
        const nm = new Map((us || []).map(u => [u.tg_id, u.name]));
        res.json({ settings: Object.fromEntries(KEYS.map(k => [k, s[k]])), accounts: (accs || []).map(a => ({ ...a, earned: Math.floor(+a.earned || 0), payee: nm.get(a.payee_id) || a.payee_id })) });
    });
    app.post('/api/admin/monet/save', ...guard, async (req, res) => {
        try {
            const inp = req.body.settings || {}, rows = [];
            for (const k of KEYS) {
                if (inp[k] === undefined) continue;
                const v = String(inp[k]).trim();
                if (k === 'monet_on') { rows.push({ key: k, value: v === 'false' ? 'false' : 'true' }); continue; }
                if (!(num(v, -1) >= 0)) return res.status(400).json({ error: `${k} must be a number ≥ 0` });
                rows.push({ key: k, value: String(num(v, 0)) });
            }
            if (rows.length) { const { error } = await supabase.from('app_settings').upsert(rows); if (error) throw error; }
            await settings(true); res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
    app.post('/api/admin/monet/status', ...guard, async (req, res) => {
        try {
            const id = String(req.body.ownerId || ''), status = req.body.status === 'active' ? 'active' : 'revoked';
            await supabase.from('monet_accounts').update({ status }).eq('owner_id', id);
            res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
    return { accrue };
}
module.exports = { register };
