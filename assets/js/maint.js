'use strict';
// ================= Maintenance mode: full-screen notice whenever the server says "503 + X-Maintenance" =================
(function () {
    let shown = false, timer = null;
    function show(msg, support) {
        const o = document.getElementById('maintenanceOverlay'); if (!o) return;
        const p = document.getElementById('mtMsg'); if (p && msg) p.textContent = msg;
        if (support) document.getElementById('mtSupport').href = support;
        else fetch('/api/appStatus').then(r => r.json()).then(j => { if (j && j.supportLink) document.getElementById('mtSupport').href = j.supportLink; }).catch(() => {});
        o.classList.remove('hidden'); shown = true;
        try { Telegram.WebApp.MainButton.hide(); } catch (e) {}
        if (!timer) timer = setInterval(async () => {          // come back automatically when maintenance ends
            try { const s = await (await origFetch('/api/status', { cache: 'no-store' })).json(); if (!s.maintenance) location.reload(); } catch (e) {}
        }, 20000);
    }
    const origFetch = window.fetch.bind(window);
    const mtFetch = async function () {
        // never hang forever: API calls give up after 25 s (60 s for uploads); long-polling chat is exempt
        const a = Array.prototype.slice.call(arguments), u0 = typeof a[0] === 'string' ? a[0] : (a[0] && a[0].url) || '';
        let tm = null;
        if (isApi(u0) && !/\/chat\/(poll|random\/state)/.test(u0) && !(a[1] && a[1].signal)) {
            const c = new AbortController(), post = a[1] && /post/i.test(a[1].method || '');
            tm = setTimeout(() => c.abort(), post ? 60000 : 25000); a[1] = Object.assign({}, a[1], { signal: c.signal });
        }
        let r;
        try { r = await origFetch.apply(null, a); }
        catch (e) { if (e && e.name === 'AbortError') throw new Error('Request timed out'); throw e; }
        finally { if (tm) clearTimeout(tm); }
        if (r.status === 503 && r.headers.get('X-Feature-Off')) { const k = r.headers.get('X-Feature-Off'); r.clone().json().then(j => window.showFeatureOff && showFeatureOff(k, j && j.message)).catch(() => {}); }
        if (r.status === 503 && r.headers.get('X-Maintenance')) { r.clone().json().then(j => show(j && j.message)).catch(() => show()); }
        return r;
    };
    window.showMaintenance = show;

    // ---- Server down (Render suspended / asleep / crashed): friendly screen + automatic return ----
    let fails = 0, firstFail = 0, down = false, pollTimer = null, base = '', tries = 0;
    const isApi = (u) => /\/api\//.test(u) && !/\/api\/(videoStream|tgImage|tgVideo|customEmoji|channelPhoto|badgeEmoji|founderEmoji)\b/.test(u);
    function markFail(u) {
        if (down) return;
        if (!firstFail || Date.now() - firstFail > 15000) { firstFail = Date.now(); fails = 0; }
        if (++fails < 2) return;                           // one hiccup is not an outage
        try { base = new URL(u, location.href).origin; } catch (e) { base = ''; }
        down = true; tries = 0;
        // The founder is never locked out: no full-screen block, just a small banner (display only, grants no access)
        try { const me = window.Telegram && Telegram.WebApp && Telegram.WebApp.initDataUnsafe && Telegram.WebApp.initDataUnsafe.user; if (me && String(me.id) === (window.FOUNDER_ID || '7767338426')) {
            const l = document.getElementById('appLoadingScreen'); if (l) l.classList.add('hidden');
            if (!document.getElementById('sdFounderBar')) { const b = document.createElement('div'); b.id = 'sdFounderBar'; b.textContent = 'Server is down – limited mode (founder)'; b.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 6px);left:50%;transform:translateX(-50%);z-index:9998;background:#ff3b30;color:#fff;font:700 12px sans-serif;padding:6px 12px;border-radius:99px;box-shadow:0 4px 14px rgba(0,0,0,.25)'; document.body.appendChild(b); }
            down = false; firstFail = 0; fails = 0; return; } } catch (e) {}
        const o = document.getElementById('serverDownOverlay'); if (!o) return;
        o.classList.remove('hidden');
        const l = document.getElementById('appLoadingScreen'); if (l) l.classList.add('hidden');
        try { Telegram.WebApp.MainButton.hide(); } catch (e) {}
        poll(); pollTimer = setInterval(poll, 5000);
    }
    async function poll() {
        const st = document.getElementById('sdStatus');
        try {
            const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
            const r = await origFetch(base + '/healthz?deep=1&_=' + Date.now(), { cache: 'no-store', signal: c.signal }); clearTimeout(t);
            if (r.ok && (await r.text()).trim() === 'ok') { if (st) st.textContent = 'Back online! Opening…'; clearInterval(pollTimer); setTimeout(() => { // never reload in a loop: after 3 reloads in 2 minutes just wait and retry later
                let n = 0; try { const a = JSON.parse(sessionStorage.getItem('sdReloads') || '[]').filter(t => Date.now() - t < 120000); n = a.length; a.push(Date.now()); sessionStorage.setItem('sdReloads', JSON.stringify(a)); } catch (e) {}
                if (n >= 3) { if (st) st.textContent = 'Server is unstable, retrying…'; pollTimer = setInterval(poll, 15000); return; }
                location.reload();
            }, 600); return; }
        } catch (e) { /* still down */ }
        tries++;
        if (tries >= 3 && window.sdDino) sdDino.show();     // after a few retries: something to play while waiting
        if (st) st.textContent = tries < 6 ? 'Reconnecting…' : 'Still trying… (attempt ' + tries + ')';
    }
    window.sdRetry = () => { const st = document.getElementById('sdStatus'); if (st) st.textContent = 'Checking…'; poll(); };
    window.fetch = async function (input) {
        const u = typeof input === 'string' ? input : (input && input.url) || '';
        let r;
        try { r = await mtFetch.apply(null, arguments); }
        catch (e) { if (isApi(u) && navigator.onLine !== false) markFail(u); throw e; }
        if (isApi(u) && [502, 503, 504, 521, 522, 523, 530].includes(r.status) && !r.headers.get('X-Maintenance') && !r.headers.get('X-Feature-Off')) markFail(u);
        else if (isApi(u) && r.ok && /text\/html/i.test(r.headers.get('content-type') || '')) markFail(u);   // a hosting 'suspended' page answered instead of our API
        else if (isApi(u) && r.ok) { fails = 0; }
        return r;
    };
})();
