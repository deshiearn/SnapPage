'use strict';
// Browser mode: outside Telegram there is no initData, so visitors get a throw-away guest
// account (signed token from /api/guestInit, kept in localStorage) and a top banner nudging
// them to open the real Telegram Mini App. Inside Telegram none of this runs.
(function () {
    const tg = window.Telegram.WebApp;
    const IN_TG = !!(tg.initData && tg.initData.length);
    const KEY = 'snap_guest_token';
    let token = '';
    try { token = localStorage.getItem(KEY) || ''; } catch (e) {}

    const isWeb = () => token.startsWith('web.');
    window.IS_WEB_LOGIN = !IN_TG && isWeb();
    window.IS_GUEST = !IN_TG && !isWeb();
    window.tgAuth = () => (IN_TG ? tg.initData : token);

    window.ensureGuest = async () => {
        if (IN_TG || token) return;
        try {
            const r = await fetch('/api/guestInit', { method: 'POST' });
            const d = await r.json();
            if (d && d.token) { token = d.token; try { localStorage.setItem(KEY, token); } catch (e) {} }
        } catch (e) { /* offline: auth will fail and the app shows its fallback */ }
    };

    window.showGuestBanner = () => {
        if (IN_TG) return;
        const lr = document.getElementById('tgLoginRow'), lo = document.getElementById('tgLogoutRow');
        if (lr) lr.classList.toggle('hidden', isWeb()); if (lo) lo.classList.toggle('hidden', !isWeb());
        if (isWeb()) return;     // logged in with Telegram: no banner
        const bar = document.getElementById('guestBanner');
        if (!bar) return;
        bar.classList.remove('hidden');
        document.body.classList.add('has-guest-bar');
    };
    // "Login With Telegram" (browser): Telegram's popup → server verifies the signature → signed web token replaces the guest token
    window.loginWithTelegram = async () => {
        if (IN_TG) return;
        const run = async () => {
            let botId = ''; try { botId = String((await (await fetch('/api/botId')).json()).id || ''); } catch (e) {}
            if (!botId || !window.Telegram || !Telegram.Login) return alert('Telegram login is unavailable right now.');
            Telegram.Login.auth({ bot_id: botId, request_access: 'write' }, async (data) => {
                if (!data) return;
                try {
                    const r = await fetch('/api/tgLogin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
                    const d = await r.json();
                    if (!d.token) return alert(d.error || 'Login failed');
                    try { localStorage.setItem(KEY, d.token); } catch (e) {}
                    location.reload();
                } catch (e) { alert('Login failed. Check your connection.'); }
            });
        };
        if (window.Telegram && Telegram.Login) return run();
        const sc = document.createElement('script'); sc.src = 'https://telegram.org/js/telegram-login.js?3'; sc.onload = run; sc.onerror = () => alert('Could not load Telegram login.'); document.head.appendChild(sc);
    };
    window.logoutWeb = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
    window.openInTelegram = () => { window.location.href = 'https://t.me/SnapPagesBot/app'; };
})();
