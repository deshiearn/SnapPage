'use strict';
// ================= Pages & Blogs (Premium creators) =================
(function () {
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const post = async (url, body) => {
        try {
            const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tgAuth(), ...body }) });
            let j = {}; try { j = await r.json(); } catch (e) {}
            if (r.status === 404 || r.status === 502 || r.status === 503 && !j.error) j.error = 'The server is being updated. Please try again in a minute.';
        return { ok: r.ok, status: r.status, ...j };
        } catch (e) { return { ok: false, error: 'Network error' }; }
    };
    const ago = (d) => { const s = (Date.now() - new Date(d)) / 1000; return s < 3600 ? Math.max(1, Math.round(s / 60)) + 'm' : s < 86400 ? Math.round(s / 3600) + 'h' : Math.round(s / 86400) + 'd'; };
    const para = (t) => esc(t).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
    const av = (p) => p || 'https://ui-avatars.com/api/?name=P&background=0a84ff&color=fff';
    const off = () => { if (window.featureOff && featureOff('pages')) { showFeatureOff('pages'); return true; } return false; };

    // ---------- Home → Blogs tab ----------
    let before = 0;
    window.loadBlogs = async (clear) => {
        if (off()) return;
        const feed = document.getElementById('feed');
        if (clear) { before = 0; hasMorePosts = true; feed.innerHTML = '<div class="text-center text-gray-400 py-10"><i class="fas fa-spinner fa-spin text-3xl"></i></div>'; }
        if (isLoadingFeed) { if (clear) setTimeout(() => feedMode === 'blogs' && loadBlogs(true), 300); return; } isLoadingFeed = true;
        const d = await post('/api/pages/blogs', { before });
        isLoadingFeed = false;
        if (feedMode !== 'blogs') return;
        if (clear) feed.innerHTML = '';
        if (!d.ok) { if (clear) feed.innerHTML = '<p class="text-center text-gray-400 py-10">Could not load blogs.</p>'; hasMorePosts = false; return; }
        if (clear && !d.items.length) feed.innerHTML = '<div class="text-center text-gray-400 py-12 px-6"><i class="fas fa-newspaper" style="font-size:42px;opacity:.6"></i><p class="font-bold mt-3">No blogs yet</p><p class="text-sm mt-1">Premium members can publish articles from Me → Create Pages.</p></div>';
        d.items.forEach(a => {
            before = a.id;
            const el = document.createElement('article'); el.className = 'pg-card';
            el.innerHTML = `<div class="pg-by" onclick="openPage(${a.page ? a.page.id : 0})"><img src="${esc(av(a.page && a.page.photo))}" alt=""><b>${esc(a.page ? a.page.name : 'Page')}</b><span>· ${ago(a.created_at)}</span></div><h3>${esc(a.title)}</h3><p>${esc(a.excerpt)}${a.excerpt.length >= 180 ? '…' : ''}</p>`;
            el.onclick = (e) => { if (!e.target.closest('.pg-by')) openPage(a.page ? a.page.id : 0, a.id); };
            feed.appendChild(el);
        });
        hasMorePosts = !!d.more;
    };

    // ---------- overlay ----------
    function overlay() {
        let o = document.getElementById('pgOv');
        if (!o) { o = document.createElement('div'); o.id = 'pgOv'; o.className = 'pg-ov'; document.body.appendChild(o); }
        o.classList.add('on'); document.body.style.overflow = 'hidden'; return o;
    }
    window.pgClose = () => { const o = document.getElementById('pgOv'); if (o) o.classList.remove('on'); document.body.style.overflow = ''; };
    const bar = (title, right) => `<div class="pg-bar"><button onclick="pgClose()" aria-label="Back"><i class="fas fa-chevron-left"></i></button><b>${esc(title)}</b><span>${right || ''}</span></div>`;

    let cur = null;
    window.openPage = async (id, articleId) => {
        if (!id || off()) return;
        const o = overlay(); o.innerHTML = bar('Page') + '<div class="pg-body"><p class="rf-empty">Loading…</p></div>';
        const d = await post('/api/pages/get', { pageId: id });
        if (!d.ok) { o.innerHTML = bar('Page') + `<div class="pg-body"><p>${esc(d.error || 'Not found')}</p></div>`; return; }
        cur = d;
        if (articleId) { const a = d.articles.find(x => x.id === articleId); if (a) return renderArticle(a); }
        renderPage();
    };
    function renderPage() {
        const { page: p, articles, mine } = cur, o = overlay();
        const links = (p.links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener nofollow" class="pg-link"><i class="fas fa-link"></i> ${esc(l.label || l.url.replace(/^https:\/\//, '').slice(0, 28))}</a>`).join('');
        o.innerHTML = bar(p.name, `<button onclick="openShare('page',${p.id})" aria-label="Share"><i class="fas fa-link"></i></button>`) + `<div class="pg-body">
            <div class="pg-hero"><img src="${esc(av(p.photo))}" alt=""><h2>${esc(p.name)} ${p.verified ? '<i class="fas fa-circle-check" style="color:#0a84ff"></i>' : ''}</h2>${p.bio ? `<p>${esc(p.bio)}</p>` : ''}<div class="pg-links">${links}</div>
            ${mine ? `<div class="pg-actions"><button class="ad-btn" onclick="pgArticleEditor()"><i class="fas fa-plus"></i> New article</button><button class="ad-btn" style="background:#6b7280" onclick="pgPageEditor()"><i class="fas fa-pen"></i> Edit page</button></div>` : ''}</div>
            ${articles.length ? articles.map(a => `<article class="pg-card" onclick="pgOpenArticle(${a.id})"><h3>${esc(a.title)}</h3><p>${esc(a.body.slice(0, 160))}${a.body.length > 160 ? '…' : ''}</p><small>${ago(a.created_at)} ago</small></article>`).join('') : '<p class="rf-empty">No articles yet.</p>'}</div>`;
    }
    window.pgOpenArticle = (id) => { const a = cur.articles.find(x => x.id === id); if (a) renderArticle(a); };
    function renderArticle(a) {
        const o = overlay(), p = cur.page;
        o.innerHTML = bar(p.name, cur.mine ? `<button onclick="pgArticleEditor(${a.id})" aria-label="Edit"><i class="fas fa-pen"></i></button>` : '') + `<div class="pg-body"><article class="pg-read"><h1>${esc(a.title)}</h1><div class="pg-by" onclick="renderPageBack()"><img src="${esc(av(p.photo))}" alt=""><b>${esc(p.name)}</b><span>· ${ago(a.created_at)} ago</span></div>${para(a.body)}</article></div>`;
        window.renderPageBack = renderPage;
    }

    // ---------- Me → Create Pages ----------
    window.openMyPage = async () => {
        if (off()) return;
        if (window.IS_GUEST) { tg.showAlert('Log in with Telegram to create a page.'); return; }
        const d = await post('/api/pages/mine', {});
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        if (!d.premium) { if (confirm('Pages are a Premium feature. See SnapPages Premium?')) openPremium(); return; }
        if (d.page) openPage(d.page.id); else pgPageEditor();
    };
    window.pgPageEditor = async () => {
        const d = await post('/api/pages/mine', {}); const p = d.page || { name: '', bio: '', photo_url: '', links: [] };
        const o = overlay(), L = p.links || [];
        const lr = [0, 1, 2].map(i => `<div class="pg-2"><input class="pm-in" id="pgL${i}" maxlength="24" placeholder="Label (e.g. Instagram)" value="${esc((L[i] || {}).label)}"><input class="pm-in" id="pgU${i}" placeholder="https://…" value="${esc((L[i] || {}).url)}"></div>`).join('');
        o.innerHTML = bar(d.page ? 'Edit page' : 'Create page') + `<div class="pg-body pg-form">
            <label>Page name<input class="pm-in" id="pgName" maxlength="60" value="${esc(p.name)}"></label>
            <label>About<textarea class="pm-in" id="pgBio" rows="3" maxlength="300">${esc(p.bio)}</textarea></label>
            <label>Profile photo URL <small>(https, optional — your Telegram photo is used if empty)</small><input class="pm-in" id="pgPhoto" placeholder="https://…" value="${esc(p.photo_url)}"></label>
            <label>Social links</label>${lr}
            <button class="ad-btn" style="width:100%" onclick="pgSavePage()">Save page</button></div>`;
    };
    window.pgSavePage = async () => {
        const links = [0, 1, 2].map(i => ({ label: document.getElementById('pgL' + i).value, url: document.getElementById('pgU' + i).value })).filter(l => l.url.trim());
        const d = await post('/api/pages/save', { name: document.getElementById('pgName').value, bio: document.getElementById('pgBio').value, photo: document.getElementById('pgPhoto').value, links });
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        try { tg.HapticFeedback.notificationOccurred('success'); } catch (e) {}
        openPage(d.id);
    };
    window.pgArticleEditor = (id) => {
        const a = id && cur ? cur.articles.find(x => x.id === id) : null, o = overlay();
        o.innerHTML = bar(a ? 'Edit article' : 'New article') + `<div class="pg-body pg-form">
            <label>Title<input class="pm-in" id="pgTitle" maxlength="120" value="${esc(a && a.title)}"></label>
            <label>Article<textarea class="pm-in" id="pgText" rows="14" maxlength="20000" placeholder="Write your article… (blank line = new paragraph)">${esc(a && a.body)}</textarea></label>
            <button class="ad-btn" style="width:100%" onclick="pgSaveArticle(${a ? a.id : 0})">${a ? 'Save changes' : 'Publish'}</button>
            ${a ? `<button class="ad-btn" style="width:100%;background:#ef4444" onclick="pgDelArticle(${a.id})">Delete</button>` : ''}</div>`;
    };
    window.pgSaveArticle = async (id) => {
        const d = await post('/api/pages/articleSave', { id: id || undefined, title: document.getElementById('pgTitle').value, body: document.getElementById('pgText').value });
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        openPage(cur.page.id);
    };
    window.pgDelArticle = async (id) => {
        if (!confirm('Delete this article?')) return;
        const d = await post('/api/pages/articleDelete', { id }); if (!d.ok) return tg.showAlert(d.error || 'Failed');
        openPage(cur.page.id);
    };
})();
