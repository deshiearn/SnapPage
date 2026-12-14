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
        rail.innerHTML = list.map((v, i) => `
            <button class="tr-card" style="animation-delay:${i * 45}ms" onclick="trOpen('${trEsc(v.id)}')" aria-label="Reel by ${trEsc(v.author_name)}">
                ${v.paid ? '<div class="tr-lock"><svg class="sx-star"><use href="#sxStar"/></svg></div>' : `<video class="tr-vid" data-src="/api/videoStream/${trEsc(v.id)}#t=0.1" muted playsinline preload="none"></video>`}
                <span class="tr-shade"></span>
                ${i < 3 ? `<span class="tr-rank">${i + 1}</span>` : ''}
                <img class="tr-ava" loading="lazy" src="${trEsc(v.author_photo)}" onerror="this.style.display='none'">
                <span class="tr-meta"><span class="tr-views"><i class="fas fa-play"></i> ${trCompact(v.views || v.likes)}</span><span class="tr-name">${trEsc(v.author_name)}</span></span>
            </button>`).join('');
        wrap.classList.remove('hidden');
        // Only fetch a frame for cards that scroll into view (keeps data and RAM low)
        if (TR.io) TR.io.disconnect();
        TR.io = new IntersectionObserver((es) => es.forEach(e => {
            if (!e.isIntersecting) return;
            const v = e.target; TR.io.unobserve(v);
            v.preload = 'metadata'; v.src = v.dataset.src;
            v.addEventListener('loadeddata', () => v.classList.add('on'), { once: true });
        }), { root: rail, rootMargin: '0px 160px 0px 0px' });
        rail.querySelectorAll('video[data-src]').forEach(v => TR.io.observe(v));
    } catch (e) { /* keep the previous strip */ } finally { TR.busy = false; }
};

window.trOpen = (id) => { try { tg.HapticFeedback.impactOccurred('light'); } catch (e) {} openShortById(id); };
