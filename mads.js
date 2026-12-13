// ================= Mini Ads: server-side reward callback =================
// Mini Ads calls  GET /mads-reward?user=..&block=..&ts=..&sig=..  after a user watched a rewarded ad to the end.
// sig = HMAC_SHA256(MADS_SECRET, block + ":" + user + ":" + ts)  (hex). MADS_SECRET stays on the server only.
const crypto = require('crypto');
function register({ app, supabase }) {
    const BLOCK = process.env.MADS_BLOCK || 'mb-26fd14a513';
    app.get('/mads-reward', async (req, res) => {
        try {
            const secret = process.env.MADS_SECRET;
            const { user, block, ts, sig } = req.query;
            if (!secret || !user || !block || !ts || !sig || String(block) !== BLOCK || !/^\d{5,15}$/.test(String(user)) || !/^\d{9,12}$/.test(String(ts))) return res.status(403).end();
            const want = crypto.createHmac('sha256', secret).update(`${block}:${user}:${ts}`).digest();
            let got; try { got = Buffer.from(String(sig), 'hex'); } catch (e) { return res.status(403).end(); }
            if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(403).end();
            if (Math.abs(Date.now() / 1000 - Number(ts)) > 600) return res.status(403).end();

            const uid = String(user), note = `mads:${ts}`;
            const { data: dup } = await supabase.from('star_txns').select('id').eq('user_id', uid).eq('note', note).limit(1);
            if (dup && dup.length) return res.send('ok');                               // once per (user, ts)
            const { data: cfg } = await supabase.from('app_settings').select('key, value').in('key', ['mads_reward', 'mads_daily_max']);
            const get = (k, d) => { const r = (cfg || []).find(x => x.key === k); const n = r ? parseInt(r.value) : NaN; return isFinite(n) ? n : d; };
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
