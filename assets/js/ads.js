// ================= Mini Ads =================
// One controller for the whole app. Auto ads (interstitials) are configured in the Mini Ads panel.
(function () {
    const meta = document.querySelector('meta[name="mads-bot"]');
    let botId = meta ? meta.content : '';
    let ad = null;
    const start = () => { try { if (!ad && window.MiniAds && /^\d+$/.test(botId)) { ad = window.MiniAds.init({ blockId: 'mb-26fd14a513', botId }); window.snapAds = ad; } } catch (e) { console.warn('MiniAds init failed', e); } };
    let madsOff = false;
    // Admin can switch Mini Ads off (Admin → Stars → Mini Ads): then the SDK is never started
    const go = () => { if (madsOff) return; if (/^\d+$/.test(botId)) start(); else fetch('/api/botId').then(r => r.json()).then(d => { botId = String(d.id || ''); start(); }).catch(() => {}); };   // static hosting (Cloudflare Pages): ask the backend
    fetch('/api/appStatus').then(r => r.json()).then(s => { if (s && s.miniAds === false) { madsOff = true; window.MADS_OFF = true; document.querySelectorAll('.sx-adbtn').forEach(b => b.classList.add('hidden')); } }).catch(() => {}).then(go);

    // Interstitial at a natural break; never blocks the app
    window.adBreak = () => { if (ad && !(window.currentUser && currentUser.is_premium)) ad.show({ type: 'interstitial' }).catch(() => {}); };

    // Rewarded: "Watch ad & get Stars". The server credits the Stars (/mads-reward), we only refresh the balance.
    let busy = false;
    window.watchAdReward = async (btn) => {
        if (busy) return;
        if (window.MADS_OFF) return tg.showAlert('Ads are turned off right now.');
        if (!ad) return tg.showAlert('Ads are available inside Telegram.');
        busy = true; if (btn) btn.disabled = true;
        try {
            const r = await ad.show();
            if (r && r.done === true) {
                try { tg.HapticFeedback.notificationOccurred('success'); } catch (e) {}
                if (window.sxToast) sxToast('Thanks! Your reward is on its way ⭐');
                [3000, 8000].forEach(ms => setTimeout(() => { if (window.sxRefresh) sxRefresh(); }, ms));
            }
        } catch (e) {
            const st = e && e.state;
            tg.showAlert(st === 'no_fill' ? 'No ad available right now. Try again later.' : st === 'busy' ? 'An ad is already showing.' : 'Could not show the ad' + (e && e.description ? ' (' + e.description + ')' : '.'));
        } finally { busy = false; if (btn) btn.disabled = false; }
    };
})();
