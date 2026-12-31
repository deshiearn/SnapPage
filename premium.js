// ===== SnapPages Premium: plans, Stars purchase, BSC (USDT BEP20) manual approval, gifts/giveaways =====
const PLANS = { 1: { def: 1 }, 3: { def: 2.5 }, 12: { def: 10 } };    // months -> default USD (editable in Admin)
const DAY = 86400000;
function register({ app, supabase, validateTGData, isRealTgId, bot, requireAdminUser, requireAdminPassword }) {
    const KEYS = ['premium_usd_1', 'premium_usd_3', 'premium_usd_12', 'premium_bsc_address', 'premium_stars_per_usd', 'premium_on'];
    let sc = { ts: 0, v: {} };
    async function settings(force) {
        if (!force && Date.now() - sc.ts < 15000) return sc.v;
        const { data } = await supabase.from('app_settings').select('key,value').in('key', KEYS);
        const m = {}; (data || []).forEach(r => { m[r.key] = String(r.value); });
        const num = (k, d) => { const n = parseFloat(m[k]); return n > 0 ? n : d; };
        sc = { ts: Date.now(), v: { usd: { 1: num('premium_usd_1', 1), 3: num('premium_usd_3', 2.5), 12: num('premium_usd_12', 10) }, address: m.premium_bsc_address || '', starsPerUsd: Math.round(num('premium_stars_per_usd', 50)), on: m.premium_on !== 'false' } };
        return sc.v;
    }
    const founder = () => String(process.env.FOUNDER_ID || '7767338426');
    async function userRow(id) { const { data } = await supabase.from('users').select('tg_id,name,premium_until').eq('tg_id', id).maybeSingle(); return data; }
    const active = (until) => !!until && new Date(until).getTime() > Date.now();
    // add months to the end of the current premium (or from now)
    async function extend(id, months, days) {
        const u = await userRow(id); if (!u) throw new Error('User not found');
        const base = active(u.premium_until) ? new Date(u.premium_until).getTime() : Date.now();
        const until = new Date(base + (days != null ? days : months * 30.4375) * DAY);
        const { error } = await supabase.from('users').update({ premium_until: until.toISOString() }).eq('tg_id', id);
        if (error) throw error;
        return until;
    }
    async function tell(id, text) {
        try { if (isRealTgId(id)) await bot.telegram.sendMessage(id, text); } catch (e) {}
        try { await supabase.from('notifications').insert([{ user_id: id, type: 'system', message: text.replace(/\n/g, ' ').slice(0, 200) }]); } catch (e) {}
    }
    const authReal = (req, res) => {
        const u = validateTGData(req.body && req.body.initData);
        if (!u || !isRealTgId(u.id)) { res.status(403).json({ error: 'Open the app in Telegram to buy Premium.' }); return null; }
        return String(u.id);
    };

    app.post('/api/premium/info', async (req, res) => {
        const id = authReal(req, res); if (!id) return;
        try {
            const s = await settings(), u = await userRow(id);
            const { data: pend } = await supabase.from('premium_orders').select('id,plan,usd,txid,created_at').eq('user_id', id).eq('status', 'pending').order('id', { ascending: false }).limit(1);
            const { data: bal } = await supabase.from('users').select('stars_balance').eq('tg_id', id).maybeSingle();
            res.json({ on: s.on, until: active(u && u.premium_until) ? u.premium_until : null, plans: [1, 3, 12].map(m => ({ months: m, usd: s.usd[m], stars: Math.ceil(s.usd[m] * s.starsPerUsd) })), address: s.address, network: 'BSC (BEP20) · USDT', balance: Number(bal && bal.stars_balance) || 0, pending: (pend && pend[0]) || null });
        } catch (e) { res.status(500).json({ error: 'Could not load Premium' }); }
    });
    app.post('/api/premium/buyStars', async (req, res) => {
        const id = authReal(req, res); if (!id) return;
        try {
            const s = await settings(); if (!s.on) return res.status(403).json({ error: 'Premium sales are paused.' });
            const m = parseInt(req.body.plan); if (!PLANS[m]) return res.status(400).json({ error: 'Unknown plan' });
            const cost = Math.ceil(s.usd[m] * s.starsPerUsd);
            const { data, error } = await supabase.rpc('stars_adjust', { p_user: id, p_amount: -cost, p_kind: 'premium', p_note: `Premium ${m} mo` });
            if (error) throw error;
            if (!data.ok) return res.status(402).json({ error: 'Not enough Stars. Top up your wallet first.' });
            const until = await extend(id, m);
            await supabase.from('premium_orders').insert([{ user_id: id, plan: m, usd: s.usd[m], method: 'stars', status: 'approved', note: cost + ' Stars', decided_at: new Date().toISOString() }]);
            await tell(id, `👑 SnapPages Premium is active until ${until.toISOString().slice(0, 10)}. Thank you!`);
            res.json({ success: true, until, balance: data.balance });
        } catch (e) { res.status(500).json({ error: 'Purchase failed' }); }
    });
    app.post('/api/premium/submitBsc', async (req, res) => {
        const id = authReal(req, res); if (!id) return;
        try {
            const s = await settings(); if (!s.on || !s.address) return res.status(403).json({ error: 'Crypto payment is not available right now.' });
            const m = parseInt(req.body.plan); if (!PLANS[m]) return res.status(400).json({ error: 'Unknown plan' });
            const txid = String(req.body.txid || '').trim();
            if (!/^0x[a-fA-F0-9]{64}$/.test(txid)) return res.status(400).json({ error: 'Enter the transaction hash (0x… 66 characters).' });
            const { count } = await supabase.from('premium_orders').select('id', { count: 'exact', head: true }).eq('user_id', id).eq('status', 'pending');
            if ((count || 0) >= 2) return res.status(429).json({ error: 'You already have pending payments. Please wait for approval.' });
            const { error } = await supabase.from('premium_orders').insert([{ user_id: id, plan: m, usd: s.usd[m], method: 'bsc', txid: txid.toLowerCase() }]);
            if (error) return res.status(/duplicate|unique/i.test(error.message) ? 409 : 500).json({ error: /duplicate|unique/i.test(error.message) ? 'This transaction was already submitted.' : 'Could not save' });
            try { await bot.telegram.sendMessage(founder(), `💳 New Premium payment (BSC)\nUser: ${id}\nPlan: ${m} mo · $${s.usd[m]}\nTX: ${txid}\nApprove in Admin → Stars → Premium.`); } catch (e) {}
            res.json({ success: true });
        } catch (e) { res.status(500).json({ error: 'Could not submit' }); }
    });

    // ---------- admin ----------
    const g = [requireAdminUser, requireAdminPassword];
    app.post('/api/admin/premium/get', ...g, async (req, res) => {
        try {
            const s = await settings(true);
            const { data: orders } = await supabase.from('premium_orders').select('*').order('id', { ascending: false }).limit(40);
            const { count } = await supabase.from('users').select('tg_id', { count: 'exact', head: true }).gt('premium_until', new Date().toISOString());
            res.json({ settings: { usd1: s.usd[1], usd3: s.usd[3], usd12: s.usd[12], address: s.address, starsPerUsd: s.starsPerUsd, on: s.on }, orders: orders || [], activeCount: count || 0 });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
    app.post('/api/admin/premium/save', ...g, async (req, res) => {
        try {
            const b = req.body, pos = (v) => (parseFloat(v) > 0 ? String(parseFloat(v)) : null);
            const rows = [];
            [['premium_usd_1', pos(b.usd1)], ['premium_usd_3', pos(b.usd3)], ['premium_usd_12', pos(b.usd12)], ['premium_stars_per_usd', pos(b.starsPerUsd)]].forEach(([k, v]) => { if (v) rows.push({ key: k, value: v }); });
            const a = String(b.address || '').trim(); if (a && !/^0x[a-fA-F0-9]{40}$/.test(a)) return res.status(400).json({ error: 'Invalid BSC address (0x + 40 hex characters)' });
            rows.push({ key: 'premium_bsc_address', value: a }, { key: 'premium_on', value: b.on === false ? 'false' : 'true' });
            const { error } = await supabase.from('app_settings').upsert(rows); if (error) throw error;
            await settings(true); res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
    app.post('/api/admin/premium/decide', ...g, async (req, res) => {
        try {
            const { data: o } = await supabase.from('premium_orders').select('*').eq('id', req.body.id).maybeSingle();
            if (!o || o.status !== 'pending') return res.status(400).json({ error: 'Order is not pending' });
            if (req.body.approve) {
                const until = await extend(o.user_id, o.plan);
                await supabase.from('premium_orders').update({ status: 'approved', decided_at: new Date().toISOString() }).eq('id', o.id);
                await tell(o.user_id, `👑 Your SnapPages Premium payment was approved. Premium is active until ${until.toISOString().slice(0, 10)}.`);
            } else {
                await supabase.from('premium_orders').update({ status: 'rejected', decided_at: new Date().toISOString(), note: String(req.body.note || '').slice(0, 120) }).eq('id', o.id);
                await tell(o.user_id, '❌ Your Premium payment could not be verified. If you paid, contact support with your transaction hash.');
            }
            res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
    // free Premium: to chosen users (ids / @usernames) or N random active users (giveaway)
    app.post('/api/admin/premium/gift', ...g, async (req, res) => {
        try {
            const days = Math.min(3650, Math.max(1, parseInt(req.body.days) || 30));
            let ids = [];
            if (req.body.random > 0) {
                const n = Math.min(100, parseInt(req.body.random));
                const since = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
                const { data } = await supabase.from('users').select('tg_id,premium_until').gte('last_active_date', since).limit(1000);
                const pool = (data || []).filter(u => isRealTgId(u.tg_id) && !active(u.premium_until)).map(u => u.tg_id);
                for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
                ids = pool.slice(0, n);
            } else {
                const raw = String(req.body.users || '').split(/[\s,]+/).filter(Boolean).slice(0, 200);
                for (const r of raw) {
                    if (/^\d+$/.test(r)) ids.push(r);
                    else { const { data } = await supabase.from('users').select('tg_id').or(`username.ilike.${r.replace(/^@/, '')},app_username.ilike.${r.replace(/^@/, '')}`).limit(1); if (data && data[0]) ids.push(data[0].tg_id); }
                }
            }
            const done = [];
            for (const id of ids) {
                try { const until = await extend(id, 0, days); await supabase.from('premium_orders').insert([{ user_id: id, plan: 0, usd: 0, method: 'gift', status: 'approved', note: `${days} days`, decided_at: new Date().toISOString() }]); await tell(id, `🎁 You received ${days} days of SnapPages Premium for free! Active until ${until.toISOString().slice(0, 10)}.`); done.push(id); } catch (e) {}
            }
            res.json({ success: true, count: done.length, ids: done.slice(0, 20) });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
    return { active };
}
module.exports = { register };
