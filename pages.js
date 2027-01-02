// ===== Pages & Blogs: Premium users create a page (name, photo, social links) and publish articles =====
function register({ app, supabase, validateTGData, isRealTgId, uploadImage }) {
    const founder = () => String(process.env.FOUNDER_ID || '7767338426');
    const clean = (t, n) => String(t == null ? '' : t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
    const okUrl = (u) => /^https:\/\/[^\s<>"']{3,300}$/i.test(u);
    const who = (req, res, real) => {
        const u = validateTGData(req.body && req.body.initData);
        if (!u) { res.status(403).json({ error: 'Unauthorized' }); return null; }
        if (real && !isRealTgId(u.id)) { res.status(403).json({ error: 'Log in with Telegram to use Pages.' }); return null; }
        return String(u.id);
    };
    async function isPremium(id) {
        if (id === founder()) return true;
        const { data } = await supabase.from('users').select('premium_until').eq('tg_id', id).maybeSingle();
        return !!(data && data.premium_until && new Date(data.premium_until).getTime() > Date.now());
    }
    async function pagesById(ids) {
        const out = {}; if (!ids.length) return out;
        const { data } = await supabase.from('pages').select('id,owner_id,name,photo_url').in('id', ids);
        (data || []).forEach(p => { out[p.id] = p; });
        return out;
    }
    const fail = (res, e) => { console.error('pages:', e && e.message || e); res.status(500).json({ error: 'Something went wrong' }); };

    // latest articles from all pages (Home → Blogs tab)
    app.post('/api/pages/blogs', async (req, res) => {
        if (!who(req, res)) return;
        try {
            const before = parseInt(req.body.before) || 0;
            let q = supabase.from('page_articles').select('id,page_id,title,body,created_at').order('id', { ascending: false }).limit(10);
            if (before) q = q.lt('id', before);
            const { data, error } = await q; if (error) throw error;
            const pg = await pagesById([...new Set((data || []).map(a => a.page_id))]);
            res.set('Cache-Control', 'no-store');
            res.json({ items: (data || []).map(a => ({ id: a.id, title: a.title, excerpt: a.body.slice(0, 180), created_at: a.created_at, page: pg[a.page_id] ? { id: pg[a.page_id].id, name: pg[a.page_id].name, photo: pg[a.page_id].photo_url || '' } : null })), more: (data || []).length === 10 });
        } catch (e) { fail(res, e); }
    });
    app.post('/api/pages/get', async (req, res) => {
        const me = who(req, res); if (!me) return;
        try {
            const { data: p } = await supabase.from('pages').select('*').eq('id', parseInt(req.body.pageId) || 0).maybeSingle();
            if (!p) return res.status(404).json({ error: 'Page not found' });
            const { data: arts } = await supabase.from('page_articles').select('id,title,body,created_at').eq('page_id', p.id).order('id', { ascending: false }).limit(40);
            const aid = parseInt(req.body.articleId) || 0;
            if (aid && arts && !arts.some(a => a.id === aid)) { const { data: one } = await supabase.from('page_articles').select('id,title,body,created_at').eq('id', aid).eq('page_id', p.id).maybeSingle(); if (one) arts.push(one); }
            const { data: o } = await supabase.from('users').select('photo_url,premium_until,is_verified').eq('tg_id', p.owner_id).maybeSingle();
            res.json({ page: { id: p.id, name: p.name, bio: p.bio || '', photo: p.photo_url || (o && o.photo_url) || '', links: p.links || [], verified: (o && o.is_verified ? true : false) && (o.premium_until && new Date(o.premium_until) > new Date()) ? 3 : (o && o.is_verified ? true : ((o && o.premium_until && new Date(o.premium_until) > new Date()) ? 2 : false)), owner_id: p.owner_id }, mine: p.owner_id === me, articles: (arts || []).map(a => ({ id: a.id, title: a.title, body: a.body, created_at: a.created_at })) });
        } catch (e) { fail(res, e); }
    });
    app.post('/api/pages/mine', async (req, res) => {
        const me = who(req, res, true); if (!me) return;
        try {
            const { data: p } = await supabase.from('pages').select('*').eq('owner_id', me).maybeSingle();
            res.json({ page: p || null, premium: await isPremium(me) });
        } catch (e) { fail(res, e); }
    });
    app.post('/api/pages/save', async (req, res) => {
        const me = who(req, res, true); if (!me) return;
        try {
            if (!(await isPremium(me))) return res.status(402).json({ error: 'Pages are a Premium feature.', needPremium: true });
            const name = clean(req.body.name, 60); if (name.length < 2) return res.status(400).json({ error: 'Page name is too short.' });
            const links = (Array.isArray(req.body.links) ? req.body.links : []).slice(0, 6).map(l => ({ label: clean(l && l.label, 24), url: clean(l && l.url, 300) })).filter(l => okUrl(l.url));
            const row = { owner_id: me, name, bio: clean(req.body.bio, 300), links };
            if (typeof req.body.photoBase64 === 'string' && req.body.photoBase64.length > 100) {
                if (req.body.photoBase64.length > 2500000) return res.status(413).json({ error: 'Photo is too large.' });
                const url = uploadImage ? await uploadImage(req.body.photoBase64) : null;
                if (!url) return res.status(500).json({ error: 'Photo upload failed. Please try again.' });
                row.photo_url = url;
            }
            const { data: ex } = await supabase.from('pages').select('id').eq('owner_id', me).maybeSingle();
            const r = ex ? await supabase.from('pages').update(row).eq('id', ex.id).select('id').single() : await supabase.from('pages').insert([row]).select('id').single();
            if (r.error) throw r.error;
            res.json({ success: true, id: r.data.id });
        } catch (e) { fail(res, e); }
    });
    app.post('/api/pages/upload', async (req, res) => {
        const u = validateTGData(req.body && req.body.initData); if (!u) return res.status(403).json({ error: 'Unauthorized' });
        const me = String(u.id);
        try {
            if (!(await isPremium(me))) return res.status(402).json({ error: 'Publishing is a Premium feature.', needPremium: true });
            const b = req.body.imageBase64;
            if (typeof b !== 'string' || b.length < 100 || b.length > 2500000) return res.status(413).json({ error: 'Image is too large.' });
            const url = uploadImage ? await uploadImage(b) : null;
            if (!url) return res.status(500).json({ error: 'Upload failed.' });
            res.json({ ok: true, url });
        } catch (e) { fail(res, e); }
    });
    app.post('/api/pages/articleSave', async (req, res) => {
        const me = who(req, res, true); if (!me) return;
        try {
            if (!(await isPremium(me))) return res.status(402).json({ error: 'Publishing is a Premium feature.', needPremium: true });
            const { data: p } = await supabase.from('pages').select('id').eq('owner_id', me).maybeSingle();
            if (!p) return res.status(400).json({ error: 'Create your page first.' });
            const title = clean(req.body.title, 120), body = clean(req.body.body, 20000);
            if (title.length < 2 || body.length < 10) return res.status(400).json({ error: 'Add a title and some text.' });
            if (req.body.id) {
                const { error } = await supabase.from('page_articles').update({ title, body, updated_at: new Date().toISOString() }).eq('id', parseInt(req.body.id)).eq('owner_id', me);
                if (error) throw error; return res.json({ success: true });
            }
            const since = new Date(Date.now() - 86400000).toISOString();
            const { count } = await supabase.from('page_articles').select('id', { count: 'exact', head: true }).eq('owner_id', me).gte('created_at', since);
            if ((count || 0) >= 20) return res.status(429).json({ error: 'Daily article limit reached.' });
            const { data, error } = await supabase.from('page_articles').insert([{ page_id: p.id, owner_id: me, title, body }]).select('id').single();
            if (error) throw error; res.json({ success: true, id: data.id });
        } catch (e) { fail(res, e); }
    });
    app.post('/api/pages/articleDelete', async (req, res) => {
        const me = who(req, res, true); if (!me) return;
        try {
            const q = supabase.from('page_articles').delete().eq('id', parseInt(req.body.id) || 0);
            const { error } = me === founder() ? await q : await q.eq('owner_id', me);
            if (error) throw error; res.json({ success: true });
        } catch (e) { fail(res, e); }
    });
}
module.exports = { register };
