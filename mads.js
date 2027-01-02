// ================= Mini Ads: server-side reward callback =================
// Mini Ads calls  GET /mads-reward?user=..&block=..&ts=..&sig=..  after a user watched a rewarded ad to the end.
// sig = HMAC_SHA256(MADS_SECRET, block + ":" + user + ":" + ts)  (hex). MADS_SECRET stays on the server only.
const crypto = require('crypto');
const KEYS = ['mads_on', 'mads_secret', 'mads_block', 'mads_reward', 'mads_daily_max'];
function register({ app, supabase, requireAdminUser, requireAdminPassword }) {
    // All settings live in app_settings (editable in Admin → Stars → Mini Ads); env vars are only a fallback.
    let cache = { ts: 0, v: {} };
    async function cfg(force) {
        if (!force && Date.now() - cache.ts < 30000) return cache.v;
        try {
            const { data } = await supabase.from('app_settings').select('key, value').in('key', KEYS);
            const v = {}; (data || []).forEach(r => { v[r.key] = r.value == null ? '' : String(r.value); });
            cache = { ts: Date.now(), v };
        } catch (e) { /* keep previous */ }
        return cache.v;
    }
    const guard = [requireAdminUser, requireAdminPassword];
    app.post('/api/admin/mads/get', ...guard, async (req, res) => {
        const v = await cfg(true);
        res.json({ on: v.mads_on !== 'false', block: v.mads_block || 'mb-26fd14a513', reward: v.mads_reward || '1', dailyMax: v.mads_daily_max || '10', secretSet: !!(v.mads_secret || process.env.MADS_SECRET) });
    });
    app.post('/api/admin/mads/save', ...guard, async (req, res) => {
        try {
            const b = req.body, rows = [];
            if (typeof b.secret === 'string' && b.secret.trim()) rows.push({ key: 'mads_secret', value: b.secret.trim() });
            if (b.on !== undefined) rows.push({ key: 'mads_on', value: b.on ? 'true' : 'false' });
            if (b.block !== undefined) { if (!/^mb-[a-z0-9]{10}$/.test(String(b.block))) return res.status(400).json({ error: 'Block ID looks like mb-xxxxxxxxxx' }); rows.push({ key: 'mads_block', value: String(b.block) }); }
            for (const [k, f] of [['mads_reward', 'reward'], ['mads_daily_max', 'dailyMax']]) if (b[f] !== undefined) { const n = parseInt(b[f]); if (!(n >= 0)) return res.status(400).json({ error: f + ' must be a number ≥ 0' }); rows.push({ key: k, value: String(n) }); }
            if (rows.length) { const { error } = await supabase.from('app_settings').upsert(rows); if (error) throw error; }
            await cfg(true); res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
    app.get('/mads-reward', async (req, res) => {
        try {
            const c = await cfg();
            const secret = c.mads_secret || process.env.MADS_SECRET, BLOCK = c.mads_block || process.env.MADS_BLOCK || 'mb-26fd14a513';
            const { user, block, ts, sig } = req.query;
            if (!secret || !user || !block || !ts || !sig || String(block) !== BLOCK || !/^\d{5,15}$/.test(String(user)) || !/^\d{9,12}$/.test(String(ts))) return res.status(403).end();
            const want = crypto.createHmac('sha256', secret).update(`${block}:${user}:${ts}`).digest();
            let got; try { got = Buffer.from(String(sig), 'hex'); } catch (e) { return res.status(403).end(); }
            if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(403).end();
            if (Math.abs(Date.now() / 1000 - Number(ts)) > 600) return res.status(403).end();

            const uid = String(user), note = `mads:${ts}`;
            const { data: dup } = await supabase.from('star_txns').select('id').eq('user_id', uid).eq('note', note).limit(1);
            if (dup && dup.length) return res.send('ok');                               // once per (user, ts)
            const get = (k, d) => { const n = parseInt(c[k]); return isFinite(n) ? n : d; };
            const reward = get('mads_reward', 1), dayMax = get('mads_daily_max', 10);
            if (reward <= 0) return res.send('ok');
            const day0 = new Date(); day0.setUTCHours(0, 0, 0, 0);
            const { count } = await supabase.from('star_txns').select('*', { count: 'exact', head: true }).eq('user_id', uid).like('note', 'mads:%').gte('created_at', day0.toISOString());
            if ((count || 0) >= dayMax) return res.send('ok');                           // daily cap reached, no reward
            const { error } = await supabase.rpc('stars_adjust', { p_user: uid, p_amount: reward, p_kind: 'earn', p_note: note });
            if (error) { console.error('mads reward:', error.message); return res.status(500).end(); }
            res.send('ok');
        } catch (e) { console.error('mads-reward failed:', e.message || e); res.status(500).end(); }
    });
}
module.exports = { register };
