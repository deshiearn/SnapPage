'use strict';
// Load Posts Feed with Pagination and Infinite Scroll (10 posts at a time)
let feedLoaded = [], feedCursor = null;   // ranked-feed pagination state (see /api/getPosts)
const FEED_ROUND = 25;
// Ids the server must skip: what is already on screen + posts this user has already seen (they age out of the
// 400-item memory on their own, so posts seen long ago can come back). window.__feedAllowSeen turns the seen-skip off.
const feedExclude = () => {
    const onScreen = feedLoaded.slice(-150);
    if (window.__feedAllowSeen) return onScreen;
    return [...new Set([...getSeenIds('p').slice(-250), ...onScreen])];
};
window.refreshFeedRound = () => {
    window.__feedAllowSeen = false;
    const fe = document.getElementById('feedEnd'); if (fe) fe.remove();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => loadPosts(1, true), 250);
};
async function loadPosts(page = 1, clearFeed = true) {
    if (feedMode === 'blogs') return window.loadBlogs && window.loadBlogs(clearFeed);
    if (isLoadingFeed) return;
    isLoadingFeed = true;

    const feed = document.getElementById('feed');
    if (clearFeed) {
        feed.innerHTML = '<div class="sk-card"><div class="sk-row"><div class="sk-c"></div><div style="flex:1"><div class="sk-l" style="width:40%"></div><div class="sk-l" style="width:25%"></div></div></div><div class="sk-l" style="width:90%"></div><div class="sk-l" style="width:65%"></div><div class="sk-img"></div></div>'.repeat(3);
        currentPage = 1;
        hasMorePosts = true;
        feedLoaded = []; feedCursor = null;
    } else {
        const scrollLoading = document.createElement('div');
        scrollLoading.id = 'feed-scroll-loading';
        scrollLoading.className = 'text-center text-gray-400 py-4';
        scrollLoading.innerHTML = '<i class="fas fa-spinner fa-spin text-xl"></i>';
        feed.appendChild(scrollLoading);
    }
    
    try {
        const res = await fetch('/api/getPosts', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(feedMode === 'premium' ? { initData: tgAuth(), page, limit: 10, premium: true } : { initData: tgAuth(), page, limit: 10, feed: feedMode, ranked: true, exclude: feedExclude(), cursor: feedCursor || undefined, seen: getSeenIds('p').slice(-300) })
        });
        let posts = await res.json();
        // nothing unseen left (small community / everything already read): allow older-seen posts again
        if (clearFeed && Array.isArray(posts) && posts.length === 0 && !window.__feedAllowSeen && feedMode !== 'premium') {
            window.__feedAllowSeen = true;
            const r2 = await fetch('/api/getPosts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tgAuth(), page, limit: 10, feed: feedMode, ranked: true, exclude: feedExclude(), seen: getSeenIds('p').slice(-300) }) });
            posts = await r2.json();
        }
        if (Array.isArray(posts)) posts.forEach(p => { feedLoaded.push(String(p.id)); if (p._older) feedCursor = p.created_at; });

        const indicator = document.getElementById('feed-scroll-loading');
        if (indicator) indicator.remove();

        if (!posts || posts.length === 0) {
            hasMorePosts = false;
            if (clearFeed) {
                feed.innerHTML = feedMode === 'premium'
                    ? '<div class="text-center text-gray-400 py-12 px-6"><svg class="sx-star" style="width:46px;height:46px;opacity:.7"><use href="#sxStar"/></svg><p class="font-bold mt-2">No Premium posts yet</p><p class="text-xs mt-1">Paid posts and videos from creators show up here. Create one with the Paid post switch.</p></div>'
                    : feedMode === 'following'
                    ? '<div class="text-center text-gray-400 py-12 px-6"><i class="fas fa-user-plus text-4xl mb-3 opacity-60"></i><p class="font-bold">Your Following feed is empty</p><p class="text-xs mt-1">Tap a name or photo on any post and press Follow to see their posts here.</p></div>'
                    : '<div class="text-center text-gray-400 py-10">No posts on feed.</div>';
            }
            isLoadingFeed = false;
            return;
        }

        if (posts.length < 10) {
            hasMorePosts = false;
        }

        await ensureAds();
        if (clearFeed) adCursor = 0;
        const showReels = feedMode !== 'premium' && feedMode !== 'following' && window.feedReelsRow;
        const reelSlots = showReels ? [await feedReelsRow(page * 2), await feedReelsRow(page * 2 + 1)] : [];
        const resolvedHtml = posts.map((post, i) => buildPostCardHtml(post) + (feedAds.length && (i === Math.min(2, posts.length - 1) || i === 7) ? buildAdHtml() : '') + (reelSlots[0] && i === 4 ? reelSlots[0] : '') + (reelSlots[1] && i === 9 ? reelSlots[1] : '')).join('');

        const firstNew = clearFeed ? 0 : feed.children.length;
        if (clearFeed) {
            feed.innerHTML = resolvedHtml;
        } else {
            feed.insertAdjacentHTML('beforeend', resolvedHtml);
        }
        // new cards glide in one after another (no sudden pop-in)
        for (let i = firstNew, k = 0; i < feed.children.length; i++, k++) { const el = feed.children[i]; el.classList.add('feed-in'); el.style.animationDelay = Math.min(k, 6) * 70 + 'ms'; }
        // after ~25 posts the round ends: offer a fresh batch of posts the user has not seen yet
        if (feedLoaded.length >= FEED_ROUND && feedMode !== 'premium') {
            hasMorePosts = false;
            feed.insertAdjacentHTML('beforeend', '<div id="feedEnd" class="feed-end feed-in"><i class="fas fa-circle-check"></i><b>You\'re all caught up</b><span>Load fresh posts you haven\'t seen yet</span><button onclick="refreshFeedRound()"><i class="fas fa-arrows-rotate"></i> Show new posts</button></div>');
        }
        if (window.feedReelsObserve) feedReelsObserve(feed);
    } catch(e) {
        console.error(e);
        if (clearFeed) {
            feed.innerHTML = `<div class="text-center text-red-500 py-10">Failed to load posts from Database. Check your connection.</div>`;
        }
    } finally {
        isLoadingFeed = false;
    }
}

// Image slider markup (also used when a paid post gets unlocked in place)
function postImagesHtml(imageUrls) {
    if (!(imageUrls && Array.isArray(imageUrls) && imageUrls.length > 0 && imageUrls[0] !== "")) return '';
    const valid = imageUrls.filter(Boolean);
    let imgHtml = `<div class="mb-3"><div class="flex img-slider gap-1 rounded-lg overflow-x-auto" onscroll="handleImgSliderScroll(this)">`;
    valid.forEach(url => {
        imgHtml += `<div class="img-snap w-full flex-shrink-0 img-skeleton rounded-lg overflow-hidden" style="min-height:180px"><img src="${url}" loading="lazy" onload="this.classList.add('loaded');this.parentElement.classList.remove('img-skeleton');this.parentElement.style.minHeight=0" onclick="openLightbox('${url}')" class="post-img w-full h-auto cursor-pointer" style="max-height:75vh;object-fit:contain"></div>`;
    });
    imgHtml += `</div>`;
    if (valid.length > 1) imgHtml += `<div class="flex justify-center gap-1.5 mt-2">${valid.map((_, i) => `<span class="img-dot ${i === 0 ? 'active' : ''}"></span>`).join('')}</div>`;
    return imgHtml + `</div>`;
}

// Builds one post card's HTML — used by the main feed and by shared deep links
function buildPostCardHtml(post) {
    // FIXED: Fallback parser to cleanly convert raw PostgreSQL string arrays into JavaScript arrays
    let imageUrls = post.image_urls;
    if (typeof imageUrls === 'string') {
        if (imageUrls.startsWith('{') && imageUrls.endsWith('}')) {
            imageUrls = imageUrls.slice(1, -1).split(',').map(u => u.trim().replace(/^"|"$/g, ''));
        } else {
            try {
                imageUrls = JSON.parse(imageUrls);
            } catch(e) {
                imageUrls = [imageUrls];
            }
        }
    }

    const price = post.price || 0;
    let imgHtml = price > 0 && post.locked ? sxLockedPostHtml(post) : postImagesHtml(imageUrls);
    // The creator always sees their own paid media; make clear that everyone else has to pay
    if (price > 0 && !post.locked && currentUser && String(post.author_id) === String(currentUser.tg_id)) imgHtml = sxOwnerStrip(post) + imgHtml;

    const isRich = post.rich && post.rich.blocks && post.rich.blocks.length;
    const captionHtml = animateEmojis(formatCaption(post.text, post.type === 'channel' ? 3 : (post.author_level || 1), post.entities));
    const pollHtml = post.poll && post.poll.o ? `<div class="pl-box" data-poll="${post.id}"><b class="pl-q">${escapeHtml(post.poll.q || '')}</b>${post.poll.o.map((o, i) => `<button class="pl-o" data-i="${i}" onclick="pollVote(${post.id},${i},this)"><i class="pl-bar"></i><span class="pl-t">${escapeHtml(o)}</span><span class="pl-p"></span></button>`).join('')}<small class="pl-n">Tap to vote</small></div>` : '';
    const btnHtml = Array.isArray(post.buttons) && post.buttons.length ? `<div class="pb-rows">${post.buttons.map(r => `<div class="pb-row">${r.map(b => `<a class="pb-btn" href="${escapeHtml(b.u)}" target="_blank" rel="noopener nofollow" onclick="return window.pgLink ? pgLink(this) : true">${escapeHtml(b.t)}</a>`).join('')}</div>`).join('')}</div>` : '';
    const hasLiked = post.likes_users && currentUser && post.likes_users.includes(currentUser.tg_id);
    const myReaction = currentUser && post.reactions ? (post.reactions[currentUser.tg_id] || '') : '';
    const likeCount = (post.likes_count || 0) + Object.keys(post.reactions || {}).length + (post.tg_reacts || 0);
    const verifiedIcon = premBadge(post.author_verified) + (post.author_founder ? ' ' + founderBadge() : '');
    const pinnedBadge = post.is_pinned ? '<span class="text-[9px] px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800 font-bold ml-1"><i class="fas fa-thumbtack"></i> Pinned</span>' : '';

    // FIXED: Dynamic Level Badge with [Channel] or [User] labels
    const labelBadge = post.type === 'channel'
        ? '<span class="text-[9px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-bold">Channel</span>'
        : '';

    return `
        <div class="post-card bg-white p-4 rounded-xl shadow-sm border mb-4 fade-in" data-pid="${post.id}" ${(currentUser && String(post.author_id) === String(currentUser.tg_id)) ? '' : `data-view-post="${post.id}"`}>
            <div class="flex justify-between items-center mb-3">
                <div class="flex items-center space-x-3 cursor-pointer" onclick="openProfile('${post.author_id}')">
                    <img src="${post.author_photo}" class="w-10 h-10 rounded-full object-cover" loading="lazy" decoding="async">
                    <div>
                        <h3 class="font-bold text-sm text-gray-900">${premStar(post.author_verified)}${post.author_name}${verifiedIcon}</h3>
                        ${labelBadge}${pinnedBadge}${sxPriceBadge(price)}<span class="text-[10px] text-gray-400 ml-1.5"><i class="fas fa-eye"></i> ${post.views || 0}</span>
                    </div>
                </div>
                <button onclick="openPostOptions('${post.id}', '${post.author_id}', '${post.type}')" class="text-gray-400 hover:text-gray-600 p-2"><i class="fas fa-ellipsis-v"></i></button>
            </div>
            ${isRich ? `<div class="mb-3">${renderRich(post.rich)}</div>` : `<p class="mb-1 text-sm whitespace-pre-wrap text-gray-800 caption-clamp">${captionHtml}</p>
            <button onclick="toggleCaption(this)" class="hidden see-more-btn text-xs font-bold text-blue-500 mb-3">${t('see_more')}</button>
            <div class="mb-3 see-more-spacer"></div>
            ${imgHtml}`}${pollHtml}${btnHtml}
            <div class="react-row flex flex-wrap gap-1.5 mb-2" data-react-row="post:${post.id}" data-tips="${post.tip_total || 0}">${buildReactionRowHtml('post', post.id, post.likes_count || 0, post.reactions || {}, hasLiked, post.tip_total)}</div>
            <div class="flex justify-between text-gray-500 text-sm pt-3 border-t">
                <button onclick="likePost(this, '${post.id}')" data-react="post" data-id="${post.id}" class="react-btn ${hasLiked || myReaction ? 'text-red-500 font-bold' : ''} hover:text-red-500 flex items-center gap-1">
                    <span class="react-emoji ${myReaction ? '' : 'hidden'}">${typeof rg === 'function' ? rg(myReaction) : myReaction}</span><i class="${myReaction ? 'hidden ' : ''}${hasLiked ? 'fas fa-heart text-red-500' : 'far fa-heart'}"></i> ${t('like')} (<span class="like-count">${likeCount}</span>)
                </button>
                <button onclick="openComments('${post.id}')" class="hover:text-blue-500 flex items-center gap-1"><i class="fas fa-comment"></i> ${t('comment')}</button>
                <button onclick="sharePostDirectly('${post.id}')" class="hover:text-green-500 flex items-center gap-1"><i class="fas fa-share"></i> ${t('share')}</button>
            </div>
        </div>`;
}

// Register window scroll listener for infinite scroll mechanism
let scrollTick = false;
window.addEventListener('scroll', () => {
    if (scrollTick) return; scrollTick = true;
    requestAnimationFrame(() => { scrollTick = false; feedScrollCheck(); });
}, { passive: true });
function feedScrollCheck() {
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 400) {
        if (!isLoadingFeed && hasMorePosts) {
            currentPage++;
            loadPosts(currentPage, false);
        }
    }
}

// ================= Feed tabs (For You / Following) =================
window.setFeedMode = (mode) => {
    if (feedMode === mode) return;
    feedMode = mode;
    document.getElementById('feedTabAll').classList.toggle('active', mode === 'all');
    document.getElementById('feedTabFollowing').classList.toggle('active', mode === 'following');
    document.getElementById('feedTabPremium').classList.toggle('active', mode === 'premium');
    document.getElementById('feedTabBlogs').classList.toggle('active', mode === 'blogs');
    try { tg.HapticFeedback.selectionChanged(); } catch (e) {}
    loadPosts(1, true);
};


// ---------- Ads (created in Admin panel → Ads) ----------
let feedAds = null, adCursor = 0;
async function ensureAds() {
    if (feedAds) return;
    feedAds = [];
    if (window.currentUser && currentUser.is_premium) return;      // Premium = no ads
    try { const r = await fetch('/api/getAds'); const d = await r.json(); if (Array.isArray(d)) feedAds = d; } catch (e) {}
}
function buildAdHtml() {
    const ad = feedAds[adCursor++ % feedAds.length];
    if (!ad) return '';
    const img = ad.image_url ? `<img src="${ad.image_url}" class="ad-img" loading="lazy" alt="">` : '';
    return `<div class="post-card ad-card bg-white fade-in ${ad.image_url ? '' : 'ad-noimg'}" data-ad="${ad.id}">
        <div class="ad-tag">Sponsored</div>${img}
        <div class="ad-body"><h4>${escapeHtml(ad.title)}</h4>${ad.body ? `<p>${escapeHtml(ad.body)}</p>` : ''}
        ${ad.link_url ? `<button class="ad-btn" onclick="adClick(${ad.id}, '${escapeHtml(ad.link_url)}')">${escapeHtml(ad.button_text || 'Learn more')}</button>` : ''}</div></div>`;
}
window.adClick = (id, url) => {
    try { fetch('/api/adEvent', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ id, type: 'click' }), keepalive: true }); } catch (e) {}
    /t\.me\//.test(url) ? tg.openTelegramLink(url) : tg.openLink(url);
};
// count an impression once when an ad scrolls into view
const adObserver = ('IntersectionObserver' in window) ? new IntersectionObserver((es) => es.forEach(e => {
    if (!e.isIntersecting) return;
    adObserver.unobserve(e.target);
    try { fetch('/api/adEvent', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ id: e.target.dataset.ad, type: 'view' }), keepalive: true }); } catch (x) {}
}), { threshold: 0.6 }) : null;
if (adObserver) new MutationObserver(() => document.querySelectorAll('.ad-card:not([data-obs])').forEach(el => { el.dataset.obs = 1; adObserver.observe(el); }))
    .observe(document.getElementById('feed'), { childList: true });

// ---- polls: load results lazily for visible poll cards ----
const pollDraw = (box, r) => {
    const c = r.c || [], tot = c.reduce((a, b) => a + (b || 0), 0), voted = r.mine >= 0;
    box.classList.toggle('voted', voted);
    box.querySelectorAll('.pl-o').forEach(b => { const i = +b.dataset.i, n = c[i] || 0, pc = tot ? Math.round(n * 100 / tot) : 0;
        b.classList.toggle('mine', r.mine === i); b.querySelector('.pl-bar').style.width = (voted ? pc : 0) + '%'; b.querySelector('.pl-p').textContent = voted ? pc + '%' : ''; });
    box.querySelector('.pl-n').textContent = tot + (tot === 1 ? ' vote' : ' votes') + (voted ? '' : ' · tap to vote');
};
window.pollLoad = async () => {
    const boxes = [...document.querySelectorAll('.pl-box:not([data-ld])')]; if (!boxes.length) return;
    boxes.forEach(b => b.dataset.ld = 1);
    try {
        const r = await fetch('/api/pollResults', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tgAuth(), ids: boxes.map(b => b.dataset.poll) }) });
        const j = await r.json(); boxes.forEach(b => { if (j[b.dataset.poll]) pollDraw(b, j[b.dataset.poll]); });
    } catch (e) { boxes.forEach(b => delete b.dataset.ld); }
};
window.pollVote = async (id, i, el) => {
    const box = el.closest('.pl-box'); try { tg.HapticFeedback.impactOccurred('light'); } catch (e) {}
    try {
        const r = await fetch('/api/pollVote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tgAuth(), postId: id, opt: i }) });
        const j = await r.json(); if (j.c) pollDraw(box, j);
    } catch (e) {}
};
new MutationObserver(() => { clearTimeout(window.__plT); window.__plT = setTimeout(() => window.pollLoad && pollLoad(), 250); }).observe(document.getElementById('feed') || document.body, { childList: true, subtree: true });
