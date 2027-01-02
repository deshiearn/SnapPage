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
        o.classList.add('on'); document.body.style.overflow = 'hidden';
        if (!openModalsStack.includes('__pages__')) { openModalsStack.push('__pages__'); syncBackButton(); }
        return o;
    }
    window.pgClose = () => { const o = document.getElementById('pgOv'); if (o) o.classList.remove('on'); document.body.style.overflow = ''; openModalsStack = openModalsStack.filter(m => m !== '__pages__'); syncBackButton(); };
    // iOS navigation bar: back · title · actions
    const bar = (title, right, left) => `<div class="pg-bar"><span class="pg-l">${left || '<button onclick="pgClose()" aria-label="Back"><i class="fas fa-chevron-left"></i></button>'}</span><b>${esc(title)}</b><span class="pg-r">${right || ''}</span></div>`;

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
        o.innerHTML = bar(p.name, `<button onclick="openShare('page',${p.id})" aria-label="Copy link"><i class="fas fa-link"></i></button>`) + `<div class="pg-body">
            <div class="pg-hero"><img src="${esc(av(p.photo))}" alt=""><h2>${esc(p.name)} ${p.verified ? '<i class="fas fa-circle-check" style="color:#0a84ff"></i>' : ''}</h2>${p.bio ? `<p>${esc(p.bio)}</p>` : ''}<div class="pg-links">${links}</div>
            ${mine ? `<div class="pg-actions"><button class="pg-btn" onclick="pgArticleEditor()"><i class="fas fa-plus"></i> New article</button><button class="pg-btn gray" onclick="pgPageEditor()"><i class="fas fa-pen"></i> Edit</button></div>` : ''}</div>
            ${articles.length ? articles.map(a => `<article class="pg-card" onclick="pgOpenArticle(${a.id})"><h3>${esc(a.title)}</h3><p>${esc(a.body.slice(0, 160))}${a.body.length > 160 ? '…' : ''}</p><small>${ago(a.created_at)} ago</small></article>`).join('') : '<p class="rf-empty">No articles yet.</p>'}</div>`;
    }
    window.pgOpenArticle = (id) => { const a = cur.articles.find(x => x.id === id); if (a) renderArticle(a); };
    function renderArticle(a) {
        const o = overlay(), p = cur.page;
        o.innerHTML = bar(p.name, `<button onclick="openShare('page',${p.id})" aria-label="Copy link"><i class="fas fa-link"></i></button>` + (cur.mine ? `<button onclick="pgArticleEditor(${a.id})" aria-label="Edit"><i class="fas fa-pen"></i></button>` : ''), '<button onclick="renderPageBack()" aria-label="Back"><i class="fas fa-chevron-left"></i></button>') + `<div class="pg-body"><article class="pg-read"><h1>${esc(a.title)}</h1><div class="pg-by" onclick="renderPageBack()"><img src="${esc(av(p.photo))}" alt=""><b>${esc(p.name)}</b><span>· ${ago(a.created_at)} ago</span></div>${para(a.body)}</article></div>`;
        window.renderPageBack = renderPage;
    }

    // ---------- Me → Create Pages ----------
    const setPageLabel = (has) => { const l = document.getElementById('myPageLabel'); if (l) l.textContent = has ? 'My Pages' : 'Create Pages'; try { localStorage.setItem('snap_has_page', has ? '1' : '0'); } catch (e) {} };
    try { setPageLabel(localStorage.getItem('snap_has_page') === '1'); } catch (e) {}
    window.pgRefreshLabel = async () => { if (window.IS_GUEST || !window.currentUser) return; const d = await post('/api/pages/mine', {}); if (d.ok) setPageLabel(!!d.page); };
    setTimeout(() => window.pgRefreshLabel && pgRefreshLabel(), 3500);
    window.openMyPage = async () => {
        if (off()) return;
        if (window.IS_GUEST) { tg.showAlert('Log in with Telegram to create a page.'); return; }
        const d = await post('/api/pages/mine', {});
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        if (!d.premium) { if (confirm('Pages are a Premium feature. See SnapPages Premium?')) openPremium(); return; }
        setPageLabel(!!d.page);
        if (d.page) openPage(d.page.id); else pgPageEditor();
    };
    let pendingPhoto = null;
    window.pgPickPhoto = () => {
        let f = document.getElementById('pgFile');
        if (!f) { f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.id = 'pgFile'; f.className = 'hidden'; document.body.appendChild(f); }
        f.onchange = () => {
            const file = f.files && f.files[0]; f.value = ''; if (!file) return;
            const r = new FileReader();
            r.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const side = Math.min(img.width, img.height), k = Math.min(1, 512 / side), c = document.createElement('canvas');
                    c.width = c.height = Math.round(side * k);
                    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
                    pendingPhoto = c.toDataURL('image/jpeg', 0.86);
                    document.getElementById('pgPhotoPrev').src = pendingPhoto;
                };
                img.src = e.target.result;
            };
            r.readAsDataURL(file);
        };
        f.click();
    };
    window.pgPageEditor = async () => {
        const d = await post('/api/pages/mine', {}); const p = d.page || { name: '', bio: '', photo_url: '', links: [] };
        pendingPhoto = null;
        const o = overlay(), L = p.links || [];
        const lr = [0, 1, 2].map(i => `<div class="ios-field"><input id="pgL${i}" maxlength="24" placeholder="Label" style="flex:0 0 34%" value="${esc((L[i] || {}).label)}"><input id="pgU${i}" placeholder="https://…" autocapitalize="off" value="${esc((L[i] || {}).url)}"></div>`).join('');
        o.innerHTML = bar(d.page ? 'Edit Page' : 'New Page', '<button class="txt" onclick="pgSavePage()">Save</button>') + `<div class="pg-body">
            <div class="pg-photo"><img id="pgPhotoPrev" src="${esc(av(p.photo_url || (window.currentUser && currentUser.photo_url)))}" alt=""><button onclick="pgPickPhoto()">Choose photo</button></div>
            <div class="ios-group"><div class="ios-field"><label>Name</label><input id="pgName" maxlength="60" placeholder="Page name" value="${esc(p.name)}"></div>
            <div class="ios-field"><label>About</label><textarea id="pgBio" rows="3" maxlength="300" placeholder="Tell people what this page is about">${esc(p.bio)}</textarea></div></div>
            <div class="ios-head">Social links</div><div class="ios-group">${lr}</div>
            <p class="ios-note">Links must start with https://</p></div>`;
    };
    window.pgSavePage = async () => {
        const links = [0, 1, 2].map(i => ({ label: document.getElementById('pgL' + i).value, url: document.getElementById('pgU' + i).value })).filter(l => l.url.trim());
        const d = await post('/api/pages/save', { name: document.getElementById('pgName').value, bio: document.getElementById('pgBio').value, photoBase64: pendingPhoto || undefined, links });
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        try { tg.HapticFeedback.notificationOccurred('success'); } catch (e) {}
        setPageLabel(true); openPage(d.id);
    };
    window.pgArticleEditor = (id) => {
        const a = id && cur ? cur.articles.find(x => x.id === id) : null, o = overlay();
        o.innerHTML = bar(a ? 'Edit Article' : 'New Article', `<button class="txt" onclick="pgSaveArticle(${a ? a.id : 0})">${a ? 'Save' : 'Publish'}</button>`) + `<div class="pg-body">
            <div class="ios-group"><div class="ios-field"><label>Title</label><input id="pgTitle" maxlength="120" placeholder="Article title" value="${esc(a && a.title)}"></div></div>
            <div class="ios-head">Article</div>
            <textarea class="ios-area" id="pgText" rows="14" maxlength="20000" placeholder="Write your article… (blank line = new paragraph)">${esc(a && a.body)}</textarea>
            ${a ? `<div class="pg-actions"><button class="pg-btn red" onclick="pgDelArticle(${a.id})"><i class="fas fa-trash-alt"></i> Delete article</button></div>` : ''}</div>`;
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
