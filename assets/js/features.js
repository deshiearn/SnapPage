'use strict';
// ================= Feature switches: a switched-off part shows a maintenance card in its place =================
(function () {
    const OFF = new Set(); let MSG = '';
    const LABEL = { posts: 'Posts & Feed', reels: 'Reels', stories: 'Stories', comments: 'Comments', search: 'Search', wallet: 'Wallet', earn: 'Monetization', ads: 'Ads', pages: 'Pages & Blogs', chat: 'Chats', random: 'Random Chat' };
    const card = (k, msg) => `<div class="fo-card"><div class="fo-ic"><i class="fas fa-screwdriver-wrench"></i></div><h3>${LABEL[k] || 'This part'} is under maintenance</h3><p>${(msg || MSG || 'We are improving this part of SnapPages. Please come back in a little while.').replace(/[<>&]/g, '')}</p></div>`;
    const sheet = (k, msg) => {
        let o = document.getElementById('foSheet');
        if (!o) { o = document.createElement('div'); o.id = 'foSheet'; o.className = 'fo-sheet'; o.onclick = (e) => { if (e.target === o) o.classList.remove('on'); }; document.body.appendChild(o); }
        o.innerHTML = `<div class="fo-box">${card(k, msg)}<button class="fo-btn" onclick="document.getElementById('foSheet').classList.remove('on')">OK</button></div>`;
        requestAnimationFrame(() => o.classList.add('on'));
        try { Telegram.WebApp.HapticFeedback.notificationOccurred('warning'); } catch (e) {}
    };
    // fill the feature's own place on the page when it has one, otherwise show a small sheet
    function show(k, msg) {
        if (k === 'posts') { const f = document.getElementById('feed'); if (f) { f.innerHTML = card(k, msg); const fab = document.querySelector('.fab-pulse'); if (fab) fab.classList.add('hidden'); return; } }
        if (k === 'stories') { const s = document.getElementById('storiesBar'); if (s) { s.classList.add('hidden'); return; } }
        if (k === 'reels') { const t = document.getElementById('topReels'); if (t) t.classList.add('hidden'); if (!(typeof shortsActive !== 'undefined' && shortsActive)) { document.querySelectorAll('.fr-row').forEach(e => e.remove()); return; } }
        if (k === 'ads') { document.querySelectorAll('.ad-card, [data-ad]').forEach(e => e.remove()); return; }
        sheet(k, msg);
    }
    window.featureOff = (k) => OFF.has(k);
    window.showFeatureOff = show;
    window.applyFeatures = (f) => {
        OFF.clear(); MSG = (f && f.msg) || ''; ((f && f.off) || []).forEach(k => OFF.add(k));
        ['posts', 'stories', 'reels', 'ads'].forEach(k => { if (OFF.has(k)) show(k); });
    };
    // guard the entry points so the card appears at once, without a failed request first
    const guards = { enterShorts: 'reels', openChat: 'chat', chOpenRandom: 'random', openWallet: 'wallet', openMonet: 'earn', openNewPostModal: 'posts' };
    function wrap() {
        Object.keys(guards).forEach(fn => {
            const orig = window[fn]; if (typeof orig !== 'function' || orig.__fo) return;
            const w = function () { if (OFF.has(guards[fn])) { show(guards[fn]); return; } return orig.apply(this, arguments); }; w.__fo = true; window[fn] = w;
        });
    }
    window.addEventListener('load', () => { wrap(); setTimeout(wrap, 1500); });
    // reels tab goes through switchTab('shorts')
    const st = () => { if (typeof window.switchTab === 'function' && !window.switchTab.__fo) { const o = window.switchTab; const w = function (t) { if (t === 'shorts' && OFF.has('reels')) { show('reels'); return; } return o.apply(this, arguments); }; w.__fo = true; window.switchTab = w; } };
    window.addEventListener('load', () => { st(); setTimeout(st, 1500); });
})();
