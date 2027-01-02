// ================= SnapPages Chat: direct messages + Random Chat =================
// Realtime = long polling (one held request per active user, ~25 s) so it works on Render free + Telegram auth, no websockets.
// DMs are stored in Supabase (chat_threads / chat_messages, pruned after 60 days). Random chat is in memory only.
const MAX_BODY = 1000;
function register({ app, supabase, validateTGData, isRealTgId, bot, requireAdminUser, requireAdminPassword }) {
    // ---------- settings (Admin → Stars → Chat) ----------
    let cfgC = { ts: 0, on: true, random: true };
    async function cfg(force) {
        if (!force && Date.now() - cfgC.ts < 30000) return cfgC;
        try {
            const { data } = await supabase.from('app_settings').select('key, value').in('key', ['chat_on', 'random_on']);
            const m = {}; (data || []).forEach(r => { m[r.key] = String(r.value); });
            cfgC = { ts: Date.now(), on: m.chat_on !== 'false', random: m.random_on !== 'false' };
        } catch (e) { cfgC.ts = Date.now(); }
        return cfgC;
    }
    const bannedC = new Map();
    async function isBanned(id) {
        const h = bannedC.get(id); if (h && h.exp > Date.now()) return h.v;
        let v = false;
        try { const { data } = await supabase.from('banned_users').select('tg_id').eq('tg_id', id).maybeSingle(); v = !!data; } catch (e) {}
        bannedC.set(id, { v, exp: Date.now() + 60000 }); if (bannedC.size > 5000) bannedC.delete(bannedC.keys().next().value);
        return v;
    }
    // returns the caller's id or answers with an error
    async function auth(req, res, needRandom) {
        const u = validateTGData(req.body && req.body.initData);
        if (!u) { res.status(403).json({ error: 'Unauthorized' }); return null; }
        const id = String(u.id), c = await cfg();
        if (!c.on || (needRandom && !c.random)) { res.status(403).json({ error: 'Chat is turned off right now.', off: true }); return null; }
        if (await isBanned(id)) { res.status(403).json({ error: 'Your account cannot use chat.' }); return null; }
        touch(id);
        return id;
    }
    const rl = new Map();
    function limited(id, max, windowMs) {
        const now = Date.now(), a = (rl.get(id) || []).filter(t => now - t < windowMs);
        if (a.length >= max) { rl.set(id, a); return true; }
        a.push(now); rl.set(id, a); return false;
    }
    const CE = /\[\[ce:(\d{5,30})\]\]/g;
    async function isPrem(id) {
        if (id === String(process.env.FOUNDER_ID || '7767338426')) return true;
        try { const { data } = await supabase.from('users').select('premium_until').eq('tg_id', id).maybeSingle(); return !!(data && data.premium_until && new Date(data.premium_until) > new Date()); } catch (e) { return false; }
    }
    // premium (custom) emoji travel as [[ce:ID]] tokens; only Premium members may send them (max 12 per message)
    async function ceGuard(id, body) {
        if (!CE.test(body)) return body; CE.lastIndex = 0;
        if (!(await isPrem(id))) return body.replace(CE, '').trim();
        let n = 0; return body.replace(CE, (m) => (++n <= 12 ? m : ''));
    }
    const cleanBody = (b) => (typeof b === 'string' ? b.replace(/\u0000/g, '').trim().slice(0, MAX_BODY) : '');

    // ---------- realtime hub (per-user event queues + long-poll waiters) ----------
    const hub = new Map();     // uid -> { evs:[{i,...}], waiters:Set(res), seen:ms }
    let evSeq = 1;
    const getHub = (id) => { let h = hub.get(id); if (!h) { h = { evs: [], waiters: new Set(), seen: Date.now() }; hub.set(id, h); } return h; };
    function touch(id) { getHub(id).seen = Date.now(); }
    const onlineRecently = (id, ms) => { const h = hub.get(id); return !!h && Date.now() - h.seen < ms; };
    function emit(id, ev) {
        const h = getHub(id);
        h.evs.push({ ...ev, i: evSeq++ });
        if (h.evs.length > 80) h.evs.splice(0, h.evs.length - 80);
        flush(h);
    }
    function flush(h) {
        if (!h.waiters.size) return;
        for (const w of [...h.waiters]) respondPoll(h, w);
    }
    function respondPoll(h, w) {
        const evs = h.evs.filter(e => e.i > w.cursor);
        const first = h.evs[0];
        const reset = w.cursor > 0 && first && first.i > w.cursor + 1 && evs.length > 0 && h.evs.length >= 80;
        if (!evs.length && !w.force) return;
        h.waiters.delete(w); clearTimeout(w.timer);
        const last = h.evs.length ? h.evs[h.evs.length - 1].i : w.cursor;
        try { w.res.json({ cursor: Math.max(last, w.cursor), events: reset ? [{ t: 'reset' }] : evs }); } catch (e) {}
    }
    app.post('/api/chat/poll', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        const h = getHub(id);
        // first poll: start at "now" so the client does not replay old events
        let cursor = parseInt(req.body.cursor);
        if (!(cursor >= 0)) cursor = h.evs.length ? h.evs[h.evs.length - 1].i : 0;
        // drop older waiters of this user (one active poll per user)
        for (const w of [...h.waiters]) { w.force = true; respondPoll(h, w); }
        const w = { res, cursor, force: false, timer: null };
        h.waiters.add(w);
        w.timer = setTimeout(() => { w.force = true; respondPoll(h, w); }, 25000);
        req.on('close', () => { h.waiters.delete(w); clearTimeout(w.timer); });
        respondPoll(h, w);
    });

    // ---------- helpers ----------
    const pair = (a, b) => (a < b ? [a, b] : [b, a]);
    const vBadge = (u) => { const b = !!u.is_verified, p = !!u.premium_until && new Date(u.premium_until).getTime() > Date.now(); return b && p ? 3 : b ? true : p ? 2 : false; };
    async function people(ids) {
        if (!ids.length) return {};
        const { data } = await supabase.from('users').select('tg_id,name,username,photo_url,is_verified,premium_until').in('tg_id', ids);
        const m = {}; (data || []).forEach(u => { m[u.tg_id] = { id: u.tg_id, name: u.name || 'User', username: u.username || '', photo: u.photo_url || '', verified: vBadge(u) }; });
        return m;
    }
    async function blocked(a, b) {
        const { data } = await supabase.from('chat_blocks').select('blocker').or(`and(blocker.eq.${a},blocked.eq.${b}),and(blocker.eq.${b},blocked.eq.${a})`).limit(1);
        return !!(data && data.length);
    }
    async function myThread(me, tid) {
        const { data: t } = await supabase.from('chat_threads').select('*').eq('id', tid).maybeSingle();
        if (!t || (t.user_a !== me && t.user_b !== me)) return null;
        return t;
    }
    const peerOf = (t, me) => (t.user_a === me ? t.user_b : t.user_a);
    // reactions stored as { userId: emoji } -> { mine, theirs }
    const REACTS = ['\u2764\uFE0F', '\uD83D\uDC4D', '\uD83D\uDE02', '\uD83D\uDE2E', '\uD83D\uDE22', '\uD83D\uDD25'];
    const reactsFor = (r, me) => { const o = {}; Object.keys(r || {}).forEach(u => { o[u === me ? 'mine' : 'theirs'] = r[u]; }); return o; };
    const shape = (t, me, pm) => {
        const p = peerOf(t, me);
        return { id: t.id, peer: pm[p] || { id: p, name: 'User', photo: '' }, last: t.last_message || '', mine: t.last_sender === me, at: t.last_at, unread: t.user_a === me ? t.unread_a : t.unread_b, pinned: !!(t.user_a === me ? t.pin_a : t.pin_b), muted: !!(t.user_a === me ? t.mute_a : t.mute_b) };
    };
    async function getOrCreateThread(a, b) {
        const [x, y] = pair(a, b);
        let { data: t } = await supabase.from('chat_threads').select('*').eq('user_a', x).eq('user_b', y).maybeSingle();
        if (!t) {
            const r = await supabase.from('chat_threads').insert([{ user_a: x, user_b: y }]).select().single();
            if (r.error) { ({ data: t } = await supabase.from('chat_threads').select('*').eq('user_a', x).eq('user_b', y).maybeSingle()); }
            else t = r.data;
        }
        return t;
    }

    // ---------- DM endpoints ----------
    app.post('/api/chat/config', async (req, res) => {
        const u = validateTGData(req.body && req.body.initData);
        if (!u) return res.status(403).json({ error: 'Unauthorized' });
        const c = await cfg();
        res.json({ chat: c.on, random: c.random });
    });
    // Find Friend: the 50 most recently active people (or a name search)
    app.post('/api/chat/people', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const q = String(req.body.q || '').replace(/[%,()*\\]/g, ' ').trim().slice(0, 40);
            const cols = 'tg_id,name,username,app_username,photo_url,last_active_date,premium_until,is_verified';
            const run = (c) => { let b = supabase.from('users').select(c).neq('tg_id', id).not('tg_id', 'like', 'g%'); if (q) b = b.or(`name.ilike.%${q}%,username.ilike.%${q}%,app_username.ilike.%${q}%`); return b.order('last_active_date', { ascending: false, nullsFirst: false }).limit(50); };
            let { data, error } = await run(cols);
            if (error) ({ data, error } = await supabase.from('users').select('tg_id,name,username,photo_url,last_active_date,is_verified').neq('tg_id', id).not('tg_id', 'like', 'g%').order('last_active_date', { ascending: false, nullsFirst: false }).limit(50));
            if (error) throw error;
            res.set('Cache-Control', 'no-store');
            res.json({ users: (data || []).filter(u => /^\d+$/.test(String(u.tg_id))).map(u => ({ id: String(u.tg_id), name: u.name || 'User', username: u.app_username || u.username || '', photo: u.photo_url || '', last: u.last_active_date || '', verified: vBadge(u)})) });
        } catch (e) { res.status(500).json({ error: 'Could not load people' }); }
    });
    // Premium emoji packs (custom emoji sets configured in Admin); cached for 1 hour
    let packC = { ts: 0, v: [] };
    app.post(['/api/chat/emojiPacks', '/api/emojiPacks'], async (req, res) => {
        const u0 = validateTGData(req.body && req.body.initData);      // light auth: works even when Chat is turned off
        if (!u0) return res.status(403).json({ error: 'Unauthorized' });
        const id = String(u0.id);
        try {
            if (Date.now() - packC.ts > 3600000) {
                const { data } = await supabase.from('app_settings').select('value').eq('key', 'chat_emoji_packs').maybeSingle();
                const names = String((data && data.value) || '').split(/[\s,]+/).map(x => x.replace(/^.*\/addemoji\//, '').trim()).filter(x => /^[A-Za-z0-9_]{3,64}$/.test(x)).slice(0, 6);
                const out = [];
                for (const n of names) { try { const set = await bot.telegram.getStickerSet(n); out.push({ name: n, title: set.title, items: (set.stickers || []).filter(x => x.custom_emoji_id).slice(0, 120).map(x => ({ id: x.custom_emoji_id, e: x.emoji })) }); } catch (e) {} }
                packC = { ts: Date.now(), v: out };
            }
            res.set('Cache-Control', 'private, max-age=600'); res.json({ packs: packC.v, premium: await isPrem(id) });
        } catch (e) { res.status(500).json({ error: 'Could not load emoji' }); }
    });
    app.post('/api/chat/unread', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const [a, b] = await Promise.all([
                supabase.from('chat_threads').select('unread_a').eq('user_a', id).gt('unread_a', 0).limit(200),
                supabase.from('chat_threads').select('unread_b').eq('user_b', id).gt('unread_b', 0).limit(200)
            ]);
            const n = (a.data || []).length + (b.data || []).length;
            res.json({ unread: n });
        } catch (e) { res.json({ unread: 0 }); }
    });
    app.post('/api/chat/threads', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const [a, b] = await Promise.all([
                supabase.from('chat_threads').select('*').eq('user_a', id).order('last_at', { ascending: false }).limit(60),
                supabase.from('chat_threads').select('*').eq('user_b', id).order('last_at', { ascending: false }).limit(60)
            ]);
            const rows = [...(a.data || []), ...(b.data || [])].filter(t => t.last_message).sort((x, y) => new Date(y.last_at) - new Date(x.last_at)).slice(0, 60);
            const pm = await people([...new Set(rows.map(t => peerOf(t, id)))]);
            res.json({ threads: rows.map(t => shape(t, id, pm)) });
        } catch (e) { res.status(500).json({ error: 'Could not load chats' }); }
    });
    app.post('/api/chat/open', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const peer = String(req.body.peer || '');
            if (!/^\d{3,20}$/.test(peer) || peer === id) return res.status(400).json({ error: 'Invalid user' });
            const pm = await people([peer]);
            if (!pm[peer]) return res.status(404).json({ error: 'User not found' });
            if (await blocked(id, peer)) return res.status(403).json({ error: 'You cannot message this user.' });
            const t = await getOrCreateThread(id, peer);
            if (!t) return res.status(500).json({ error: 'Could not open chat' });
            res.json({ thread: shape(t, id, pm) });
        } catch (e) { res.status(500).json({ error: 'Could not open chat' }); }
    });
    app.post('/api/chat/messages', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            let q = supabase.from('chat_messages').select('id,sender_id,body,created_at,reply_to,edited,deleted,reacts').eq('thread_id', t.id).order('id', { ascending: false }).limit(40);
            const before = parseInt(req.body.before); if (before > 0) q = q.lt('id', before);
            const { data } = await q;
            const rids = [...new Set((data || []).map(m => m.reply_to).filter(Boolean))];
            const rmap = {};
            if (rids.length) { const { data: rr } = await supabase.from('chat_messages').select('id,sender_id,body,deleted').eq('thread_id', t.id).in('id', rids); (rr || []).forEach(r => { rmap[r.id] = { id: r.id, mine: r.sender_id === id, body: r.deleted ? '' : String(r.body || '').slice(0, 120) }; }); }
            const msgs = (data || []).reverse().map(m => ({ id: m.id, mine: m.sender_id === id, body: m.deleted ? '' : m.body, at: m.created_at, edited: !!m.edited, deleted: !!m.deleted, reacts: reactsFor(m.reacts, id), reply: m.reply_to ? (rmap[m.reply_to] || null) : null }));
            // opening the latest page = read
            if (!(before > 0)) {
                const mineCol = t.user_a === id ? 'unread_a' : 'unread_b';
                if (t[mineCol] > 0) { await supabase.from('chat_threads').update({ [mineCol]: 0 }).eq('id', t.id); emit(peerOf(t, id), { t: 'read', thread: t.id }); }
            }
            const pm = await people([peerOf(t, id)]);
            const blockedByMe = await supabase.from('chat_blocks').select('blocker').eq('blocker', id).eq('blocked', peerOf(t, id)).maybeSingle();
            res.json({ messages: msgs, peerUnread: (t.user_a === id ? t.unread_b : t.unread_a) || 0, more: msgs.length === 40, thread: shape(t, id, pm), blocked: !!blockedByMe.data });
        } catch (e) { res.status(500).json({ error: 'Could not load messages' }); }
    });
    app.post('/api/chat/read', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            const col = t.user_a === id ? 'unread_a' : 'unread_b';
            if (t[col] > 0) { await supabase.from('chat_threads').update({ [col]: 0 }).eq('id', t.id); emit(peerOf(t, id), { t: 'read', thread: t.id }); }
            res.json({ ok: true });
        } catch (e) { res.json({ ok: false }); }
    });
    app.post('/api/chat/send', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            if (limited(id, 20, 60000)) return res.status(429).json({ error: 'Slow down a little.' });
            let body = cleanBody(req.body.body); if (body) body = await ceGuard(id, body);
            const fw = req.body.fw;   // forwarded post / short
            if (fw && (fw.k === 'post' || fw.k === 'video') && /^\d{1,12}$/.test(String(fw.id))) body = `[[fw:${fw.k}:${fw.id}]]`; if (!body) return res.status(400).json({ error: 'Empty message' });
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            const peer = peerOf(t, id);
            if (await blocked(id, peer)) return res.status(403).json({ error: 'You cannot message this user.' });
            let replyTo = null, replyInfo = null;
            const rid = parseInt(req.body.reply);
            if (rid > 0) { const { data: rm } = await supabase.from('chat_messages').select('id,sender_id,body,deleted').eq('id', rid).eq('thread_id', t.id).maybeSingle(); if (rm) { replyTo = rm.id; replyInfo = { id: rm.id, mine: rm.sender_id === id, body: rm.deleted ? '' : String(rm.body || '').slice(0, 120) }; } }
            const { data: m, error } = await supabase.from('chat_messages').insert([{ thread_id: t.id, sender_id: id, body, reply_to: replyTo }]).select('id,created_at').single();
            if (error) throw error;
            const col = t.user_a === peer ? 'unread_a' : 'unread_b';
            await supabase.from('chat_threads').update({ last_message: /^\[\[fw:/.test(body) ? '\u21AA Forwarded ' + (body.includes(':video:') ? 'Short' : 'post') : body.slice(0, 120), last_sender: id, last_at: m.created_at, [col]: (t[col] || 0) + 1 }).eq('id', t.id);
            const msg = { id: m.id, body, at: m.created_at, reply: replyInfo };
            emit(peer, { t: 'msg', thread: t.id, msg: { ...msg, mine: false, reply: replyInfo ? { ...replyInfo, mine: !replyInfo.mine } : null }, from: id });
            emit(id, { t: 'sent', thread: t.id, cid: req.body.cid || null, msg: { ...msg, mine: true } });   // other open devices
            notifyOffline(id, peer, t.id, body);
            res.json({ ok: true, msg: { ...msg, mine: true } });
        } catch (e) { res.status(500).json({ error: 'Could not send' }); }
    });
    // one Telegram ping per conversation per 30 min, only if the receiver is not in the app right now
    const pinged = new Map();
    async function notifyOffline(from, to, tid, body) {
        try {
            if (!isRealTgId(to) || onlineRecently(to, 90000)) return;
            try { const { data: tt } = await supabase.from('chat_threads').select('user_a,mute_a,mute_b').eq('id', tid).maybeSingle(); if (tt && (tt.user_a === to ? tt.mute_a : tt.mute_b)) return; } catch (e) {}
            const k = to + ':' + tid, last = pinged.get(k) || 0;
            if (Date.now() - last < 2 * 60000) return;      // at most one ping per chat every 2 minutes
            pinged.set(k, Date.now()); if (pinged.size > 5000) pinged.delete(pinged.keys().next().value);
            const pm = await people([from]);
            const name = ((pm[from] && pm[from].name) || 'Someone').slice(0, 40);
            const plain = String(body || '').replace(/\[\[ce:\d+\]\]/g, '\u2B50');
            const lines = plain.split('\n').slice(0, 2).join('\n').slice(0, 160);
            const base = process.env.MINI_APP_URL;
            const text = `\uD83D\uDCAC ${name}\n\n${lines}\n\n\u2014 New message on SnapPages`;
            const kb = base ? { reply_markup: { inline_keyboard: [[
                { text: '\uD83D\uDCAC Open Chat', web_app: { url: `${base}?startapp=chats` } },
                { text: '\u21A9\uFE0F Reply', web_app: { url: `${base}?startapp=chat_${tid}` } }]] } } : {};
            await bot.telegram.sendMessage(to, text, kb);
        } catch (e) { /* user blocked the bot etc. */ }
    }
    app.post('/api/chat/edit', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            if (limited(id, 30, 60000)) return res.status(429).json({ error: 'Slow down a little.' });
            let body = cleanBody(req.body.body); if (!body) return res.status(400).json({ error: 'Empty message' });
            body = await ceGuard(id, body);
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            const mid = parseInt(req.body.id) || 0;
            const { data: m } = await supabase.from('chat_messages').select('id,sender_id,created_at,deleted').eq('id', mid).eq('thread_id', t.id).maybeSingle();
            if (!m || m.sender_id !== id || m.deleted) return res.status(403).json({ error: 'You cannot edit this message.' });
            if (Date.now() - new Date(m.created_at).getTime() > 48 * 3600000) return res.status(403).json({ error: 'Messages older than 48 hours cannot be edited.' });
            await supabase.from('chat_messages').update({ body, edited: true }).eq('id', mid);
            const ev = { t: 'edit', thread: t.id, id: mid, body };
            emit(peerOf(t, id), ev); emit(id, ev);
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ error: 'Could not edit' }); }
    });
    app.post('/api/chat/delete', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            const mid = parseInt(req.body.id) || 0;
            const { data: m } = await supabase.from('chat_messages').select('id,sender_id').eq('id', mid).eq('thread_id', t.id).maybeSingle();
            if (!m || m.sender_id !== id) return res.status(403).json({ error: 'You can only delete your own messages.' });
            await supabase.from('chat_messages').update({ body: '', deleted: true }).eq('id', mid);
            const ev = { t: 'del', thread: t.id, id: mid };
            emit(peerOf(t, id), ev); emit(id, ev);
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ error: 'Could not delete' }); }
    });
    app.post('/api/chat/pref', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            const a = t.user_a === id, upd = {};
            if (typeof req.body.pin === 'boolean') upd[a ? 'pin_a' : 'pin_b'] = req.body.pin;
            if (typeof req.body.mute === 'boolean') upd[a ? 'mute_a' : 'mute_b'] = req.body.mute;
            if (Object.keys(upd).length) await supabase.from('chat_threads').update(upd).eq('id', t.id);
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ error: 'Could not save' }); }
    });
    app.post('/api/chat/react', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            if (limited(id, 40, 60000)) return res.status(429).json({ error: 'Slow down a little.' });
            const em = String(req.body.emoji || ''); if (!REACTS.includes(em)) return res.status(400).json({ error: 'Invalid reaction' });
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            const mid = parseInt(req.body.id) || 0;
            const { data: m } = await supabase.from('chat_messages').select('id,reacts,deleted').eq('id', mid).eq('thread_id', t.id).maybeSingle();
            if (!m || m.deleted) return res.status(404).json({ error: 'Message not found' });
            const r = { ...(m.reacts || {}) }; if (r[id] === em) delete r[id]; else r[id] = em;
            await supabase.from('chat_messages').update({ reacts: r }).eq('id', mid);
            const peer = peerOf(t, id);
            emit(peer, { t: 'react', thread: t.id, id: mid, reacts: reactsFor(r, peer) }); emit(id, { t: 'react', thread: t.id, id: mid, reacts: reactsFor(r, id) });
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ error: 'Could not react' }); }
    });
    app.post('/api/chat/typing', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try { if (limited(id, 30, 60000)) return res.json({ ok: true }); const t = await myThread(id, req.body.thread); if (t) emit(peerOf(t, id), { t: 'typing', thread: t.id }); } catch (e) {}
        res.json({ ok: true });
    });
    app.post('/api/chat/block', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const peer = String(req.body.peer || ''); if (!/^\d{3,20}$/.test(peer) || peer === id) return res.status(400).json({ error: 'Invalid user' });
            if (req.body.on === false) await supabase.from('chat_blocks').delete().eq('blocker', id).eq('blocked', peer);
            else await supabase.from('chat_blocks').upsert([{ blocker: id, blocked: peer }]);
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ error: 'Failed' }); }
    });
    app.post('/api/chat/report', async (req, res) => {
        const id = await auth(req, res); if (!id) return;
        try {
            const t = await myThread(id, req.body.thread); if (!t) return res.status(404).json({ error: 'Chat not found' });
            const { data } = await supabase.from('chat_messages').select('sender_id,body,created_at').eq('thread_id', t.id).order('id', { ascending: false }).limit(20);
            await supabase.from('chat_reports').insert([{ reporter: id, reported: peerOf(t, id), kind: 'dm', thread_id: t.id, sample: data || [] }]);
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ error: 'Failed' }); }
    });

    // ---------- Random Chat (memory only) ----------
    const NICKS = ['Fox', 'Panda', 'Owl', 'Koala', 'Tiger', 'Otter', 'Falcon', 'Dolphin', 'Lynx', 'Penguin', 'Wolf', 'Bunny'];
    const queue = [];                 // [{ id, since }]
    const sess = new Map();           // sid -> { id, a, b, msgs:[], nick:{a,b}, fr:{}, last, started }
    const inSess = new Map();         // uid -> sid
    const recent = new Map();         // uid -> Map(partner -> ts)   (don't rematch immediately)
    let sidSeq = 1;
    const nickFor = () => `${NICKS[Math.floor(Math.random() * NICKS.length)]} ${Math.floor(100 + Math.random() * 900)}`;
    const other = (s, id) => (s.a === id ? s.b : s.a);
    function endSession(s, byId, why) {
        if (!sess.has(s.id)) return;
        sess.delete(s.id); inSess.delete(s.a); inSess.delete(s.b);
        const o = other(s, byId); emit(o, { t: 'r_end', why: why || 'left' });
    }
    const rmQueue = (id) => { const i = queue.findIndex(q => q.id === id); if (i >= 0) queue.splice(i, 1); };
    function rview(s, id) { return { sid: s.id, nick: s.a === id ? s.nick.b : s.nick.a, color: (s.a === id ? s.col.b : s.col.a), msgs: s.msgs.map(m => ({ mine: m.from === id, body: m.body, at: m.at })), friend: { me: !!s.fr[id], them: !!s.fr[other(s, id)] } }; }
    async function blockSet(id) {
        const { data } = await supabase.from('chat_blocks').select('blocker,blocked').or(`blocker.eq.${id},blocked.eq.${id}`).limit(500);
        const set = new Set(); (data || []).forEach(r => { set.add(r.blocker === id ? r.blocked : r.blocker); }); return set;
    }
    app.post('/api/chat/random/join', async (req, res) => {
        const id = await auth(req, res, true); if (!id) return;
        try {
            if (inSess.has(id)) return res.json({ state: 'chatting', session: rview(sess.get(inSess.get(id)), id) });
            if (limited(id + ':j', 30, 60000)) return res.status(429).json({ error: 'Too many tries, wait a moment.' });
            rmQueue(id);
            const bl = await blockSet(id), rc = recent.get(id) || new Map(), now = Date.now();
            const idx = queue.findIndex(q => q.id !== id && !bl.has(q.id) && !(rc.get(q.id) > now - 10 * 60000) && onlineRecently(q.id, 70000));
            if (idx < 0) { queue.push({ id, since: now }); return res.json({ state: 'searching' }); }
            const [other_] = queue.splice(idx, 1);
            const s = { id: sidSeq++, a: other_.id, b: id, msgs: [], nick: { a: nickFor(), b: nickFor() }, col: { a: Math.floor(Math.random() * 8), b: Math.floor(Math.random() * 8) }, fr: {}, last: now, started: now };
            sess.set(s.id, s); inSess.set(s.a, s.id); inSess.set(s.b, s.id);
            for (const [x, y] of [[s.a, s.b], [s.b, s.a]]) { const m = recent.get(x) || new Map(); m.set(y, now); recent.set(x, m); }
            emit(s.a, { t: 'r_match', session: rview(s, s.a) });
            res.json({ state: 'chatting', session: rview(s, id) });
        } catch (e) { res.status(500).json({ error: 'Could not search' }); }
    });
    app.post('/api/chat/random/state', async (req, res) => {
        const id = await auth(req, res, true); if (!id) return;
        if (inSess.has(id)) return res.json({ state: 'chatting', session: rview(sess.get(inSess.get(id)), id) });
        res.json({ state: queue.some(q => q.id === id) ? 'searching' : 'idle' });
    });
    app.post('/api/chat/random/leave', async (req, res) => {
        const id = await auth(req, res, true); if (!id) return;
        rmQueue(id);
        const s = inSess.has(id) && sess.get(inSess.get(id)); if (s) endSession(s, id, 'left');
        res.json({ ok: true });
    });
    app.post('/api/chat/random/send', async (req, res) => {
        const id = await auth(req, res, true); if (!id) return;
        const s = inSess.has(id) && sess.get(inSess.get(id)); if (!s) return res.status(409).json({ error: 'Not in a chat' });
        if (limited(id + ':r', 30, 60000)) return res.status(429).json({ error: 'Slow down a little.' });
        const body = cleanBody(req.body.body); if (!body) return res.status(400).json({ error: 'Empty message' });
        const m = { from: id, body, at: new Date().toISOString() };
        s.msgs.push(m); if (s.msgs.length > 50) s.msgs.shift(); s.last = Date.now();
        emit(other(s, id), { t: 'r_msg', msg: { mine: false, body, at: m.at } });
        res.json({ ok: true, msg: { mine: true, body, at: m.at } });
    });
    app.post('/api/chat/random/friend', async (req, res) => {
        const id = await auth(req, res, true); if (!id) return;
        try {
            const s = inSess.has(id) && sess.get(inSess.get(id)); if (!s) return res.status(409).json({ error: 'Not in a chat' });
            if (!isRealTgId(id) || !isRealTgId(other(s, id))) return res.status(400).json({ error: 'Friend requests need real Telegram accounts.' });
            s.fr[id] = true; const o = other(s, id);
            if (!s.fr[o]) { emit(o, { t: 'r_friendreq' }); return res.json({ state: 'requested' }); }
            // both agreed: reveal profiles and open a normal DM thread
            const pm = await people([id, o]);
            const t = await getOrCreateThread(id, o);
            emit(o, { t: 'r_friends', peer: pm[id], thread: t && t.id });
            emit(id, { t: 'r_friends', peer: pm[o], thread: t && t.id });
            endSession(s, id, 'friends'); inSess.delete(id); inSess.delete(o);
            res.json({ state: 'friends', peer: pm[o], thread: t && t.id });
        } catch (e) { res.status(500).json({ error: 'Failed' }); }
    });
    app.post('/api/chat/random/report', async (req, res) => {
        const id = await auth(req, res, true); if (!id) return;
        try {
            const s = inSess.has(id) && sess.get(inSess.get(id)); if (!s) return res.json({ ok: true });
            const o = other(s, id);
            await supabase.from('chat_reports').insert([{ reporter: id, reported: o, kind: 'random', sample: s.msgs.slice(-20) }]);
            await supabase.from('chat_blocks').upsert([{ blocker: id, blocked: o }]);
            endSession(s, id, 'reported');
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ error: 'Failed' }); }
    });

    // ---------- housekeeping ----------
    setInterval(() => {
        const now = Date.now();
        for (let i = queue.length - 1; i >= 0; i--) if (!onlineRecently(queue[i].id, 70000) || now - queue[i].since > 10 * 60000) queue.splice(i, 1);
        for (const s of [...sess.values()]) {
            if (now - s.last > 10 * 60000) { sess.delete(s.id); inSess.delete(s.a); inSess.delete(s.b); emit(s.a, { t: 'r_end', why: 'idle' }); emit(s.b, { t: 'r_end', why: 'idle' }); }
            else for (const x of [s.a, s.b]) if (!onlineRecently(x, 90000)) endSession(s, x, 'offline');
        }
        for (const [id, h] of hub) if (!h.waiters.size && now - h.seen > 180000) hub.delete(id);
        for (const [id, m] of recent) { for (const [k, ts] of m) if (now - ts > 10 * 60000) m.delete(k); if (!m.size) recent.delete(id); }
        for (const [k, a] of rl) if (!a.length || now - a[a.length - 1] > 120000) rl.delete(k);
    }, 20000).unref();
    setInterval(async () => {   // keep the free database small
        try { await supabase.from('chat_messages').delete().lt('created_at', new Date(Date.now() - 60 * 86400000).toISOString()); } catch (e) {}
    }, 6 * 3600000).unref();

    // ---------- admin ----------
    const guard = [requireAdminUser, requireAdminPassword];
    app.post('/api/admin/chat/get', ...guard, async (req, res) => {
        const c = await cfg(true);
        let reports = [];
        try { const r = await supabase.from('chat_reports').select('id,reporter,reported,kind,created_at').order('id', { ascending: false }).limit(15); reports = r.data || []; } catch (e) {}
        const { data: pk } = await supabase.from('app_settings').select('value').eq('key', 'chat_emoji_packs').maybeSingle();
        res.json({ on: c.on, random: c.random, packs: (pk && pk.value) || '', live: { searching: queue.length, sessions: sess.size, online: [...hub.values()].filter(h => Date.now() - h.seen < 60000).length }, reports });
    });
    app.post('/api/admin/chat/save', ...guard, async (req, res) => {
        try {
            const rows = [];
            if (req.body.on !== undefined) rows.push({ key: 'chat_on', value: req.body.on ? 'true' : 'false' });
            if (req.body.random !== undefined) rows.push({ key: 'random_on', value: req.body.random ? 'true' : 'false' });
            if (typeof req.body.packs === 'string') { rows.push({ key: 'chat_emoji_packs', value: req.body.packs.slice(0, 400) }); packC.ts = 0; }
            if (rows.length) { const { error } = await supabase.from('app_settings').upsert(rows); if (error) throw error; }
            await cfg(true); res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
}
module.exports = { register };
