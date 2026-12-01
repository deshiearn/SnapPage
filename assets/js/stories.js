'use strict';
// ================= Stories (24h image status) =================
const STORY_MS = 5000;
let storyGroups = [];
let sv = { g: 0, i: 0, timer: null, startedAt: 0, remaining: STORY_MS, paused: false, downAt: 0 };

function seenStories() { try { return new Set(JSON.parse(localStorage.getItem('seenStories') || '[]')); } catch (e) { return new Set(); } }
function markSeen(id) {
    try { const s = seenStories(); s.add(String(id)); localStorage.setItem('seenStories', JSON.stringify([...s].slice(-300))); } catch (e) {}
}
function timeAgo(iso) {
    const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`;
}

async function loadStories() {
    try {
        const res = await fetch('/api/getStories', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ initData: tgAuth() }) });
        storyGroups = await res.json();
        if (!Array.isArray(storyGroups)) storyGroups = [];
    } catch (e) { storyGroups = []; }
    renderStoriesBar();
}

function renderStoriesBar() {
    const bar = document.getElementById('storiesBar');
    if (!bar) return;
    const seen = seenStories();
    const mine = storyGroups.find(g => g.isMe);
    const myPhoto = (currentUser && currentUser.photo_url) || 'https://ui-avatars.com/api/?name=U';
    let html = `
        <div class="story-item" onclick="${mine ? `openStoryViewer(${storyGroups.indexOf(mine)})` : 'pickStoryImage()'}">
            <div class="story-ring ${mine ? '' : 'none'} ${mine && mine.stories.every(s => seen.has(String(s.id))) ? 'seen' : ''}"><img src="${myPhoto}" class="story-avatar"></div>
            <button class="story-plus" onclick="event.stopPropagation();pickStoryImage()"><i class="fas fa-plus"></i></button>
            <span>Your story</span>
        </div>`;
    storyGroups.forEach((g, idx) => {
        if (g.isMe) return;
        const allSeen = g.stories.every(s => seen.has(String(s.id)));
        html += `
        <div class="story-item" onclick="openStoryViewer(${idx})">
            <div class="story-ring ${allSeen ? 'seen' : ''}"><img src="${g.author_photo}" class="story-avatar" onerror="this.src='https://ui-avatars.com/api/?name=U'"></div>
            <span>${escapeHtml((g.author_name || 'User').split(' ')[0])}</span>
        </div>`;
    });
    bar.innerHTML = html;
}

// ---------- Creating a story ----------
// Story backgrounds for text stories (index is stored as "bg:<n>")
const STORY_BGS = ['linear-gradient(160deg,#0a84ff,#5e5ce6)', 'linear-gradient(160deg,#ff9f0a,#ff375f)', 'linear-gradient(160deg,#30d158,#0a84ff)', 'linear-gradient(160deg,#bf5af2,#ff375f)', 'linear-gradient(160deg,#64d2ff,#5e5ce6)', 'linear-gradient(160deg,#ffd60a,#ff9f0a)', 'linear-gradient(160deg,#2c2c2e,#000)', 'linear-gradient(160deg,#ff453a,#8e1b1b)'];
const storyBgOf = (url) => STORY_BGS[parseInt(String(url || '').replace('bg:', '')) || 0] || STORY_BGS[0];
let storyMode = 'image', storyBg = 0;
window.pickStoryImage = () => {
    if (tg.showPopup) {
        tg.showPopup({ title: 'New Story', message: 'Share a photo or write a text story.', buttons: [{ id: 'photo', type: 'default', text: 'Photo' }, { id: 'text', type: 'default', text: 'Text' }, { type: 'cancel' }] }, (id) => {
            if (id === 'photo') document.getElementById('storyFileInput').click(); else if (id === 'text') openTextStory();
        });
    } else document.getElementById('storyFileInput').click();
};
function setStoryMode(m) {
    storyMode = m;
    document.getElementById('storyPreview').classList.toggle('hidden', m !== 'image');
    document.getElementById('storyTextStage').classList.toggle('hidden', m !== 'text');
    document.getElementById('storyCaption').classList.toggle('hidden', m === 'text');
}
function paintStoryBgs() {
    const st = document.getElementById('storyTextStage');
    st.style.background = STORY_BGS[storyBg];
    document.getElementById('storyBgs').innerHTML = STORY_BGS.map((b, i) => `<button class="${i === storyBg ? 'on' : ''}" style="background:${b}" onclick="setStoryBg(${i})"></button>`).join('');
}
window.setStoryBg = (i) => { storyBg = i; paintStoryBgs(); try { tg.HapticFeedback.selectionChanged(); } catch (e) {} };
window.openTextStory = () => {
    storyDraft = null; storyVideo = null; storyBg = Math.floor(Math.random() * STORY_BGS.length);
    setStoryMode('text'); document.getElementById('storyText').value = ''; paintStoryBgs();
    openModal('storyCompose'); setTimeout(() => document.getElementById('storyText').focus(), 350);
};

document.getElementById('storyFileInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return tg.showAlert('Stories can be a photo or text.');
    storyVideo = null; setStoryMode('image');
    const reader = new FileReader();
    reader.onload = () => {
        const img = new Image();
        img.onload = () => {
            // Shrink to max 1080px JPEG so uploads are small and fast on mobile data
            const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            storyDraft = c.toDataURL('image/jpeg', 0.82);
            document.getElementById('storyPreview').src = storyDraft;
            document.getElementById('storyCaption').value = '';
            openModal('storyCompose');
        };
        img.src = reader.result;
    };
    reader.readAsDataURL(file);
});
let storyDraft = null, storyVideo = null;

window.MB_SCREENS.storyCompose = () => MB.show('storyCompose', { text: 'Share Story', onClick: () => shareStory(), inPage: document.getElementById('storyShareBtn') });

window.shareStory = async () => {
    const textVal = (document.getElementById('storyText').value || '').trim();
    if (storyMode === 'text' ? !textVal : !storyDraft) return;
    const btn = document.getElementById('storyShareBtn');
    btn.disabled = true; btn.innerText = 'Sharing...';
    if (window.MB) MB.update('storyCompose', { busy: true });
    try {
        const res = await fetch('/api/createStory', { method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(storyMode === 'text' ? { initData: tgAuth(), text: textVal, bg: storyBg } : { initData: tgAuth(), image: storyDraft, caption: document.getElementById('storyCaption').value.trim() }) });
        const data = await res.json();
        if (data && data.success) {
            storyDraft = null; storyVideo = null;
            closeModal('storyCompose');
            await loadStories();
            try { tg.HapticFeedback.notificationOccurred('success'); } catch (e) {}
        } else {
            tg.showAlert((data && data.error) || 'Could not share your story');
        }
    } catch (e) { tg.showAlert('Could not share your story. Check your connection.'); }
    if (window.MB) MB.update('storyCompose', { busy: false });
    btn.disabled = false; btn.innerText = 'Share';
};

// ---------- Viewer ----------
window.openStoryViewer = (groupIdx) => {
    sv.g = groupIdx; sv.i = 0;
    const seen = seenStories();
    const idx = storyGroups[groupIdx].stories.findIndex(s => !seen.has(String(s.id)));
    if (idx > 0) sv.i = idx;          // resume at the first unseen story
    openModal('storyViewer');
    showStory();
};

window.closeStoryViewer = () => {
    clearTimeout(sv.timer);
    try { document.getElementById('storyVid').pause(); } catch (e) {}
    svCloseTray(); document.getElementById('svInsights').classList.add('hidden');
    const stg = document.getElementById('svStage'); stg.style.transform = ''; stg.style.opacity = '';
    closeModal('storyViewer');
    renderStoriesBar();
};

function showStory() {
    const g = storyGroups[sv.g];
    const st = g && g.stories[sv.i];
    if (!st) { closeStoryViewer(); return; }
    markSeen(st.id);
    svCloseTray(); svRefreshReact(st);
    const stage = document.getElementById('svStage');
    stage.classList.remove('swap'); void stage.offsetWidth; stage.classList.add('swap');
    if (!g.isMe) fetch('/api/viewStory', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ initData: tgAuth(), id: st.id }) }).catch(() => {});
    document.getElementById('svReactBar').classList.toggle('hidden', !!g.isMe);
    document.getElementById('svInsightBtn').classList.toggle('hidden', !g.isMe);
    if (g.isMe) svLoadCounts(st);
    const vid = document.getElementById('storyVid'), img = document.getElementById('storyImg');
    const isVid = st.media_type === 'video' && st.video_url;
    const isText = st.media_type === 'text' || String(st.image_url || '').startsWith('bg:');
    const tx = document.getElementById('svText');
    vid.classList.toggle('hidden', !isVid); img.classList.toggle('hidden', !!isVid || isText); tx.classList.toggle('hidden', !isText);
    if (isText) { tx.style.background = storyBgOf(st.image_url); const p = tx.firstElementChild; p.textContent = st.caption || ''; p.style.fontSize = (st.caption || '').length > 120 ? '22px' : (st.caption || '').length > 50 ? '28px' : '36px'; vid.pause(); vid.removeAttribute('src'); img.removeAttribute('src'); }
    else if (isVid) { img.removeAttribute('src'); } else { vid.pause(); vid.removeAttribute('src'); img.src = st.image_url; }
    document.getElementById('storyAvatar').src = g.author_photo;
    document.getElementById('storyName').innerText = g.author_name || 'User';
    document.getElementById('storyTime').innerText = timeAgo(st.created_at);
    const cap = document.getElementById('storyCaptionView');
    cap.innerText = isText ? '' : (st.caption || ''); cap.classList.toggle('hidden', isText || !st.caption);
    document.getElementById('storyDeleteBtn').classList.toggle('hidden', !g.isMe);
    document.getElementById('storyBars').innerHTML = g.stories.map((_, i) =>
        `<div class="story-seg"><div class="story-fill ${i < sv.i ? 'done' : ''}"></div></div>`).join('');
    // preload the next image
    const nxt = g.stories[sv.i + 1] || (storyGroups[sv.g + 1] && storyGroups[sv.g + 1].stories[0]);
    if (nxt && nxt.image_url) new Image().src = nxt.image_url;
    if (isVid) {
        vid.src = st.video_url; vid.currentTime = 0; sv.vid = vid;
        vid.onloadedmetadata = () => { startStoryTimer(Math.min(30000, Math.max(2000, (vid.duration || 10) * 1000))); vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); }); };
        vid.onerror = () => startStoryTimer(STORY_MS);
        clearTimeout(sv.timer);
    } else { sv.vid = null; startStoryTimer(STORY_MS); }
}

function startStoryTimer(ms) {
    clearTimeout(sv.timer);
    sv.remaining = ms; sv.startedAt = Date.now(); sv.paused = false;
    const fill = document.querySelectorAll('#storyBars .story-fill')[sv.i];
    if (fill) { fill.style.animation = 'none'; void fill.offsetWidth; fill.style.animation = `storyFill ${ms}ms linear forwards`; }
    sv.timer = setTimeout(nextStory, ms);
}
function pauseStory() {
    if (sv.paused) return;
    sv.paused = true;
    if (sv.vid) try { sv.vid.pause(); } catch (e) {}
    clearTimeout(sv.timer);
    sv.remaining = Math.max(200, sv.remaining - (Date.now() - sv.startedAt));
    const fill = document.querySelectorAll('#storyBars .story-fill')[sv.i];
    if (fill) fill.style.animationPlayState = 'paused';
}
function resumeStory() {
    if (!sv.paused) return;
    sv.paused = false; sv.startedAt = Date.now();
    if (sv.vid) try { sv.vid.play(); } catch (e) {}
    const fill = document.querySelectorAll('#storyBars .story-fill')[sv.i];
    if (fill) fill.style.animationPlayState = 'running';
    sv.timer = setTimeout(nextStory, sv.remaining);
}

function nextStory() {
    const g = storyGroups[sv.g];
    if (sv.i < g.stories.length - 1) { sv.i++; showStory(); }
    else if (sv.g < storyGroups.length - 1) { sv.g++; sv.i = 0; showStory(); }
    else closeStoryViewer();
}
function prevStory() {
    if (sv.i > 0) { sv.i--; showStory(); }
    else if (sv.g > 0) { sv.g--; sv.i = 0; showStory(); }
    else showStory();
}

// Tap left third = back, right = next; press-and-hold pauses
(() => {
    const zone = document.getElementById('storyZone');
    const stage = document.getElementById('svStage');
    let y0 = 0, dy = 0, dragging = false;
    zone.addEventListener('pointerdown', (e) => { sv.downAt = Date.now(); y0 = e.clientY; dy = 0; dragging = false; pauseStory(); });
    zone.addEventListener('pointermove', (e) => {
        if (!sv.downAt) return;
        dy = e.clientY - y0;
        if (dy > 12) { dragging = true; stage.classList.add('drag'); const k = Math.min(1, dy / 400); stage.style.transform = `translateY(${dy}px) scale(${1 - k * .08})`; stage.style.opacity = 1 - k * .5; }
    });
    zone.addEventListener('pointerup', (e) => {
        const held = Date.now() - sv.downAt; sv.downAt = 0;
        if (dragging) {
            stage.classList.remove('drag');
            if (dy > 120) { closeStoryViewer(); } else { stage.style.transform = ''; stage.style.opacity = ''; resumeStory(); }
            dragging = false; return;
        }
        if (held < 220) {
            const x = e.clientX / window.innerWidth;
            resumeStory();
            if (svTrayOpen()) { svCloseTray(); return; }
            x < 0.33 ? prevStory() : nextStory();
        } else resumeStory();
    });
    zone.addEventListener('pointercancel', () => { sv.downAt = 0; stage.classList.remove('drag'); stage.style.transform = ''; stage.style.opacity = ''; resumeStory(); });
})();

window.deleteCurrentStory = async () => {
    const g = storyGroups[sv.g], st = g && g.stories[sv.i];
    if (!st) return;
    pauseStory();
    tg.showConfirm('Delete this story?', async (ok) => {
        if (!ok) { resumeStory(); return; }
        try { await fetch('/api/deleteStory', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ initData: tgAuth(), id: st.id }) }); } catch (e) {}
        closeStoryViewer();
        loadStories();
    });
};

// ---------- Reactions & activity ----------
const SV_EMOJI = ['❤️', '🔥', '😂', '😮', '😢', '👏'];
const svTrayOpen = () => document.getElementById('svTray').classList.contains('open');
function svCurrent() { const g = storyGroups[sv.g]; return g && g.stories[sv.i]; }
function svCloseTray() { const t = document.getElementById('svTray'); if (t.classList.contains('open')) { t.classList.remove('open'); resumeStory(); } }
window.svToggleTray = () => {
    const t = document.getElementById('svTray'), st = svCurrent();
    if (t.classList.contains('open')) return svCloseTray();
    t.innerHTML = SV_EMOJI.map(e => `<button class="${st && st.my_reaction === e ? 'sel' : ''}" onclick="svReact('${e}')">${e}</button>`).join('');
    pauseStory(); t.classList.add('open');
    try { tg.HapticFeedback.selectionChanged(); } catch (e) {}
};
function svRefreshReact(st) {
    const mine = document.getElementById('svMine'), h = document.getElementById('svHeart');
    mine.innerText = st.my_reaction || '🙂';
    h.classList.toggle('on', st.my_reaction === '❤️');
}
function svFly(emoji) {
    const box = document.getElementById('svFly');
    for (let k = 0; k < 7; k++) {
        const el = document.createElement('i');
        el.textContent = emoji; el.style.left = (30 + Math.random() * 40) + '%'; el.style.setProperty('--dx', ((Math.random() - .5) * 120) + 'px');
        el.style.animationDelay = (k * 70) + 'ms'; box.appendChild(el); setTimeout(() => el.remove(), 1700);
    }
}
window.svReact = async (emoji) => {
    const st = svCurrent(); if (!st) return;
    const off = st.my_reaction === emoji && svTrayOpen() === false && emoji === '❤️';   // heart button toggles off
    const next = off ? null : emoji;
    st.my_reaction = next; svRefreshReact(st); svCloseTray();
    if (next) { svFly(next); try { tg.HapticFeedback.impactOccurred('light'); } catch (e) {} }
    try { await fetch('/api/reactStory', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ initData: tgAuth(), id: st.id, emoji: next }) }); } catch (e) {}
};
function svLoadCounts(st) {
    document.getElementById('svReactN').innerText = st.reaction_count || 0;
    document.getElementById('svViewN').innerText = '…';
    fetch('/api/storyInsights', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ initData: tgAuth(), id: st.id }) })
        .then(r => r.json()).then(d => { st._ins = d; if (svCurrent() === st) { document.getElementById('svViewN').innerText = (d.views || []).length; document.getElementById('svReactN').innerText = d.reactions || 0; } }).catch(() => {});
}
window.svOpenInsights = () => {
    const st = svCurrent(); if (!st) return;
    pauseStory();
    const v = (st._ins && st._ins.views) || [];
    document.getElementById('svInsightList').innerHTML = v.length ? v.map(u =>
        `<div class="sv-row"><img src="${escapeHtml(u.photo || 'https://ui-avatars.com/api/?name=U')}" onerror="this.src='https://ui-avatars.com/api/?name=U'"><span>${escapeHtml(u.name)}</span>${u.emoji ? `<b>${u.emoji}</b>` : ''}</div>`).join('')
        : '<div class="sv-empty">No views yet</div>';
    document.getElementById('svInsights').classList.remove('hidden');
};
window.svCloseInsights = () => { document.getElementById('svInsights').classList.add('hidden'); resumeStory(); };
