// Shared emoji picker (Admin emoji packs) + renderer for comments and articles
(function () {
    const STD = '😀 😂 🥹 😍 🥰 😎 🤩 😭 😡 👍 👎 👏 🙏 🔥 ❤️ 💔 🎉 ✨ 💯 🤝 👀 😴 🤔 😅'.split(' ');
    let packs = null, prem = false, tab = 'std', target = null;
    const E = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // turn [[ce:ID]] tokens (already HTML-escaped text) into emoji images
    window.ceHtml = (h) => String(h || '').replace(/\[\[ce:(\d{5,30})\]\]/g, (m, id) => `<img class="ce ce-inl" src="/api/customEmoji/${id}" alt="⭐" loading="lazy" decoding="async">`);
    window.cePlain = (t) => String(t || '').replace(/\[\[ce:\d{5,30}\]\]/g, '⭐');
    const insert = (txt) => {
        const i = document.getElementById(target); if (!i) return;
        const a = i.selectionStart == null ? i.value.length : i.selectionStart, b = i.selectionEnd == null ? a : i.selectionEnd;
        i.value = i.value.slice(0, a) + txt + i.value.slice(b); const p = a + txt.length;
        try { i.setSelectionRange(p, p); } catch (e) {}
        i.dispatchEvent(new Event('input', { bubbles: true }));
    };
    window.ceInsert = (t) => { insert(t); try { tg.HapticFeedback.selectionChanged(); } catch (e) {} };
    const draw = () => {
        const o = document.getElementById('ceSheet'); if (!o) return;
        let body = '';
        if (tab === 'std') body = `<div class="ce-g">${STD.map(e => `<button onclick="ceInsert('${e}')">${e}</button>`).join('')}</div>`;
        else if (!packs) body = '<p class="ce-m">Loading…</p>';
        else if (!prem) body = '<div class="ce-m"><b>👑 Premium emoji</b><br>Animated emoji are for Premium members.<br><button onclick="ceClose();openPremium()">Get Premium</button></div>';
        else {
            const p = packs[+tab]; body = p ? `<div class="ce-g">${p.items.map(x => `<button onclick="ceInsert('[[ce:${x.id}]]')"><img class="ce" src="/api/customEmoji/${x.id}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : '';
        }
        o.querySelector('.ce-tabs').innerHTML = `<button class="${tab === 'std' ? 'on' : ''}" onclick="ceTab('std')">😀</button>` + (packs || []).map((p, i) => `<button class="${tab == i ? 'on' : ''}" onclick="ceTab(${i})">${E(p.title).slice(0, 14)}</button>`).join('') + (packs && !packs.length ? '' : '');
        o.querySelector('.ce-body').innerHTML = body;
    };
    window.ceTab = (t) => { tab = t; draw(); };
    window.ceClose = () => { const o = document.getElementById('ceSheet'); if (o) o.classList.remove('on'); };
    window.openEmojiPicker = async (inputId) => {
        target = inputId; tab = 'std';
        let o = document.getElementById('ceSheet');
        if (!o) { o = document.createElement('div'); o.id = 'ceSheet'; o.className = 'ce-bg'; o.onclick = (e) => { if (e.target === o) ceClose(); }; o.innerHTML = '<div class="ce-box"><div class="ce-tabs"></div><div class="ce-body"></div></div>'; document.body.appendChild(o); }
        draw(); requestAnimationFrame(() => o.classList.add('on'));
        if (!packs) {
            try {
                const r = await fetch('/api/emojiPacks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: (window.tgAuth ? tgAuth() : '') }) });
                const j = await r.json(); packs = j.packs || []; prem = !!j.premium; if (packs.length && prem) tab = 0;
            } catch (e) { packs = []; }
            draw();
        }
    };
})();
