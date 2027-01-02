'use strict';
const tg = window.Telegram.WebApp;
let currentUser = null;
let imagesArray = [];
let currentPostIdForComment = null;
let editModePostId = null;

// FIXED Modal navigation stack to handle Telegram's Native Back Button
let openModalsStack = [];

// Pagination/Infinite scroll variables (10 posts at a time)
let currentPage = 1;
let feedMode = 'all';          // 'all' (For You) | 'following'
let isLoadingFeed = false;
let hasMorePosts = true;

// Apply Full Screen App natively if API is supported, otherwise expand
try { tg.ready(); } catch (e) {}
try { tg.expand(); } catch (e) {}
try { if (tg.isVersionAtLeast && tg.isVersionAtLeast('8.0') && tg.requestFullscreen && !tg.isFullscreen) tg.requestFullscreen(); } catch (e) {}
try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) {}

// slow network? tell the person we are still working instead of looking frozen
setTimeout(() => { const h = document.getElementById('loadHint'); if (h) h.textContent = 'Still loading… the server is waking up'; }, 5000);
// Failsafe: never leave the user on the loading screen forever
setTimeout(() => { const l = document.getElementById('appLoadingScreen'); if (l) l.classList.add('hidden'); }, 10000);

// Automatic Dark / Light mode detection
// Theme is handled by theme.js (applyTheme + themeChanged listener)
function applyAutoTheme() { applyTheme(); }
applyAutoTheme();

// "_ref_<myId>" appended to share links so people who join through them count as my invites
window.refSuffix = () => (typeof currentUser !== 'undefined' && currentUser && /^\d+$/.test(String(currentUser.tg_id))) ? `_ref_${currentUser.tg_id}` : '';

function getTelegramUser() {
    const user = tg.initDataUnsafe?.user || {};
    return {
        tg_id: user.id ? String(user.id) : "99999999",
        name: [user.first_name, user.last_name].filter(Boolean).join(' ') || "Telegram User",
        username: user.username || "tg_user",
        photo_url: user.photo_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.first_name || 'U')}`
    };
}

// Referral & Leveling Calculation
function calculateLevel(refCount) {
    if (refCount >= 5) return 3;
    if (refCount >= 3) return 2;
    return 1;
}

// Navigate to the standalone Admin Panel page, forwarding initData since a full
// page navigation loses Telegram's initData (it's only attached to the launch URL).
window.goToAdminPanel = () => {
    window.location.href = `/admin?tgInitData=${encodeURIComponent(tg.initData || '')}`;
};

// Redirect handler for clicking on post profiles (Loads Telegram profile or Channel directly)
window.openProfileLink = (type, authorId, username) => {
    if (username && username !== 'private') {
        tg.openTelegramLink(`https://t.me/${username}`);
    } else if (type === 'channel') {
        // A private channel with no public username can't be opened by outsiders
        tg.showAlert("This is a private channel and can't be opened.");
    } else {
        tg.openTelegramLink(`tg://user?id=${authorId}`);
    }
}

// Resolve a shared link like ?startapp=post_123 or ?startapp=video_45 — Telegram
// passes this through tg.initDataUnsafe.start_param when the app is launched from it.
async function handleSharedDeepLink() {
    try {
        // tg.initDataUnsafe.start_param is only populated by t.me/bot/app?startapp= deep
        // links (our own Share buttons). Notification buttons instead open a web_app
        // button whose URL just carries ?startapp=... as a normal query string, which we
        // have to read from the page's own URL instead.
        const urlParams = new URLSearchParams(window.location.search);
        const startParam = (tg.initDataUnsafe && tg.initDataUnsafe.start_param) || urlParams.get('startapp');
        if (!startParam) return;

        // Shared links may carry the sharer's id ("..._ref_123"); the server already counted it as an invite
        const sp = startParam.replace(/_ref_\d+$/, '');
        if (sp === 'notifications') { openNotifs(); return; }
        if (sp === 'chats' || sp.startsWith('chat_')) { if (window.openChat) { await openChat(); const tid = parseInt(sp.replace('chat_', '')); if (tid && window.chOpenThread) setTimeout(() => chOpenThread(tid), 600); } return; }
        if (sp.startsWith('video_')) {
            await openShortById(sp.replace('video_', ''));
        } else if (sp.startsWith('article_')) {
            const m = sp.match(/^article_(\d+)_(\d+)$/); if (m && window.openPage) openPage(parseInt(m[1]), parseInt(m[2]));
        } else if (sp.startsWith('page_')) {
            if (window.openPage) openPage(parseInt(sp.replace('page_', '')));
        } else if (sp.startsWith('profile_')) {
            openProfile(sp.replace('profile_', ''));
        } else if (sp.startsWith('post_')) {
            const postId = sp.replace('post_', '');
            const res = await fetch('/api/getPostById', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ postId }) });
            const post = await res.json();
            if (post && post.id) {
                const feed = document.getElementById('feed');
                const existing = feed.querySelector(`[data-shared-post="${post.id}"]`);
                if (!existing) {
                    feed.insertAdjacentHTML('afterbegin', renderSharedPostWrapper(post));
                    feed.firstElementChild.scrollIntoView({ behavior: 'smooth' });
                } else {
                    existing.scrollIntoView({ behavior: 'smooth' });
                }
            }
        }
    } catch (e) { console.error("Deep link resolution failed:", e); }
}

function renderSharedPostWrapper(post) {
    // Reuses the same card markup as the main feed, but wrapped with a highlight ring
    const html = buildPostCardHtml(post);
    return `<div data-shared-post="${post.id}" class="ring-2 ring-blue-400 rounded-xl">${html}</div>`;
}

// Support link can be changed from the Admin Panel; falls back to the default set in the HTML
// Settings header + nav avatar from the saved profile (name / @username can be edited in-app)
function refreshProfileHeader() {
    if (!currentUser) return;
    const hero = document.querySelector('.tgme-hero'); if (hero) hero.setAttribute('style', heroStyle(currentUser.tg_id));
    const uname = currentUser.app_username || currentUser.username;
    const un = document.getElementById('settingsProfileUsername');
    if (un) un.innerText = uname ? `@${uname}` : '';
    const lv = document.getElementById('settingsProfileLevel'); if (lv) lv.innerText = currentUser.is_premium ? '👑 Premium' : 'Free plan';
    const nm = document.getElementById('settingsProfileName');
    if (nm) nm.innerHTML = premStar(myBadge()) + escapeHtml(currentUser.name || 'User') + premBadge(myBadge());
    if (currentUser.photo_url) {
        ['navProfilePic', 'settingsProfilePic'].forEach(id => { const e = document.getElementById(id); if (e) e.src = currentUser.photo_url; });
    }
}

async function loadSupportLink() {
    try {
        const res = await fetch('/api/appStatus');
        const status = await res.json();
        if (status && status.supportLink) {
            document.getElementById('supportLink').href = status.supportLink;
        }
    } catch (e) { /* keep the default link */ }
}

async function initApp() {
    // 0. Check maintenance mode before anything else renders
    try {
        const statusRes = await fetch('/api/appStatus');
        const status = await statusRes.json();
        if (status && status.features && window.applyFeatures) applyFeatures(status.features);
        if (status && status.maintenance) {
            let isAdmin = false;     // admins can still open the app while maintenance is on
            try { const ad = await (await fetch('/api/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: (window.Telegram && Telegram.WebApp && Telegram.WebApp.initData) || '' }) })).json(); isAdmin = !!ad.admin; } catch (e) {}
            if (!isAdmin) { showMaintenance(status.message, status.supportLink); document.getElementById('appLoadingScreen').classList.add('hidden'); return; }
        }
    } catch (e) { /* if the status check fails, fail open so the app is still usable */ }

    await ensureGuest();
    showGuestBanner();
    const liveUser = getTelegramUser();
    
    // 1. UPDATE LIVE TELEGRAM DATA IMMEDIATELY
    const safePhoto = liveUser.photo_url;
    document.getElementById('navProfilePic').src = safePhoto;
    document.getElementById('settingsProfilePic').src = safePhoto;
    document.getElementById('settingsProfileName').innerText = liveUser.name;
    document.getElementById('settingsProfileUsername').innerText = liveUser.username ? `@${liveUser.username}` : '';
    document.getElementById('settingsProfileLevel').innerText = `Level 1`;
    
    // Refer link opens the BOT CHAT (not the Mini App) so /start runs and the
    // referral gets verified and counted server-side.
    const link = `https://t.me/SnapPagesBot?start=ref_${liveUser.tg_id}`;
    document.getElementById('referInputLink').value = link;

    try {
        // 2. Fetch/Create User dynamically via secure Auth API
        const authRes = await fetch('/api/auth', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ initData: tgAuth() })
        });
        
        const authData = await authRes.json();
        
        if (authData && authData.success) {
            currentUser = authData.user;
            if (window.IS_GUEST) liveUser.name = currentUser.name;
        } else {
            throw new Error("Auth API response failed");
        }

        // Refresh UI with calculated DB details
        const nameEl = document.getElementById('settingsProfileName');
        nameEl.innerHTML = premStar(myBadge()) + escapeHtml(currentUser.name || liveUser.name) + premBadge(myBadge());
        document.getElementById('settingsProfileLevel').innerText = currentUser.is_premium ? '👑 Premium' : 'Free plan';
        refreshProfileHeader();
        const nt = document.getElementById('notifyToggle'); if (nt) nt.checked = currentUser.notify_enabled !== false;
        if (typeof applyLang === 'function') applyLang();
        if (currentUser.streak_count > 0) {
            const st = document.getElementById('settingsStreak');
            st.innerText = `🔥 ${currentUser.streak_count}-day streak`;
            st.classList.remove('hidden');
        }

        if (currentUser.is_admin) {
            document.getElementById('adminBadge').classList.remove('hidden');
            document.getElementById('appHeader').classList.remove('hidden');
            document.getElementById('adminPanelBtn').classList.remove('hidden');
        }

    } catch(dbErr) {
        console.error("Auth routing failed, using live fallbacks:", dbErr);
        currentUser = { ...liveUser, level: 1, channels: [], is_admin: false, is_verified: false };
    }

    // 3. Load Feed — must finish before we try to pin a shared post on top of it
    try {
        setTimeout(() => { const l = document.getElementById('appLoadingScreen'); if (l) l.classList.add('hidden'); }, 3500);   // skeletons are shown underneath
        await loadPosts(1, true);
        // everything secondary waits until the first posts are on screen (lighter start, less memory/network at once)
        const later = (fn, ms) => setTimeout(() => { try { fn(); } catch (e) {} }, ms);
        later(() => loadTrendingTags(), 500);
        later(() => window.loadTopReels && loadTopReels(), 900);
        later(() => window.initChat && initChat(), 1300);
        later(() => loadNotifCount(), 1700);
        later(() => loadSupportLink(), 2100);

        // 4. Deep link handling — someone opened a shared post/video link
        await handleSharedDeepLink();
    } catch (e) {
        console.error("Initial load failed:", e);
    } finally {
        // 5. Everything the user will see first is ready (or failed) — reveal the app either way
        document.getElementById('appLoadingScreen').classList.add('hidden');
    }
}
