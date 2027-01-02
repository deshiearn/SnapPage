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
        if (IN_TG || window.__wl) return;
        window.__wl = true;
        try {
            const st = await (await fetch('/api/tgLoginStart', { method: 'POST' })).json();
            if (!st.code) { window.__wl = false; return alert(st.error || 'Login is unavailable right now.'); }
            window.open(`https://t.me/${st.bot}?start=wl_${st.code}`, '_blank');
            if (window.sxToast) sxToast('Telegram opened. Tap Start, then Confirm Login.');
            const t0 = Date.now();
            const tick = async () => {
                if (Date.now() - t0 > 5 * 60000) { window.__wl = false; return alert('Login timed out. Please try again.'); }
                try {
                    const d = await (await fetch('/api/tgLoginPoll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: st.code }) })).json();
                    if (d.status === 'ok' && d.token) { try { localStorage.setItem(KEY, d.token); } catch (e) {} return location.reload(); }
                    if (d.status === 'expired') { window.__wl = false; return alert('Login request expired. Please try again.'); }
                } catch (e) {}
                setTimeout(tick, 2000);
            };
            setTimeout(tick, 2500);
        } catch (e) { window.__wl = false; alert('Login failed. Check your connection.'); }
    };
    window.logoutWeb = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
    window.openInTelegram = () => { window.location.href = 'https://t.me/SnapPagesBot/app'; };
})();
