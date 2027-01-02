'use strict';
// ================= Chat: direct messages + Random Chat (iOS Messages style) =================
// Realtime uses one long-poll request (/api/chat/poll) that only runs while the chat screen is open.
const CH = { filter: 'all', cfg: null, open: false, view: 'list', threads: [], cur: null, msgs: [], more: false, cursor: undefined, polling: false, ctl: null, unread: 0, rnd: { state: 'idle', s: null, msgs: [] }, bg: null };
const chEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chApi = async (path, body) => {
    const r = await fetch('/api/chat/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tgAuth(), ...(body || {}) }) });
    const j = await r.json().catch(() => ({})); if (!r.ok && !j.error) j.error = 'Error';
    if (j.off && window.showFeatureOff) showFeatureOff(path.startsWith('random') ? 'random' : 'chat');
    return j;
};
const CE_RE = /\[\[ce:(\d{5,30})\]\]/g;
const FW_RE = /^\[\[fw:(post|video):(\d{1,12})\]\]$/;
const chRich = (t) => { const f = FW_RE.exec(String(t || '')); return f ? `<span class="ch-fw" onclick="chFwOpen('${f[1]}','${f[2]}')"><i class="fas ${f[1] === 'video' ? 'fa-play-circle' : 'fa-newspaper'}"></i><span><b>${f[1] === 'video' ? 'Short' : 'Post'}</b><small>Tap to open</small></span></span>` : chRich0(t); };
const chRich0 = (t) => chEsc(t).replace(CE_RE, (m, id) => `<img class="ce ch-ce" src="/api/customEmoji/${id}" alt="⭐" loading="lazy" decoding="async">`);
const chName = (p) => premStar(p.verified) + chEsc(p.name) + premBadge(p.verified);
const chPlain = (t) => FW_RE.test(String(t || '')) ? '\u21AA Forwarded content' : String(t || '').replace(CE_RE, '⭐');
const chIsJumbo = (t) => /^(?:\s*(?:\[\[ce:\d{5,30}\]\]|\p{Extended_Pictographic}\uFE0F?)\s*){1,3}$/u.test(t);
const chAva = (p) => (p && p.photo) || `https://ui-avatars.com/api/?name=${encodeURIComponent((p && p.name) || 'U')}&background=random&color=fff`;
const chHaptic = (k) => { try { tg.HapticFeedback.impactOccurred(k || 'light'); } catch (e) {} };
const chToast = (m) => { try { showAlert(m); } catch (e) { alert(m); } };
function chTime(iso) {
    const d = new Date(iso), n = new Date(), hm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === n.toDateString()) return hm;
    const y = new Date(n - 86400000); if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return (n - d < 6 * 86400000) ? d.toLocaleDateString([], { weekday: 'short' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}
const RCOL = ['#ff9f0a', '#ff375f', '#bf5af2', '#5e5ce6', '#0a84ff', '#30d158', '#64d2ff', '#ff453a'];

// ---------- nav badge / background unread ----------
function chBadge() { const b = document.getElementById('chatBadge'); if (!b) return; b.textContent = CH.unread > 9 ? '9+' : CH.unread; b.classList.toggle('hidden', !(CH.unread > 0)); }
async function chBgCheck() {
    if (CH.open || document.hidden || !CH.cfg || CH.cfg.chat === false) return;
    try { const j = await chApi('unread'); if (typeof j.unread === 'number') { CH.unread = j.unread; chBadge(); } } catch (e) {}
}
window.initChat = async () => {
    try {
        const c = await chApi('config');
        if (c.error || typeof c.chat === 'undefined') return;      // server hiccup / old server: stay permissive, retry on open
        CH.cfg = c;
        const nb = document.getElementById('nav-chat'); if (nb) nb.classList.toggle('hidden', c.chat === false);   // visible unless the admin switched chat off
        if (c.chat !== false) { chBgCheck(); if (!CH.bg) CH.bg = setInterval(chBgCheck, 60000); }
    } catch (e) {}
};

// ---------- shell ----------
function chBuild() {
    if (document.getElementById('chatApp')) return;
    const d = document.createElement('div'); d.id = 'chatApp'; d.className = 'ch-app hidden';
    d.innerHTML = `
      <section id="chList" class="ch-page"><header class="ch-bar"><span class="ch-ib"></span><div class="ch-title">Chats</div><span class="ch-rt2"><button class="ch-ib" onclick="chOpenRandom()" aria-label="Chat Stranger"><i class="fas fa-user-secret"></i></button><button class="ch-ib" onclick="chFindFriend()" aria-label="New chat"><i class="fas fa-pen"></i></button></span></header>
        <div class="ch-scroll" id="chScroll"><div class="ch-stories"><div id="storiesBar" class="no-scrollbar"></div></div>
        <div class="ch-filter"><button id="chF-all" class="on" onclick="chFilter('all')">All</button><button id="chF-unread" onclick="chFilter('unread')">Unread</button><button onclick="chOpenRandom()">Stranger</button></div>
        <div id="chListBody"></div></div></section>
      <section id="chConv" class="ch-page ch-right"><header class="ch-bar ch-bar-c"><button class="ch-ib" onclick="chBack()" aria-label="Back"><i class="fas fa-chevron-left"></i></button>
          <button class="ch-peer" onclick="chPeerProfile()"><img id="chcAva" class="ch-ava-s" alt=""><span class="ch-nm"><span id="chcName"></span><small id="chTyping"></small></span></button>
          <button class="ch-ib" onclick="chConvMenu()" aria-label="More"><i class="fas fa-ellipsis"></i></button></header>
        <div id="chMsgs" class="ch-scroll ch-msgs" onscroll="chMsgScroll(this)"></div>
        <div id="chBlockedBar" class="ch-blocked hidden">You blocked this user. <button onclick="chToggleBlock()">Unblock</button></div>
        <div id="chEmo" class="ch-emo"></div><form id="chBar" class="ch-input" onsubmit="return chSend(event)"><button type="button" class="ch-emb" onclick="chEmoToggle()" aria-label="Emoji">🙂</button><textarea id="chInp" rows="1" maxlength="1000" placeholder="Message" oninput="chGrow(this)"></textarea><button id="chSendBtn" type="submit" class="ch-send" aria-label="Send"><i class="fas fa-arrow-up"></i></button></form></section>
      <section id="chRnd" class="ch-page ch-up"><header class="ch-bar ch-bar-c"><button class="ch-ib" onclick="chBack()" aria-label="Back"><i class="fas fa-chevron-left"></i></button><div class="ch-title" id="chrTitle">Chat Stranger</div>
          <button class="ch-ib" id="chrMenu" onclick="chRndMenu()" aria-label="More"><i class="fas fa-ellipsis"></i></button></header>
        <div id="chrBody" class="ch-rbody"></div>
        <form id="chrBar" class="ch-input hidden" onsubmit="return chRndSend(event)"><textarea id="chrInp" rows="1" maxlength="1000" placeholder="Say something nice…" oninput="chGrow(this)"></textarea><button type="submit" class="ch-send" aria-label="Send"><i class="fas fa-arrow-up"></i></button></form></section>`;
    document.body.appendChild(d);
    ['chInp', 'chrInp'].forEach(id => document.getElementById(id).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); } }));
}
window.chGrow = (t) => { t.style.height = 'auto'; t.style.height = Math.min(110, t.scrollHeight) + 'px'; };
const chNav = () => {      // bottom menu stays on the chat list, hides under full-screen conversations / sheets
    const on = (id) => { const e = document.getElementById(id); return !!(e && e.classList.contains('on')); };
    const b = document.body.classList, open = CH.open;
    b.toggle('ch-on', open); b.toggle('ch-deep', open && (on('chConv') || on('chRnd') || on('chFind')));
    const n = document.getElementById('nav-chat'); if (n) n.classList.toggle('on', open && !on('chConv') && !on('chRnd'));
};
const chShow = (id, on) => { const el = document.getElementById(id); el.classList.toggle('on', on); chNav(); };

window.openChat = async (opts) => {
    setTimeout(() => { try { if (typeof storyGroups !== 'undefined' && storyGroups.length) renderStoriesBar(); else if (window.loadStories) loadStories(); } catch (e) {} }, 60);
    if (!CH.cfg) await initChat();
    if (CH.cfg && CH.cfg.chat === false) return chToast('Chat is turned off right now.');
    chBuild(); chHaptic();
    const app = document.getElementById('chatApp');
    if (!CH.open) {
        CH.open = true; app.classList.remove('hidden'); requestAnimationFrame(() => { app.classList.add('on'); chNav(); });
        if (!openModalsStack.includes('chatApp')) openModalsStack.push('chatApp'); syncBackButton();
        chPoll();
    }
    chShow('chConv', false); chShow('chRnd', false); CH.view = 'list'; CH.cur = null;
    await chLoadThreads();
    if (opts && opts.peer) chOpenPeer(opts.peer);
};
window.closeChat = () => {
    const app = document.getElementById('chatApp'); if (!app) return;
    if (CH.rnd.state === 'searching' || CH.rnd.state === 'chatting') chApi('random/leave').catch(() => {});
    CH.rnd = { state: 'idle', s: null, msgs: [] };
    CH.open = false; app.classList.remove('on'); chNav(); setTimeout(() => { if (!CH.open) app.classList.add('hidden'); }, 320);
    if (CH.ctl) { try { CH.ctl.abort(); } catch (e) {} }
    openModalsStack = openModalsStack.filter(m => m !== 'chatApp'); syncBackButton(); chBgCheck();
};
window.chBack = () => {
    if (CH.view === 'rnd') {
        if (CH.rnd.state === 'chatting' || CH.rnd.state === 'searching') { chApi('random/leave').catch(() => {}); }
        CH.rnd = { state: 'idle', s: null, msgs: [] }; chShow('chRnd', false); CH.view = 'list';
    } else if (CH.view === 'conv') { chShow('chConv', false); CH.view = 'list'; CH.cur = null; chLoadThreads(); }
    else closeChat();
    chHaptic();
};
window.chatBack = () => {
    const on = (id) => { const e = document.getElementById(id); return e && e.classList.contains('on'); };
    if (on('chAct')) return chSheetClose();
    if (on('chFind')) return chFindClose();
    const emo = document.getElementById('chEmo'); if (emo && emo.classList.contains('on')) return chEmoToggle();
    if (CH.view !== 'list') chBack(); else closeChat();
};
window.chatWith = (peer) => { closeSheet('profileModalBg', 'profileSheet'); openChat({ peer: String(peer) }); };

// ---------- list ----------
async function chLoadThreads() {
    const body = document.getElementById('chListBody');
    const head = '';
    if (!CH.threads.length) body.innerHTML = head + '<div class="ch-empty"><i class="fas fa-comment-dots"></i><p>Loading…</p></div>';
    const j = await chApi('threads');
    if (j.error) { body.innerHTML = head + `<div class="ch-empty"><i class="fas fa-comment-dots"></i><p>${chEsc(j.error)}</p></div>`; return; }
    CH.threads = j.threads || []; CH.unread = CH.threads.filter(t => t.unread > 0).length; chBadge();
    chDrawThreads();
}
window.chFilter = (f) => { CH.filter = f; ['all', 'unread'].forEach(k => document.getElementById('chF-' + k).classList.toggle('on', k === f)); chDrawThreads(); };
function chDrawThreads() {
    const body = document.getElementById('chListBody');
    const head = '';
    let list = CH.filter === 'unread' ? CH.threads.filter(t => t.unread > 0) : CH.threads;
    list = [...list.filter(t => t.pinned), ...list.filter(t => !t.pinned)];
    body.innerHTML = head + (list.length ? `<div class="ch-group">${list.map((t, i) => `
      <button class="ch-row" style="animation-delay:${Math.min(i, 10) * 25}ms" onclick="chOpenThread(${t.id})" data-tid="${t.id}"><img class="ch-ava" loading="lazy" src="${chEsc(chAva(t.peer))}" onerror="this.src='https://ui-avatars.com/api/?name=U'" alt="">
        <span class="ch-rt"><span class="ch-r1"><b>${chName(t.peer)}</b><em>${t.muted ? '<i class="fas fa-bell-slash"></i> ' : ''}${t.pinned ? '<i class="fas fa-thumbtack"></i> ' : ''}${chTime(t.at)}</em></span><span class="ch-r2"><span class="${t.unread ? 'ch-prev u' : 'ch-prev'}">${t.mine ? 'You: ' : ''}${chEsc(chPlain(t.last))}</span>${t.unread ? `<i class="ch-badge">${typeof t.unread === 'number' ? (t.unread > 99 ? '99+' : t.unread) : ''}</i>` : ''}</span></span></button>`).join('')}</div>`
      : `<div class="ch-empty"><i class="fas fa-comment-dots"></i><p>${CH.filter === 'unread' ? 'No unread chats' : 'No chats yet'}</p><small>Start a conversation with someone new</small><button class="ch-find" onclick="chFindFriend()"><i class="fas fa-user-plus"></i> Find Friend</button></div>`);
}

// ---------- conversation ----------
window.chOpenThread = (id) => { const t = CH.threads.find(x => x.id === id); if (t) chEnterConv(t); };
async function chOpenPeer(peer) {
    const j = await chApi('open', { peer });
    if (j.error) return chToast(j.error);
    chEnterConv(j.thread);
}
async function chEnterConv(t) {
    CH.cur = t; CH.msgs = []; CH.view = 'conv';
    document.getElementById('chcAva').src = chAva(t.peer); document.getElementById('chcName').innerHTML = chName(t.peer);
    document.getElementById('chMsgs').innerHTML = '<div class="ch-load"><i class="fas fa-spinner fa-spin"></i></div>';
    document.getElementById('chInp').value = ''; chGrow(document.getElementById('chInp'));
    chShow('chConv', true);
    const j = await chApi('messages', { thread: t.id });
    if (j.error) { document.getElementById('chMsgs').innerHTML = `<div class="ch-empty"><p>${chEsc(j.error)}</p></div>`; return; }
    CH.msgs = j.messages; CH.pu = j.peerUnread || 0; CH.more = j.more; CH.cur = j.thread; CH.cur.blocked = j.blocked;
    chBlockedUi(); chDrawMsgs(true);
    const th = CH.threads.find(x => x.id === t.id); if (th) th.unread = 0;
    CH.unread = CH.threads.filter(x => x.unread > 0).length; chBadge();
}
function chBlockedUi() { const b = !!(CH.cur && CH.cur.blocked); document.getElementById('chBlockedBar').classList.toggle('hidden', !b); document.getElementById('chBar').classList.toggle('hidden', b); }
function chMsgHtml(m, i, arr, readIdx) {
    const prev = arr[i - 1], next = arr[i + 1];
    const gap = !prev || new Date(m.at) - new Date(prev.at) > 15 * 60000;
    const first = gap || prev.mine !== m.mine, last = !next || next.mine !== m.mine || new Date(next.at) - new Date(m.at) > 15 * 60000;
    return (gap ? `<div class="ch-time">${chTime(m.at)}</div>` : '') + `<div class="ch-b ${m.mine ? 'me' : 'th'} ${first ? 'f' : ''} ${last ? 'l' : ''} ${m.pending ? 'pend' : ''} ${chIsJumbo(m.body) ? 'jumbo' : ''}" data-id="${m.id || ''}">${m.reply ? `<div class="ch-rp" onclick="chJump(${m.reply.id})"><b>${m.reply.mine ? 'You' : chEsc((CH.cur && CH.cur.peer.name) || '')}</b><span>${m.reply.body ? chEsc(chPlain(m.reply.body)) : '<i>Deleted message</i>'}</span></div>` : ''}${m.deleted ? '<i class="ch-del">Message deleted</i>' : chRich(m.body)}${m.edited && !m.deleted ? '<span class="ch-ed">edited</span>' : ''}${m.reacts && (m.reacts.mine || m.reacts.theirs) ? `<span class="ch-re">${m.reacts.theirs || ''}${m.reacts.mine || ''}</span>` : ''}${m.mine ? (m.pending ? '<i class="ch-tk pend fas fa-clock"></i>' : (m._seen ? '<span class="ch-tk seen">✓✓</span>' : '<span class="ch-tk">✓</span>')) : ''}</div>` + (m.mine && i === readIdx ? '<div class="ch-read">Read</div>' : '');
}
function chDrawMsgs(bottom) {
    const clr = CH.cur ? parseInt(localStorage.getItem('chClr_' + CH.cur.id) || '0') : 0;
    if (clr) CH.msgs = CH.msgs.filter(m => !m.id || m.id > clr);
    const el = document.getElementById('chMsgs'), prevH = el.scrollHeight;
    if (!CH.msgs.length) { el.innerHTML = `<div class="ch-empty"><img class="ch-ava big" src="${chEsc(chAva(CH.cur.peer))}" alt=""><p>${chName(CH.cur.peer)}</p><small>Say hello 👋</small></div>`; return; }
    let rk = 0; for (let k = CH.msgs.length - 1; k >= 0; k--) { if (CH.msgs[k].mine) { CH.msgs[k]._seen = rk >= (CH.pu || 0); rk++; } }
    const lastMine = CH.msgs.map(m => m.mine).lastIndexOf(true);
    const readIdx = (CH.peerRead && lastMine >= 0 && lastMine === CH.msgs.length - 1) ? lastMine : -1;
    el.innerHTML = (CH.more ? '<div class="ch-load"><i class="fas fa-spinner fa-spin"></i></div>' : '') + CH.msgs.map((m, i, a) => chMsgHtml(m, i, a, readIdx)).join('');
    if (bottom) el.scrollTop = el.scrollHeight; else el.scrollTop = el.scrollHeight - prevH + el.scrollTop;
}
let chLoadingOld = false;
window.chMsgScroll = async (el) => {
    if (el.scrollTop > 40 || !CH.more || chLoadingOld || !CH.cur || !CH.msgs.length) return;
    chLoadingOld = true;
    const first = CH.msgs.find(m => m.id);
    const j = await chApi('messages', { thread: CH.cur.id, before: first && first.id });
    if (j.messages) { CH.msgs = j.messages.concat(CH.msgs); CH.more = j.more; const h = el.scrollHeight, top = el.scrollTop; chDrawMsgs(false); el.scrollTop = el.scrollHeight - h + top; }
    chLoadingOld = false;
};
window.chSend = (e) => {
    e.preventDefault();
    const inp = document.getElementById('chInp'), body = inp.value.trim(); if (!body || !CH.cur) return false;
    if (CH.editing) {
        const em = CH.msgs.find(x => x.id === CH.editing); const eid = CH.editing; chCancelCtx(); inp.value = ''; chGrow(inp);
        if (em && em.body !== body) { const old = em.body; em.body = body; em.edited = true; chDrawMsgs(false); chApi('edit', { thread: CH.cur.id, id: eid, body }).then(j => { if (j.error) { em.body = old; chDrawMsgs(false); chToast(j.error); } }); }
        return false;
    }
    const reply = CH.replyTo; chCancelCtx();
    inp.value = ''; chGrow(inp); chHaptic('light'); CH.peerRead = false; CH.pu = (CH.pu || 0) + 1;
    const cid = 'c' + Date.now(), m = { id: 0, cid, mine: true, body, at: new Date().toISOString(), pending: true, reply: reply ? { id: reply.id, mine: reply.mine, body: reply.body } : null };
    CH.msgs.push(m); chDrawMsgs(true);
    chApi('send', { thread: CH.cur.id, body, cid, reply: reply ? reply.id : undefined }).then(j => {
        if (j.error) { CH.msgs = CH.msgs.filter(x => x !== m); chDrawMsgs(true); inp.value = body; chToast(j.error); return; }
        m.id = j.msg.id; m.at = j.msg.at; m.pending = false; chDrawMsgs(true);
        const t = CH.threads.find(x => x.id === CH.cur.id); if (t) { t.last = body; t.mine = true; t.at = m.at; CH.threads.sort((a, b) => new Date(b.at) - new Date(a.at)); }
    }).catch(() => { m.pending = false; chToast('Could not send. Check your connection.'); });
    return false;
};
window.chPeerProfile = () => { if (CH.cur && window.openProfile) { chHaptic(); openProfile(CH.cur.peer.id); } };
window.chConvMenu = () => {
    if (!CH.cur) return;
    const blocked = CH.cur.blocked;
    chSheet(CH.cur.peer.name, [
        ['fa-user', 'View profile', 'chPeerProfile()', ''],
        ['fa-xmark', 'Clear history', 'chClearHistory()', ''],
        ['fa-user-secret', blocked ? 'Unblock user' : 'Block user', 'chToggleBlock()', 'red'],
        ['fa-flag', 'Report', 'chReport()', 'red']
    ]);
};
window.chClearHistory = () => {
    if (!CH.cur || !confirm('Clear this chat from your screen? (the other person keeps their copy)')) return;
    const last = CH.msgs.reduce((m, x) => Math.max(m, x.id || 0), 0); localStorage.setItem('chClr_' + CH.cur.id, String(last)); CH.msgs = []; chDrawMsgs(true); chToast('History cleared');
};
// iOS action sheet inside the chat screen
window.chSheet = (title, items) => {
    let o = document.getElementById('chAct');
    if (!o) { o = document.createElement('div'); o.id = 'chAct'; o.className = 'ch-find-bg'; o.onclick = (e) => { if (e.target === o) chSheetClose(); }; document.getElementById('chatApp').appendChild(o); }
    o.innerHTML = `<div class="ch-act-box"><div class="ch-act-g"><div class="ch-act-t">${chEsc(title)}</div>${items.map(i => `<button class="${i[3]}" onclick="chSheetClose();${i[2]}"><i class="fas ${i[0]}"></i>${i[1]}</button>`).join('')}</div><div class="ch-act-g"><button onclick="chSheetClose()"><b>Cancel</b></button></div></div>`;
    requestAnimationFrame(() => { o.classList.add('on'); chNav(); });
};
window.chSheetClose = () => { const o = document.getElementById('chAct'); if (o) o.classList.remove('on'); setTimeout(chNav, 0); };
window.chToggleBlock = async () => {
    const on = !CH.cur.blocked; const j = await chApi('block', { peer: CH.cur.peer.id, on });
    if (j.error) return chToast(j.error); CH.cur.blocked = on; chBlockedUi(); chToast(on ? 'User blocked' : 'User unblocked');
};
window.chReport = chReport;
async function chReport() { const j = await chApi('report', { thread: CH.cur.id }); chToast(j.error || 'Reported. Thank you.'); }

// ---------- realtime ----------
async function chPoll() {
    if (CH.polling) return; CH.polling = true; let fails = 0;
    while (CH.open) {
        CH.ctl = new AbortController(); const to = setTimeout(() => CH.ctl.abort(), 35000);
        try {
            const r = await fetch('/api/chat/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tgAuth(), cursor: CH.cursor }), signal: CH.ctl.signal });
            clearTimeout(to);
            if (r.status === 403) { CH.polling = false; return; }
            const j = await r.json(); fails = 0;
            if (typeof j.cursor === 'number') CH.cursor = j.cursor;
            (j.events || []).forEach(chEvent);
        } catch (e) { clearTimeout(to); if (!CH.open) break; fails++; await new Promise(r => setTimeout(r, Math.min(15000, 1500 * fails))); }
    }
    CH.polling = false;
}
function chEvent(ev) {
    if (ev.t === 'reset') { chLoadThreads(); if (CH.view === 'conv' && CH.cur) chEnterConv(CH.cur); if (CH.view === 'rnd') chRndSync(); return; }
    if (ev.t === 'msg') {
        const th = CH.threads.find(x => x.id === ev.thread);
        if (CH.view === 'conv' && CH.cur && CH.cur.id === ev.thread) {
            CH.msgs.push(ev.msg); chDrawMsgs(true); chHaptic('light'); chApi('read', { thread: ev.thread });
        } else chHaptic('medium');
        if (th) { th.last = ev.msg.body; th.mine = false; th.at = ev.msg.at; if (!(CH.view === 'conv' && CH.cur && CH.cur.id === ev.thread)) th.unread = (th.unread || 0) + 1; CH.threads.sort((a, b) => new Date(b.at) - new Date(a.at)); if (CH.view === 'list') chDrawThreads(); }
        else chLoadThreads();
        CH.unread = CH.threads.filter(x => x.unread > 0).length; chBadge();
    } else if (ev.t === 'react') {
        const m = CH.msgs.find(x => x.id === ev.id); if (m && CH.cur && CH.cur.id === ev.thread) { m.reacts = ev.reacts; chDrawMsgs(false); }
    } else if (ev.t === 'typing') {
        if (CH.view === 'conv' && CH.cur && CH.cur.id === ev.thread) { const e = document.getElementById('chTyping'); if (e) { e.textContent = 'typing…'; clearTimeout(window.__chTy); window.__chTy = setTimeout(() => { e.textContent = ''; }, 4000); } }
    } else if (ev.t === 'edit') {
        const m = CH.msgs.find(x => x.id === ev.id); if (m && CH.cur && CH.cur.id === ev.thread) { m.body = ev.body; m.edited = true; chDrawMsgs(false); }
    } else if (ev.t === 'del') {
        const m = CH.msgs.find(x => x.id === ev.id); if (m && CH.cur && CH.cur.id === ev.thread) { m.body = ''; m.deleted = true; chDrawMsgs(false); }
    } else if (ev.t === 'read') {
        if (CH.view === 'conv' && CH.cur && CH.cur.id === ev.thread) { CH.peerRead = true; CH.pu = 0; chDrawMsgs(false); }
    } else if (ev.t === 'sent') {
        if (CH.view === 'conv' && CH.cur && CH.cur.id === ev.thread && !CH.msgs.some(m => m.cid === ev.cid || (m.id && m.id === ev.msg.id))) { CH.msgs.push(ev.msg); chDrawMsgs(true); }
    } else if (ev.t === 'r_match') chRndMatched(ev.session);
    else if (ev.t === 'r_msg') { if (CH.view === 'rnd' && CH.rnd.state === 'chatting') { CH.rnd.msgs.push(ev.msg); chRndDraw(); chHaptic('light'); } }
    else if (ev.t === 'r_end') { if (ev.why !== 'friends' && CH.view === 'rnd' && CH.rnd.state === 'chatting') { CH.rnd.state = 'ended'; CH.rnd.why = ev.why; chRndRender(); chHaptic('medium'); } }
    else if (ev.t === 'r_friendreq') { if (CH.rnd.s) { CH.rnd.s.friend.them = true; chRndRender(); chHaptic('medium'); } }
    else if (ev.t === 'r_friends') { CH.rnd.state = 'friends'; CH.rnd.peer = ev.peer; CH.rnd.thread = ev.thread; chRndRender(); chHaptic('heavy'); }
}

// ---------- Random Chat ----------
window.chOpenRandom = () => {
    if (CH.cfg && CH.cfg.random === false) return chToast('Random Chat is turned off right now.');
    chHaptic(); CH.view = 'rnd'; CH.rnd = { state: 'idle', s: null, msgs: [] }; chShow('chRnd', true); chRndRender();
};
async function chRndSync() { const j = await chApi('random/state'); if (j.session) chRndMatched(j.session); else if (j.state === 'idle' && CH.rnd.state !== 'ended' && CH.rnd.state !== 'friends') { CH.rnd.state = 'idle'; chRndRender(); } }
window.chRndStart = async () => {
    chHaptic('medium'); CH.rnd = { state: 'searching', s: null, msgs: [] }; chRndRender();
    const j = await chApi('random/join');
    if (j.error) { CH.rnd.state = 'idle'; chRndRender(); return chToast(j.error); }
    if (j.session) chRndMatched(j.session);
};
function chRndMatched(s) { CH.rnd = { state: 'chatting', s, msgs: s.msgs || [] }; chHaptic('heavy'); chRndRender(); }
window.chRndNext = async () => { await chApi('random/leave'); chRndStart(); };
window.chRndStop = async () => { await chApi('random/leave'); CH.rnd = { state: 'idle', s: null, msgs: [] }; chRndRender(); };
window.chRndFriend = async () => {
    const j = await chApi('random/friend'); if (j.error) return chToast(j.error);
    if (j.state === 'requested') { CH.rnd.s.friend.me = true; chRndRender(); chToast('Friend request sent. If they accept, you can chat privately.'); }
    else if (j.state === 'friends') { CH.rnd.state = 'friends'; CH.rnd.peer = j.peer; CH.rnd.thread = j.thread; chRndRender(); }
};
window.chRndMenu = () => {
    if (CH.rnd.state !== 'chatting') return;
    tg.showPopup({ title: 'Random Chat', message: 'Report is anonymous and ends this chat.', buttons: [{ id: 'rep', type: 'destructive', text: 'Report & block' }, { type: 'cancel' }] }, async (id) => {
        if (id !== 'rep') return; await chApi('random/report'); CH.rnd.state = 'ended'; CH.rnd.why = 'reported'; chRndRender(); chToast('Reported. They will not be matched with you again.');
    });
};
window.chRndSend = (e) => {
    e.preventDefault();
    const inp = document.getElementById('chrInp'), body = inp.value.trim(); if (!body || CH.rnd.state !== 'chatting') return false;
    inp.value = ''; chGrow(inp); chHaptic('light');
    const m = { mine: true, body, at: new Date().toISOString() }; CH.rnd.msgs.push(m); chRndDraw();
    chApi('random/send', { body }).then(j => { if (j.error) { CH.rnd.msgs = CH.rnd.msgs.filter(x => x !== m); chRndDraw(); chToast(j.error); } });
    return false;
};
function chRndDraw() {
    const el = document.getElementById('chrMsgs'); if (!el) return;
    el.innerHTML = `<div class="ch-sys">You are chatting with <b>${chEsc(CH.rnd.s.nick)}</b>. Be kind. No sharing of personal info.</div>` + CH.rnd.msgs.map((m, i, a) => chMsgHtml({ ...m, id: 0 }, i, a, -1)).join('');
    el.scrollTop = el.scrollHeight;
}
function chRndRender() {
    const b = document.getElementById('chrBody'), bar = document.getElementById('chrBar'), r = CH.rnd, st = r.state;
    document.getElementById('chrMenu').style.visibility = st === 'chatting' ? 'visible' : 'hidden';
    bar.classList.toggle('hidden', st !== 'chatting');
    document.getElementById('chrTitle').textContent = st === 'chatting' ? r.s.nick : 'Chat Stranger';
    if (st === 'idle') {
        b.innerHTML = `<div class="ch-intro"><div class="ch-orb"><i class="fas fa-user-secret"></i></div><h2>Meet someone new</h2><p>You will be matched with a random SnapPages user. Both of you stay anonymous until you both choose to become friends.</p>
          <ul><li>Messages are not saved</li><li>Report anyone who is rude</li><li>Never share personal details</li></ul><button class="ch-cta" onclick="chRndStart()">Start chatting</button></div>`;
    } else if (st === 'searching') {
        b.innerHTML = `<div class="ch-intro"><div class="ch-radar"><i></i><i></i><i></i><span class="ch-orb"><i class="fas fa-user-secret"></i></span></div><h2>Finding someone…</h2><p>Stay on this screen. We will connect you as soon as someone joins.</p><button class="ch-cta ghost" onclick="chRndStop()">Cancel</button></div>`;
    } else if (st === 'chatting') {
        const s = r.s, fr = s.friend;
        b.innerHTML = `<div class="ch-rtools"><span class="ch-rav" style="background:${RCOL[s.color % 8]}">${chEsc(s.nick.slice(0, 1))}</span><div class="ch-rinfo"><b>${chEsc(s.nick)}</b><small>Anonymous stranger</small></div>
          <button class="ch-pill" onclick="chRndFriend()" ${fr.me ? 'disabled' : ''}><i class="fas fa-user-plus"></i> ${fr.me ? 'Requested' : fr.them ? 'Accept friend' : 'Add friend'}</button>
          <button class="ch-pill dark" onclick="chRndNext()"><i class="fas fa-arrows-rotate"></i> Next</button></div>
          <div id="chrMsgs" class="ch-scroll ch-msgs"></div>`;
        chRndDraw();
    } else if (st === 'ended') {
        const why = { reported: 'You reported this user.', idle: 'The chat ended due to inactivity.', offline: 'The stranger disconnected.' }[r.why] || 'The stranger left the chat.';
        b.innerHTML = `<div class="ch-intro"><div class="ch-orb dim"><i class="fas fa-user-slash"></i></div><h2>Chat ended</h2><p>${why}</p><button class="ch-cta" onclick="chRndStart()">Find someone new</button><button class="ch-cta ghost" onclick="chBack()">Back to chats</button></div>`;
    } else if (st === 'friends') {
        const p = r.peer || { name: 'Friend' };
        b.innerHTML = `<div class="ch-intro"><img class="ch-ava huge" src="${chEsc(chAva(p))}" alt=""><h2>You are now friends 🎉</h2><p>${chEsc(p.name)}${p.username ? ' (@' + chEsc(p.username) + ')' : ''} accepted. You can chat privately now.</p><button class="ch-cta" onclick="chRndToDm()">Open chat</button></div>`;
    }
}
window.chRndToDm = () => { const p = CH.rnd.peer; CH.rnd = { state: 'idle', s: null, msgs: [] }; chShow('chRnd', false); CH.view = 'list'; if (p) chOpenPeer(p.id); };

// ---------- Find Friend: bottom popup with the 50 most recently active people + search ----------
const chAgo = (d) => { if (!d) return ''; const days = Math.floor((Date.now() - new Date(d + 'T00:00:00Z')) / 86400000); return days <= 0 ? 'active today' : days === 1 ? 'active yesterday' : `active ${days} days ago`; };
let chFindT = null;
window.chFindFriend = () => {
    let o = document.getElementById('chFind');
    if (!o) {
        o = document.createElement('div'); o.id = 'chFind'; o.className = 'ch-find-bg';
        o.innerHTML = `<div class="ch-find-box"><div class="ch-grab"></div><div class="ch-find-head"><b>Find Friend</b><button class="ch-ib" onclick="chFindClose()" aria-label="Close"><i class="fas fa-xmark"></i></button></div>
          <div class="ch-find-s"><i class="fas fa-search"></i><input id="chFindQ" placeholder="Search people" oninput="chFindType(this.value)" autocomplete="off"></div><div id="chFindList" class="ch-find-list"></div></div>`;
        o.onclick = (e) => { if (e.target === o) chFindClose(); };
        document.getElementById('chatApp').appendChild(o);
    }
    requestAnimationFrame(() => { o.classList.add('on'); chNav(); });
    document.getElementById('chFindQ').value = ''; chFindLoad('');
};
window.chFindClose = () => { const o = document.getElementById('chFind'); if (o) o.classList.remove('on'); chNav(); };
window.chFindType = (v) => { clearTimeout(chFindT); chFindT = setTimeout(() => chFindLoad(v.trim()), 300); };
async function chFindLoad(q) {
    const el = document.getElementById('chFindList'); el.innerHTML = '<div class="ch-load"><i class="fas fa-spinner fa-spin"></i></div>';
    const j = await chApi('people', { q });
    if (j.error) { el.innerHTML = `<div class="ch-empty"><p>${chEsc(j.error)}</p></div>`; return; }
    el.innerHTML = (j.users || []).length ? j.users.map(u => `<button class="ch-row" onclick="chFindPick('${u.id}')"><img class="ch-ava" loading="lazy" src="${chEsc(chAva(u))}" onerror="this.src='https://ui-avatars.com/api/?name=U'" alt=""><span class="ch-rt"><span class="ch-r1"><b>${chName(u)}</b></span><span class="ch-prev">${u.username ? '@' + chEsc(u.username) + ' · ' : ''}${chAgo(u.last)}</span></span></button>`).join('') : '<div class="ch-empty"><p>No one found</p></div>';
}
window.chFindPick = (id) => { chFindClose(); openChat({ peer: String(id) }); };
// tapping another tab in the bottom menu leaves Chats
(function () { const o = window.switchTab; if (o) window.switchTab = function () { if (CH.open) closeChat(); return o.apply(this, arguments); }; })();

// ---------- emoji picker (standard + Premium custom emoji packs) ----------
const CH_EMO = { '😀': '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 🤗 🤔 🤭 😐 😏 😒 🙄 😬 😌 😔 😴 🤤 😷 🤒 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 😕 😟 🙁 😮 😲 🥺 😢 😭 😱 😖 😞 😤 😡 🤬 😈 💀 💩 🤡 👻 👽 🤖',
  '👍': '👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ✋ 🤚 👋 👏 🙌 🤝 🙏 💪 🫶 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❤️‍🔥 💕 💞 💓 💗 💖 💘 💯 💥 💫 ✨ 🔥 ⭐ 🌟 🎉 🎊 🎁 🏆 👑',
  '🐶': '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦅 🦉 🦇 🐺 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🐬 🐳 🦈 🌸 🌹 🌻 🌈 ☀️ 🌙 ⭐ ⚡ ❄️ 🌊',
  '🍕': '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥑 🍅 🥕 🌽 🍔 🍟 🍕 🌭 🥪 🌮 🍜 🍣 🍩 🍪 🎂 🍰 🍫 🍬 🍭 ☕ 🍵 🥤 🍺 🍷',
  '⚽': '⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🥊 🎮 🎯 🎲 🎸 🎹 🎧 🎤 🎬 📷 📱 💻 ⌚ 💡 🔑 🔒 💰 💎 🚗 🚕 🚀 ✈️ 🏠 ⏰ 📌 📎 ✏️ 📚 ✅ ❌ ❗ ❓ ➕ ➖' };
let chEmoTab = '😀', chPacks = null;
window.chEmoToggle = () => {
    const el = document.getElementById('chEmo'); const on = !el.classList.contains('on'); el.classList.toggle('on', on); chHaptic('light');
    if (on) chEmoDraw();
};
function chEmoDraw() {
    const el = document.getElementById('chEmo'), tabs = Object.keys(CH_EMO);
    const tabHtml = tabs.map(t => `<button class="${t === chEmoTab ? 'on' : ''}" onclick="chEmoTabSet('${t}')">${t}</button>`).join('') + `<button class="${chEmoTab === 'prem' ? 'on' : ''}" onclick="chEmoTabSet('prem')"><i class="fas fa-crown" style="color:#a855f7"></i></button>`;
    let body = '';
    if (chEmoTab === 'prem') {
        if (!chPacks) { body = '<div class="ch-load"><i class="fas fa-spinner fa-spin"></i></div>'; chApi('emojiPacks').then(j => { chPacks = j.error ? { packs: [], premium: false } : j; chEmoDraw(); }); }
        else if (!chPacks.premium) body = '<div class="ch-emo-msg"><b>👑 Premium emoji</b><small>Animated emoji for Premium members</small><button class="ch-find" onclick="chEmoToggle();openPremium()">Get Premium</button></div>';
        else if (!chPacks.packs.length) body = '<div class="ch-emo-msg"><small>No premium emoji packs added yet.</small></div>';
        else body = chPacks.packs.map(p => `<div class="ch-emo-h">${chEsc(p.title)}</div><div class="ch-emo-g">${p.items.map(x => `<button onclick="chSendCE('${x.id}')"><img class="ce" src="/api/customEmoji/${x.id}" alt="${chEsc(x.e)}" loading="lazy" decoding="async"></button>`).join('')}</div>`).join('');
    } else body = `<div class="ch-emo-g">${CH_EMO[chEmoTab].split(' ').map(e => `<button onclick="chEmoAdd('${e}')">${e}</button>`).join('')}</div>`;
    el.innerHTML = `<div class="ch-emo-tabs">${tabHtml}</div><div class="ch-emo-body">${body}</div>`;
}
window.chEmoTabSet = (t) => { chEmoTab = t; chEmoDraw(); chHaptic('light'); };
window.chEmoAdd = (e) => { const i = document.getElementById('chInp'); const a = i.selectionStart || i.value.length; i.value = i.value.slice(0, a) + e + i.value.slice(i.selectionEnd || a); i.selectionStart = i.selectionEnd = a + e.length; chGrow(i); };
window.chSendCE = (id) => { const i = document.getElementById('chInp'), keep = i.value; i.value = `[[ce:${id}]]`; chSend({ preventDefault() {} }); i.value = keep; chGrow(i); };

// ---- Forward a post / short into a chat ----
window.chFwOpen = async (k, id) => {
    closeChat();
    if (k === 'video') return openShortById(id);
    try { if (window.switchTab) switchTab('home'); const post = await (await fetch('/api/getPostById', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId: id }) })).json();
        if (post && post.id) { const feed = document.getElementById('feed'); if (!feed.querySelector(`[data-shared-post="${post.id}"]`)) feed.insertAdjacentHTML('afterbegin', renderSharedPostWrapper(post)); feed.firstElementChild.scrollIntoView({ behavior: 'smooth' }); } } catch (e) {}
};
window.chForwardPick = async (k, id) => {
    try { closeSheet('legalModalBg', 'legalSheet'); } catch (e) {}
    const j = await chApi('threads', {});
    const list = (j.threads || []);
    let o = document.getElementById('fwPick');
    if (!o) { o = document.createElement('div'); o.id = 'fwPick'; o.className = 'fw-bg'; o.onclick = (e) => { if (e.target === o) o.classList.remove('on'); }; document.body.appendChild(o); }
    o.innerHTML = `<div class="fw-box"><div class="fw-t">Send to</div>${list.length ? list.map(t => `<button class="fw-row" onclick="chForwardSend(${t.id},'${k}','${id}')"><img class="ch-ava" src="${chEsc(chAva(t.peer))}" alt=""><b>${chName(t.peer)}</b></button>`).join('') : '<p class="fw-e">No chats yet. Open Chats and message someone first.</p>'}</div>`;
    requestAnimationFrame(() => o.classList.add('on'));
};
window.chForwardSend = async (thread, k, id) => {
    const o = document.getElementById('fwPick'); if (o) o.classList.remove('on');
    const r = await chApi('send', { thread, fw: { k, id } });
    if (window.sxToast) sxToast(r && r.ok ? 'Sent to chat' : ((r && r.error) || 'Could not send'));
};

// ---- message menu: long-press (or right-click) a bubble -> Reply / Copy / Edit / Delete ----
(function () {
    let tm = null, sx = 0, sy = 0;
    const find = (t) => { const b = t.closest && t.closest('#chMsgs .ch-b[data-id]'); return b && b.dataset.id ? b : null; };
    const open = (b) => {
        const m = CH.msgs.find(x => String(x.id) === b.dataset.id); if (!m || m.deleted || m.pending) return;
        chHaptic('medium');
        const items = [['fa-reply', 'Reply', `chReplyTo(${m.id})`, ''], ['fa-copy', 'Copy', `chCopyMsg(${m.id})`, '']];
        if (m.mine && !/^\[\[fw:/.test(m.body)) items.push(['fa-pen', 'Edit', `chEditMsg(${m.id})`, '']);
        if (m.mine) items.push(['fa-trash-alt', 'Delete', `chDelMsg(${m.id})`, 'red']);
        chSheet('Message', items);
        const tt = document.querySelector('#chAct .ch-act-t'); if (tt) tt.insertAdjacentHTML('afterend', `<div class="ch-rx">${['\u2764\uFE0F','\uD83D\uDC4D','\uD83D\uDE02','\uD83D\uDE2E','\uD83D\uDE22','\uD83D\uDD25'].map(e => `<button onclick="chSheetClose();chReact(${m.id},'${e}')">${e}</button>`).join('')}</div>`);
    };
    document.addEventListener('touchstart', (e) => { const b = find(e.target); if (!b) return; const p = e.touches[0]; sx = p.clientX; sy = p.clientY; clearTimeout(tm); tm = setTimeout(() => open(b), 450); }, { passive: true });
    document.addEventListener('touchmove', (e) => { const p = e.touches[0]; if (Math.abs(p.clientX - sx) > 8 || Math.abs(p.clientY - sy) > 8) clearTimeout(tm); }, { passive: true });
    ['touchend', 'touchcancel'].forEach(n => document.addEventListener(n, () => clearTimeout(tm), { passive: true }));
    document.addEventListener('contextmenu', (e) => { const b = find(e.target); if (b) { e.preventDefault(); open(b); } });
})();
window.chCancelCtx = () => { CH.replyTo = null; CH.editing = null; const r = document.getElementById('chCtx'); if (r) r.remove(); };
const chCtxBar = (icon, title, text) => {
    const old = document.getElementById('chCtx'); if (old) old.remove();
    const bar = document.getElementById('chBar'); if (!bar) return;
    const d = document.createElement('div'); d.id = 'chCtx'; d.className = 'ch-ctx';
    d.innerHTML = `<i class="fas ${icon}"></i><span><b>${chEsc(title)}</b><small>${chEsc(chPlain(text).slice(0, 80))}</small></span><button type="button" onclick="chCancelCtx();document.getElementById('chInp').value=''" aria-label="Cancel"><i class="fas fa-xmark"></i></button>`;
    bar.parentNode.insertBefore(d, bar);
    document.getElementById('chInp').focus();
};
window.chReplyTo = (id) => { const m = CH.msgs.find(x => x.id === id); if (!m) return; chCancelCtx(); CH.replyTo = { id, mine: m.mine, body: m.body }; chCtxBar('fa-reply', 'Reply to ' + (m.mine ? 'yourself' : CH.cur.peer.name), m.body); };
window.chEditMsg = (id) => { const m = CH.msgs.find(x => x.id === id); if (!m) return; chCancelCtx(); CH.editing = id; chCtxBar('fa-pen', 'Edit message', m.body); const i = document.getElementById('chInp'); i.value = m.body; chGrow(i); };
window.chCopyMsg = (id) => { const m = CH.msgs.find(x => x.id === id); if (!m) return; const t = chPlain(m.body); try { navigator.clipboard.writeText(t); chToast('Copied'); } catch (e) { chToast('Could not copy'); } };
window.chDelMsg = async (id) => {
    if (!confirm('Delete this message for everyone?')) return;
    const m = CH.msgs.find(x => x.id === id); if (!m) return; m.body = ''; m.deleted = true; chDrawMsgs(false);
    const j = await chApi('delete', { thread: CH.cur.id, id }); if (j.error) chToast(j.error);
};
window.chJump = (id) => { const e = document.querySelector(`#chMsgs .ch-b[data-id="${id}"]`); if (e) { e.scrollIntoView({ behavior: 'smooth', block: 'center' }); e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1200); } };

window.chReact = async (id, emoji) => {
    const m = CH.msgs.find(x => x.id === id); if (!m) return;
    const r = { ...(m.reacts || {}) }; if (r.mine === emoji) delete r.mine; else r.mine = emoji; m.reacts = r; chDrawMsgs(false); chHaptic('light');
    const j = await chApi('react', { thread: CH.cur.id, id, emoji }); if (j.error) chToast(j.error);
};
// typing indicator (throttled)
document.addEventListener('input', (e) => {
    if (!e.target || e.target.id !== 'chInp' || !CH.cur) return;
    const n = Date.now(); if (n - (window.__chTyAt || 0) < 3000) return; window.__chTyAt = n; chApi('typing', { thread: CH.cur.id });
});
// long-press a chat in the list: Pin / Mute
(function () {
    let tm = null, sx = 0, sy = 0, fired = false;
    const row = (t) => t.closest && t.closest('#chListBody .ch-row[data-tid]');
    const openMenu = (r) => {
        const th = CH.threads.find(x => String(x.id) === r.dataset.tid); if (!th) return; fired = true; chHaptic('medium');
        chSheet(th.peer.name, [[th.pinned ? 'fa-thumbtack' : 'fa-thumbtack', th.pinned ? 'Unpin chat' : 'Pin chat', `chTogglePref(${th.id},'pin')`, ''], [th.muted ? 'fa-bell' : 'fa-bell-slash', th.muted ? 'Unmute' : 'Mute notifications', `chTogglePref(${th.id},'mute')`, '']]);
    };
    document.addEventListener('touchstart', (e) => { const r = row(e.target); if (!r) return; fired = false; const p = e.touches[0]; sx = p.clientX; sy = p.clientY; clearTimeout(tm); tm = setTimeout(() => openMenu(r), 500); }, { passive: true });
    document.addEventListener('touchmove', (e) => { const p = e.touches[0]; if (Math.abs(p.clientX - sx) > 8 || Math.abs(p.clientY - sy) > 8) clearTimeout(tm); }, { passive: true });
    ['touchend', 'touchcancel'].forEach(n => document.addEventListener(n, () => clearTimeout(tm), { passive: true }));
    document.addEventListener('click', (e) => { if (fired && row(e.target)) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
    document.addEventListener('contextmenu', (e) => { const r = row(e.target); if (r) { e.preventDefault(); openMenu(r); } });
})();
window.chTogglePref = async (id, k) => {
    const th = CH.threads.find(x => x.id === id); if (!th) return;
    if (k === 'pin') th.pinned = !th.pinned; else th.muted = !th.muted; chDrawThreads();
    const j = await chApi('pref', k === 'pin' ? { thread: id, pin: th.pinned } : { thread: id, mute: th.muted }); if (j.error) chToast(j.error);
};
