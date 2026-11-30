// ================= Admin control center: overview, users, content, channels, money =================
// Registered from server.js:  require('./admin2').register({ app, supabase, requireAdminUser, requireAdminPassword, fetchUsersWithChannels })
function register(ctx) {
    const { app, supabase, requireAdminUser, requireAdminPassword, fetchUsersWithChannels } = ctx;
    const guard = [requireAdminUser, requireAdminPassword];
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
    const cnt = async (t, f) => { try { let q = supabase.from(t).select('*', { count: 'exact', head: true }); if (f) q = f(q); const { count, error } = await q; return error ? null : (count || 0); } catch (e) { return null; } };
    const safe = async (p) => { try { const r = await p; return r.error ? { data: null } : r; } catch (e) { return { data: null }; } };
    const esc = (s) => String(s || '').replace(/[%,()]/g, ' ').trim();

    // One call that powers the dashboard: totals, active users, growth, money, moderation
    app.post('/api/admin/overview', ...guard, async (req, res) => {
        try {
            const [users, posts, videos, stories, comments, reports, banned, bannedCh, verified, newToday, new7, dau, wau, mau] = await Promise.all([
                cnt('users'), cnt('posts'), cnt('videos'), cnt('stories'), cnt('comments'), cnt('reports'), cnt('banned_users'), cnt('banned_channels'),
                cnt('users', q => q.eq('is_verified', true)),
                cnt('users', q => q.gte('created_at', day(0))), cnt('users', q => q.gte('created_at', day(6))),
                cnt('users', q => q.gte('last_active_date', day(0))), cnt('users', q => q.gte('last_active_date', day(6))), cnt('users', q => q.gte('last_active_date', day(29)))
            ]);
            const [dep, wal, pend, unl] = await Promise.all([
                safe(supabase.from('star_deposits').select('stars,status').limit(5000)),
                safe(supabase.from('users').select('stars_balance').gt('stars_balance', 0).limit(5000)),
                safe(supabase.from('star_payouts').select('stars,status').limit(2000)),
                cnt('unlocks')
            ]);
            const paid = (dep.data || []).filter(d => /paid|ok|done|complete/i.test(d.status || ''));
            const pays = pend.data || [];
            const sum = (a, k) => a.reduce((s, r) => s + (Number(r[k]) || 0), 0);
            let channels = 0;
            try { const { data } = await fetchUsersWithChannels('channels'); channels = (data || []).reduce((s, u) => s + ((u.channels && u.channels.length) || 0), 0); } catch (e) {}
            res.json({
                users, posts, videos, stories, comments, reports, banned, bannedCh, verified, channels,
                active: { today: dau, week: wau, month: mau, hasColumn: dau !== null },
                growth: { today: newToday, week: new7 },
                stars: {
                    deposits: paid.length, depositStars: sum(paid, 'stars'), inWallets: sum(wal.data || [], 'stars_balance'), unlocks: unl,
                    payoutsPending: pays.filter(p => /pending|failed/i.test(p.status || '')).length,
                    payoutsPendingStars: sum(pays.filter(p => /pending|failed/i.test(p.status || '')), 'stars'),
                    payoutsDone: pays.filter(p => /paid|done|sent/i.test(p.status || '')).length
                }
            });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    // Users: search by name / @username / Telegram ID, sort, page
    app.post('/api/admin/users', ...guard, async (req, res) => {
        try {
            const q = esc(req.body.q).replace(/^@/, ''), page = Math.max(0, parseInt(req.body.page) || 0), size = 20;
            const sort = { new: 'created_at', active: 'last_active_date', stars: 'stars_balance' }[req.body.sort] || 'created_at';
            const cols = 'tg_id,name,username,photo_url,is_verified,is_admin,stars_balance,created_at,last_active_date';
            let query = supabase.from('users').select(cols);
            if (q) query = /^\d+$/.test(q) ? query.eq('tg_id', q) : query.or(`name.ilike.%${q}%,username.ilike.%${q}%`);
            if (req.body.filter === 'verified') query = query.eq('is_verified', true);
            let { data, error } = await query.order(sort, { ascending: false, nullsFirst: false }).range(page * size, page * size + size - 1);
            if (error) ({ data, error } = await supabase.from('users').select('tg_id,name,username,photo_url,is_verified,created_at').order('created_at', { ascending: false }).range(page * size, page * size + size - 1));
            if (error) throw error;
            const ids = (data || []).map(u => u.tg_id);
            const { data: bn } = ids.length ? await safe(supabase.from('banned_users').select('tg_id').in('tg_id', ids)) : { data: [] };
            const bset = new Set((bn || []).map(b => String(b.tg_id)));
            res.json({ users: (data || []).map(u => ({ ...u, banned: bset.has(String(u.tg_id)) })), more: (data || []).length === size });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    app.post('/api/admin/userDetail', ...guard, async (req, res) => {
        try {
            const id = String(req.body.id || '');
            const { data: u } = await supabase.from('users').select('*').eq('tg_id', id).maybeSingle();
            if (!u) return res.status(404).json({ error: 'User not found' });
            const [posts, videos, comments, refs, banned, tx] = await Promise.all([
                cnt('posts', q => q.eq('author_id', id)), cnt('videos', q => q.eq('author_id', id)), cnt('comments', q => q.eq('author_id', id)),
                cnt('users', q => q.eq('referred_by', id)),
                safe(supabase.from('banned_users').select('tg_id').eq('tg_id', id).maybeSingle()),
                safe(supabase.from('star_txns').select('kind,amount,note,created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(8))
            ]);
            res.json({
                id, name: u.name, username: u.username, photo_url: u.photo_url, verified: !!u.is_verified, admin: !!u.is_admin, premium: !!u.is_tg_premium,
                balance: u.stars_balance || 0, joined: u.created_at, lastActive: u.last_active_date || null, streak: u.streak_count || 0,
                referredBy: u.referred_by || null, channels: (u.channels || []).map(c => ({ id: c.id, name: c.name, username: c.username, verified: !!c.verified })),
                counts: { posts, videos, comments, referrals: refs }, banned: !!(banned.data), txns: tx.data || []
            });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    app.post('/api/admin/unbanUser', ...guard, async (req, res) => {
        try {
            const id = String(req.body.id || '');
            if (!id) return res.status(400).json({ error: 'Missing id' });
            await supabase.from('banned_users').delete().eq('tg_id', id);
            res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    app.post('/api/admin/unbanChannel', ...guard, async (req, res) => {
        try { await supabase.from('banned_channels').delete().eq('channel_id', String(req.body.id || '')); res.json({ success: true }); }
        catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    // Latest content for moderation: posts, reels, stories
    app.post('/api/admin/content', ...guard, async (req, res) => {
        try {
            const kind = ['post', 'video', 'story'].includes(req.body.kind) ? req.body.kind : 'post', page = Math.max(0, parseInt(req.body.page) || 0), size = 15;
            const table = { post: 'posts', video: 'videos', story: 'stories' }[kind];
            const cols = { post: 'id,author_id,author_name,text,image_urls,likes_count,price,created_at', video: 'id,author_id,author_name,caption,likes_count,price,created_at', story: 'id,author_id,author_name,caption,media_type,image_url,created_at' }[kind];
            let { data, error } = await supabase.from(table).select(cols).order('created_at', { ascending: false }).range(page * size, page * size + size - 1);
            if (error) ({ data, error } = await supabase.from(table).select('id,author_id,author_name,created_at').order('created_at', { ascending: false }).range(page * size, page * size + size - 1));
            if (error) throw error;
            const items = (data || []).map(r => ({
                id: r.id, kind, authorId: r.author_id, author: r.author_name, at: r.created_at, likes: r.likes_count || 0, paid: !!r.price,
                text: (r.text || r.caption || '').slice(0, 160), thumb: kind === 'post' ? ((r.image_urls || [])[0] || '') : '', media: r.media_type || ''
            }));
            res.json({ items, more: items.length === size });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    app.post('/api/admin/removeStory', ...guard, async (req, res) => {
        try {
            const id = req.body.id;
            await supabase.from('stories').delete().eq('id', id);
            await safe(supabase.from('story_reactions').delete().eq('story_id', id));
            await safe(supabase.from('story_views').delete().eq('story_id', id));
            res.json({ success: true });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    // Every channel registered in the app, with owner and ban state
    app.post('/api/admin/channels', ...guard, async (req, res) => {
        try {
            const { data: owners, error } = await fetchUsersWithChannels('tg_id,name,username,channels');
            if (error) throw error;
            const { data: bn } = await safe(supabase.from('banned_channels').select('channel_id'));
            const bset = new Set((bn || []).map(b => String(b.channel_id)));
            const q = esc(req.body.q).toLowerCase().replace(/^@/, '');
            const out = [];
            for (const o of (owners || [])) for (const c of (o.channels || [])) {
                if (q && !`${c.name || ''} ${c.username || ''} ${c.id}`.toLowerCase().includes(q)) continue;
                out.push({ id: c.id, name: c.name || '', username: c.username && c.username !== 'private' ? c.username : '', verified: !!c.verified, owner: o.name, ownerId: o.tg_id, banned: bset.has(String(c.id)) });
            }
            res.json({ channels: out.slice(0, 200), total: out.length, banned: [...bset].filter(id => !out.some(c => String(c.id) === id)) });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });

    // Money ledger: latest deposits, payouts and wallet transactions
    app.post('/api/admin/ledger', ...guard, async (req, res) => {
        try {
            const [dep, pay, tx] = await Promise.all([
                safe(supabase.from('star_deposits').select('user_id,stars,amount,currency,status,created_at').order('created_at', { ascending: false }).limit(25)),
                safe(supabase.from('star_payouts').select('id,user_id,stars,status,created_at').order('created_at', { ascending: false }).limit(25)),
                safe(supabase.from('star_txns').select('user_id,kind,amount,note,created_at').order('created_at', { ascending: false }).limit(40))
            ]);
            res.json({ deposits: dep.data || [], payouts: pay.data || [], txns: tx.data || [] });
        } catch (e) { res.status(500).json({ error: e.message || String(e) }); }
    });
}
module.exports = { register };
