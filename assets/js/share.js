'use strict';
// ================= Share sheet: Telegram · Web Browser · Copy link =================
(function () {
    const BOT = 'https://t.me/SnapPagesBot/app';
    const TEXT = { post: 'Check out this post on SnapPages!', video: 'Check out this Short on SnapPages!', profile: 'Follow me on SnapPages', page: 'Read this page on SnapPages', article: 'Read this article on SnapPages' };
    const tgLink = (k, id) => `${BOT}?startapp=${k}_${id}${refSuffix()}`;                    // opens the Mini App inside Telegram
    const webLink = (k, id) => `${location.origin}/?startapp=${k}_${id}${refSuffix()}`;       // opens the web version in any browser
    const copy = (text, msg) => {
        const done = () => { try { tg.HapticFeedback.notificationOccurred('success'); } catch (e) {} tg.showAlert(msg || 'Link copied!'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
        else fallbackCopy(text, done);
    };
    const close = () => { try { closeSheet('legalModalBg', 'legalSheet'); } catch (e) {} };
    window.shareVia = (how, k, id) => {
        close(); if (how === 'chat') return window.chForwardPick(k, id);
        try { trackShare(k, id); } catch (e) {}
        if (how === 'tg') {
            const u = `https://t.me/share/url?url=${encodeURIComponent(tgLink(k, id))}&text=${encodeURIComponent(TEXT[k] || 'SnapPages')}`;
            if (tg.openTelegramLink && window.IS_GUEST !== undefined && !(window.IS_GUEST || window.IS_WEB_LOGIN)) tg.openTelegramLink(u); else window.open(u, '_blank', 'noopener');
        } else if (how === 'web') {
            const url = webLink(k, id);
            if (navigator.share) navigator.share({ title: 'SnapPages', text: TEXT[k], url }).catch(() => {}); else copy(url, 'Web link copied!');
        } else {
            copy(window.IS_GUEST || window.IS_WEB_LOGIN ? webLink(k, id) : tgLink(k, id));
        }
    };
    window.openShare = (k, id) => {
        document.getElementById('legalTitle').textContent = 'Share';
        const row = (how, ic, color, t, sub) => `<button onclick="shareVia('${how}','${k}','${id}')" class="opt-item" style="width:100%"><span class="opt-icon" style="background:${color};color:#fff"><i class="fas ${ic}"></i></span><span>${t}<small>${sub}</small></span><i class="fas fa-chevron-right" style="margin-left:auto;opacity:.4"></i></button>`;
        document.getElementById('legalBody').innerHTML =
            ((k === 'post' || k === 'video') && window.chForwardPick && !window.IS_GUEST ? row('chat', 'fa-comment-dots', '#a855f7', 'Send in Chat', 'Forward to a SnapPages chat') : '') +
            row('tg', 'fa-paper-plane', '#0a84ff', 'Telegram', 'Send to a chat — opens in the Mini App') +
            row('web', 'fa-globe', '#16a34a', 'Web Browser', 'Link that opens in any browser') +
            row('copy', 'fa-link', '#6b7280', 'Copy link', 'Paste it anywhere');
        openSheet('legalModalBg', 'legalSheet');
    };
    window.sharePostDirectly = (id) => openShare('post', id);
    window.shareVideoDirectly = (id) => openShare('video', id);
    window.shareMyProfile = () => { if (window.currentUser) openShare('profile', currentUser.tg_id); };
    window.copyProfileLink = () => { if (window.currentProfile) openShare('profile', currentProfile.id); };
    window.copyContentLink = (k, id) => { try { closeSheet('optionsModalBg', 'optionsSheet'); } catch (e) {} setTimeout(() => openShare(k, id), 180); };
})();
