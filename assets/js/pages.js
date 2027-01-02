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
    // ---- rich text: safe mini-markup (escaped first, then converted) ----
    const inline = (s) => ceHtml(s)
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
        .replace(/\{(red|orange|green|blue|purple|pink|gray)\|([^}\n]+)\}/g, '<span class="pg-c-$1">$2</span>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
        .replace(/__([^_\n]+)__/g, '<i>$1</i>')
        .replace(/\+\+([^+\n]+)\+\+/g, '<u>$1</u>')
        .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
        .replace(/\|\|([^|\n]+)\|\|/g, '<span class="pg-sp" onclick="this.classList.toggle(\'on\')">$1</span>')
        .replace(/\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)"'<>]{3,300})\)/g, '<a href="$2" target="_blank" rel="noopener nofollow" onclick="return pgLink(this)">$1</a>');
    window.pgLink = (a) => { try { if (window.tg && tg.openLink) { tg.openLink(a.href); return false; } } catch (e) {} return true; };
    const para = (t) => {
        const blocks = esc(t).split(/\n{2,}/), out = [];
        blocks.forEach(b => {
            const lines = b.split('\n');
            if (/^-{3,}$/.test(b.trim())) return out.push('<hr>');
            { const im = /^!\[([^\]\n]{0,80})\]\((https:\/\/[^\s)"'<>]{5,400})\)$/.exec(b.trim()); if (im) return out.push(`<figure class="pg-fig"><img src="${im[2]}" alt="${im[1]}" loading="lazy" decoding="async">${im[1] ? `<figcaption>${im[1]}</figcaption>` : ''}</figure>`); }
            if (/^\^ /.test(b)) return out.push(`<p style="text-align:center">${inline(b.replace(/^\^ /, '').replace(/\n/g, '<br>'))}</p>`);
            if (lines.every(l => /^(- |• )/.test(l))) return out.push('<ul>' + lines.map(l => `<li>${inline(l.replace(/^(- |• )/, ''))}</li>`).join('') + '</ul>');
            if (lines.every(l => /^\d+\. /.test(l))) return out.push('<ol>' + lines.map(l => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('') + '</ol>');
            if (/^# /.test(b)) return out.push(`<h3 class="pg-h">${inline(b.replace(/^# /, '').replace(/\n/g, '<br>'))}</h3>`);
            if (lines.every(l => /^&gt; ?/.test(l))) return out.push(`<blockquote>${inline(lines.map(l => l.replace(/^&gt; ?/, '')).join('<br>'))}</blockquote>`);
            out.push(`<p>${inline(b.replace(/\n/g, '<br>'))}</p>`);
        });
        return out.join('');
    };
    const plain = (t) => cePlain(t).replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/^-{3,}$/gm, '').replace(/==|\{(red|orange|green|blue|purple|pink|gray)\||^\^ /gm, '').replace(/\[([^\]]*)\]\(https?:[^)]*\)/g, '$1').replace(/(\*\*|__|\+\+|~~|\|\||`)/g, '').replace(/^(# |&gt; |> |- |\d+\. )/gm, '');
    window.pgLinkOk = () => {
        const r = document.getElementById('pgLinkRow'), t = document.getElementById('pgText'), inp = document.getElementById('pgLinkUrl');
        const u = inp.value.trim(); if (!/^https?:\/\/\S{3,}$/i.test(u)) return alert('Enter a valid link starting with https://');
        const s = +r.dataset.s, e = +r.dataset.e, v = t.value, txt = v.slice(s, e) || 'link text';
        t.value = v.slice(0, s) + `[${txt}](${u})` + v.slice(e); r.style.display = 'none'; inp.value = 'https://'; t.focus();
    };
    // toolbar actions on the article textarea
    // edits go through execCommand so the browser's Undo/Redo keeps working
    const put = (t, s, e, txt, selS, selE) => {
        t.focus(); t.setSelectionRange(s, e);
        let ok = false; try { ok = document.execCommand('insertText', false, txt); } catch (x) {}
        if (!ok) { t.value = t.value.slice(0, s) + txt + t.value.slice(e); t.dispatchEvent(new Event('input', { bubbles: true })); }
        t.setSelectionRange(selS, selE);
    };
    window.pgFmt = (k) => {
        const t = document.getElementById('pgText'); if (!t) return;
        if (k === 'undo' || k === 'redo') { t.focus(); try { document.execCommand(k); } catch (x) {} return; }
        const s = t.selectionStart, e = t.selectionEnd, v = t.value, sel = v.slice(s, e);
        const wrap = (a, b, ph) => { const x = sel || ph; put(t, s, e, a + x + b, s + a.length, s + a.length + x.length); };
        const line = (pre) => { const ls = v.lastIndexOf('\n', s - 1) + 1; put(t, ls, ls, pre, s + pre.length, e + pre.length); };
        const block = (txt) => { const pre = v.slice(0, s).length && !/\n\n$/.test(v.slice(0, s)) ? '\n\n' : ''; put(t, s, e, pre + txt + '\n\n', s + pre.length + txt.length + 2, s + pre.length + txt.length + 2); };
        const M = { b: ['**', '**', 'bold'], i: ['__', '__', 'italic'], u: ['++', '++', 'underline'], s: ['~~', '~~', 'strike'], sp: ['||', '||', 'spoiler'], c: ['`', '`', 'code'], hl: ['==', '==', 'highlight'] };
        if (M[k]) wrap(...M[k]);
        else if (k === 'e') { openEmojiPicker('pgText'); return; }
        else if (k === 'h') line('# '); else if (k === 'q') line('> '); else if (k === 'ul') line('- '); else if (k === 'ol') line('1. '); else if (k === 'ct') line('^ ');
        else if (k === 'hr') block('---');
        else if (k === 'col') { const r = document.getElementById('pgColRow'); if (r) r.style.display = r.style.display === 'flex' ? 'none' : 'flex'; return; }
        else if (k === 'img') return pgPickImage();
        else if (k === 'a') { const r = document.getElementById('pgLinkRow'); if (r) { r.style.display = 'flex'; r.dataset.s = s; r.dataset.e = e; document.getElementById('pgLinkUrl').focus(); } return; }
        try { tg.HapticFeedback.selectionChanged(); } catch (x) {}
    };
    window.pgColor = (c) => {
        const t = document.getElementById('pgText'); if (!t) return; const s = t.selectionStart, e = t.selectionEnd, x = t.value.slice(s, e) || 'colored text';
        put(t, s, e, `{${c}|${x}}`, s + c.length + 2, s + c.length + 2 + x.length); document.getElementById('pgColRow').style.display = 'none';
    };
    window.pgPickImage = () => {
        let f = document.getElementById('pgImgFile');
        if (!f) { f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.id = 'pgImgFile'; f.className = 'hidden'; document.body.appendChild(f); }
        f.onchange = () => {
            const file = f.files && f.files[0]; f.value = ''; if (!file) return;
            const r = new FileReader();
            r.onload = (ev) => {
                const img = new Image();
                img.onload = async () => {
                    const k = Math.min(1, 1080 / img.width), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
                    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                    const d = await post('/api/pages/upload', { imageBase64: c.toDataURL('image/jpeg', 0.8) });
                    if (!d.ok) return tg.showAlert(d.error || 'Upload failed');
                    const t = document.getElementById('pgText'), pos = t.selectionStart, txt = `![](${d.url})`;
                    const pre = pos && !/\n\n$/.test(t.value.slice(0, pos)) ? '\n\n' : '';
                    put(t, pos, t.selectionEnd, pre + txt + '\n\n', pos + pre.length + txt.length + 2, pos + pre.length + txt.length + 2);
                };
                img.src = ev.target.result;
            };
            r.readAsDataURL(file);
        };
        f.click();
    };
    window.pgMode = (m) => {
        const t = document.getElementById('pgText'), p = document.getElementById('pgPrev'); if (!t || !p) return;
        const prev = m === 'prev'; t.style.display = prev ? 'none' : ''; p.style.display = prev ? '' : 'none';
        document.getElementById('pgTb').style.display = prev ? 'none' : ''; 
        document.querySelectorAll('.pg-seg button').forEach(b => b.classList.toggle('on', b.dataset.m === (prev ? 'prev' : 'edit')));
        if (prev) p.innerHTML = `<h2 class="pg-ph">${esc(document.getElementById('pgTitle').value)}</h2>` + para(t.value || '');
    };
    window.pgCount = () => { const t = document.getElementById('pgText'), c = document.getElementById('pgCnt'); if (!t || !c) return; const w = (t.value.trim().match(/\S+/g) || []).length; c.textContent = `${w} words · ${Math.max(1, Math.round(w / 200))} min read`; try { localStorage.setItem('pg_draft_' + (window.__pgDraftKey || 'new'), JSON.stringify({ t: document.getElementById('pgTitle').value, b: t.value })); } catch (x) {} };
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
        const d = await post('/api/pages/get', { pageId: id, articleId: articleId || undefined });
        if (!d.ok) { o.innerHTML = bar('Page') + `<div class="pg-body"><p>${esc(d.error || 'Not found')}</p></div>`; return; }
        cur = d;
        if (articleId) { const a = d.articles.find(x => x.id === articleId); if (a) return renderArticle(a); }
        renderPage();
    };
    function renderPage() {
        const { page: p, articles, mine } = cur, o = overlay();
        const links = (p.links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener nofollow" class="pg-link"><i class="fas fa-link"></i> ${esc(l.label || l.url.replace(/^https:\/\//, '').slice(0, 28))}</a>`).join('');
        o.innerHTML = bar(p.name, `<button onclick="openShare('page',${p.id})" aria-label="Copy link"><i class="fas fa-link"></i></button>`) + `<div class="pg-body">
            <div class="pg-hero"><img src="${esc(av(p.photo))}" alt=""><h2>${premStar(p.verified)}${esc(p.name)} ${premBadge(p.verified)}</h2>${p.bio ? `<p>${esc(p.bio)}</p>` : ''}<div class="pg-links">${links}</div>
            ${mine ? `<div class="pg-actions"><button class="pg-btn" onclick="pgArticleEditor()"><i class="fas fa-plus"></i> New article</button><button class="pg-btn gray" onclick="pgPageEditor()"><i class="fas fa-pen"></i> Edit</button></div>` : ''}</div>
            ${articles.length ? articles.map(a => `<article class="pg-card" onclick="pgOpenArticle(${a.id})"><h3>${esc(a.title)}</h3><p>${esc(plain(a.body).slice(0, 160))}${a.body.length > 160 ? '…' : ''}</p><small>${ago(a.created_at)} ago</small></article>`).join('') : '<p class="rf-empty">No articles yet.</p>'}</div>`;
    }
    window.pgOpenArticle = (id) => { const a = cur.articles.find(x => x.id === id); if (a) renderArticle(a); };
    function renderArticle(a) {
        const o = overlay(), p = cur.page;
        o.innerHTML = bar(p.name, `<button onclick="openShare('article','${p.id}_${a.id}')" aria-label="Copy link"><i class="fas fa-link"></i></button>` + (cur.mine ? `<button onclick="pgArticleEditor(${a.id})" aria-label="Edit"><i class="fas fa-pen"></i></button>` : ''), '<button onclick="renderPageBack()" aria-label="Back"><i class="fas fa-chevron-left"></i></button>') + `<div class="pg-body"><article class="pg-read"><h1>${esc(a.title)}</h1><div class="pg-by" onclick="renderPageBack()"><img src="${esc(av(p.photo))}" alt=""><b>${esc(p.name)}</b><span>· ${ago(a.created_at)} ago</span></div>${para(a.body)}</article></div>`;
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
        const a = id && cur ? cur.articles.find(x => x.id === id) : null, o = overlay(); window.__pgDraftKey = a ? 'a' + a.id : 'new';
        o.innerHTML = bar(a ? 'Edit Article' : 'New Article', `<button class="txt" onclick="pgSaveArticle(${a ? a.id : 0})">${a ? 'Save' : 'Publish'}</button>`) + `<div class="pg-body">
            <div class="ios-group"><div class="ios-field"><label>Title</label><input id="pgTitle" maxlength="120" placeholder="Article title" value="${esc(a && a.title)}"></div></div>
            <div class="ios-head">Article</div>
            <div class="pg-seg"><button type="button" class="on" data-m="edit" onclick="pgMode('edit')">Write</button><button type="button" data-m="prev" onclick="pgMode('prev')">Preview</button></div>
            <div class="pg-tb" id="pgTb">${[['undo','<i class="fas fa-rotate-left"></i>'],['redo','<i class="fas fa-rotate-right"></i>'],['b','<b>B</b>'],['i','<i>I</i>'],['u','<u>U</u>'],['s','<s>S</s>'],['hl','<mark>A</mark>'],['col','<i class="fas fa-palette"></i>'],['sp','<i class="fas fa-eye-slash"></i>'],['c','<i class="fas fa-code"></i>'],['a','<i class="fas fa-link"></i>'],['h','H'],['q','<i class="fas fa-quote-left"></i>'],['ul','<i class="fas fa-list-ul"></i>'],['ol','<i class="fas fa-list-ol"></i>'],['ct','<i class="fas fa-align-center"></i>'],['hr','<i class="fas fa-minus"></i>'],['img','<i class="fas fa-image"></i>'],['e','🙂']].map(x => `<button type="button" onmousedown="event.preventDefault()" onclick="pgFmt('${x[0]}')">${x[1]}</button>`).join('')}</div>
            <div id="pgColRow" class="pg-colrow" style="display:none">${['red','orange','green','blue','purple','pink','gray'].map(c => `<button type="button" class="pg-c-${c}" onmousedown="event.preventDefault()" onclick="pgColor('${c}')">●</button>`).join('')}</div>
            <div id="pgLinkRow" class="pg-linkrow" style="display:none"><input id="pgLinkUrl" value="https://" inputmode="url" autocapitalize="off"><button type="button" onclick="pgLinkOk()">Add link</button></div>
            <textarea class="ios-area" id="pgText" rows="14" maxlength="20000" oninput="pgCount()" placeholder="Write your article… Use the toolbar above for bold, italic, links, lists and more. (blank line = new paragraph)">${esc(a && a.body)}</textarea>
            <div id="pgPrev" class="pg-prev" style="display:none"></div><p id="pgCnt" class="pg-cnt"></p>
            ${a ? `<div class="pg-actions"><button class="pg-btn red" onclick="pgDelArticle(${a.id})"><i class="fas fa-trash-alt"></i> Delete article</button></div>` : ''}</div>`;
        try { if (!a) { const dr = JSON.parse(localStorage.getItem('pg_draft_new') || 'null'); if (dr && (dr.t || dr.b)) { document.getElementById('pgTitle').value = dr.t || ''; document.getElementById('pgText').value = dr.b || ''; } } } catch (x) {}
        pgCount();
    };
    window.pgSaveArticle = async (id) => {
        const d = await post('/api/pages/articleSave', { id: id || undefined, title: document.getElementById('pgTitle').value, body: document.getElementById('pgText').value });
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        try { localStorage.removeItem('pg_draft_new'); } catch (x) {}
        openPage(cur.page.id);
    };
    window.pgDelArticle = async (id) => {
        if (!confirm('Delete this article?')) return;
        const d = await post('/api/pages/articleDelete', { id }); if (!d.ok) return tg.showAlert(d.error || 'Failed');
        openPage(cur.page.id);
    };
})();
