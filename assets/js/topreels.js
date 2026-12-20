// ================= Top Reels strip (home feed) =================
const TR = { at: 0, busy: false, io: null };
const trCompact = (n) => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : String(n || 0);
const trEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

window.loadTopReels = async (force) => {
    const wrap = document.getElementById('topReels'), rail = document.getElementById('trRail');
    if (!wrap || TR.busy || (!force && Date.now() - TR.at < 60000)) return;
    TR.busy = true;
    try {
        const res = await fetch('/api/topReels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const list = await res.json();
        TR.at = Date.now();
        if (!Array.isArray(list) || !list.length) { wrap.classList.add('hidden'); return; }
        rail.innerHTML = list.map((v, i) => trCardHtml(v, i, i < 3 ? i + 1 : 0)).join('');
        wrap.classList.remove('hidden');
        if (TR.io) TR.io.disconnect();
        TR.io = trObserve(rail);
    } catch (e) { /* keep the previous strip */ } finally { TR.busy = false; }
};


// One reel card. Poster image when we have one (tiny), otherwise a single paused frame loaded lazily.
function trCardHtml(v, i, rank) {
    if (v.paid) return `<button class="tr-card" style="animation-delay:${i * 45}ms" onclick="trOpen('${trEsc(v.id)}')" aria-label="Paid reel"><div class="tr-lock"><svg class="sx-star"><use href="#sxStar"/></svg></div></button>`;
    const media = v.thumb ? `<img class="tr-vid on" loading="lazy" decoding="async" src="${trEsc(v.thumb)}" alt="">` : `<video class="tr-vid" data-src="${trEsc(v.src || '/api/videoStream/' + v.id)}#t=0.1" muted playsinline preload="none"></video>`;
    return `<button class="tr-card" style="animation-delay:${i * 45}ms" onclick="trOpen('${trEsc(v.id)}')" aria-label="Reel by ${trEsc(v.author_name)}">${media}
        <span class="tr-shade"></span>${rank ? `<span class="tr-rank">${rank}</span>` : ''}
        ${v.author_photo ? `<img class="tr-ava" loading="lazy" src="${trEsc(v.author_photo)}" onerror="this.style.display='none'">` : ''}
        <span class="tr-meta"><span class="tr-views"><i class="fas fa-play"></i> ${trCompact(v.views || v.likes)}</span><span class="tr-name">${trEsc(v.author_name)}</span></span>
    </button>`;
}
// Cards without a poster fetch one frame only when scrolled into view (keeps data and RAM low)
function trObserve(rail) {
    const vids = rail.querySelectorAll('video[data-src]');
    if (!vids.length) return null;
    const io = new IntersectionObserver((es) => es.forEach(e => {
        if (!e.isIntersecting) return;
        const v = e.target; io.unobserve(v);
        v.preload = 'metadata'; v.src = v.dataset.src;
        v.addEventListener('loadeddata', () => v.classList.add('on'), { once: true });
    }), { root: rail, rootMargin: '0px 160px 0px 0px' });
    vids.forEach(v => io.observe(v));
    return io;
}

// Reel rows inserted between feed posts (poster only, never autoplays)
const FR = { pool: null, at: 0, used: 0 };
window.feedReelsRow = async (slot) => {
    try {
        if (!FR.pool || Date.now() - FR.at > 120000) {
            const r = await fetch('/api/feedReels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const l = await r.json(); FR.pool = Array.isArray(l) ? l : []; FR.at = Date.now();
        }
        if (FR.pool.length < 3) return '';
        const n = Math.min(6, FR.pool.length), start = (slot * 4) % FR.pool.length;
        const list = Array.from({ length: n }, (_, k) => FR.pool[(start + k) % FR.pool.length]);
        return `<section class="fr-row"><div class="fr-head"><span><i class="fas fa-play-circle"></i> Reels</span><button onclick="enterShorts()">See all</button></div><div class="tr-rail no-scrollbar fr-rail">${list.map((v, i) => trCardHtml(v, i, 0)).join('')}</div></section>`;
    } catch (e) { return ''; }
};
window.feedReelsObserve = (root) => (root || document).querySelectorAll('.fr-rail').forEach(r => { if (!r.dataset.o) { r.dataset.o = 1; trObserve(r); } });

window.trOpen = (id) => { try { tg.HapticFeedback.impactOccurred('light'); } catch (e) {} openShortById(id); };
