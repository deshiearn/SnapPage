'use strict';
// ================= SnapPages Premium (plans · Stars · BSC USDT · status) =================
(function () {
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const post = async (url, body) => {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tgAuth(), ...body }) });
        let j = {}; try { j = await r.json(); } catch (e) {}
        if (r.status === 404 || r.status === 502) j.error = 'The server is being updated. Please try again in a minute.';
        return { ok: r.ok, ...j };
    };
    const fmtD = (d) => new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    let info = null, plan = 3;
    const perks = [
        ['fa-circle-check', 'Verified badge on your profile'],
        ['fa-rectangle-ad', 'No ads anywhere'],
        ['fa-gem', 'Top perks: 8 photos per post, 8 stories, exclusive reactions'],
        ['fa-star', 'Create Pages & Blogs (coming soon)']
    ];
    function render() {
        const el = document.getElementById('legalBody'); if (!el || !info) return;
        const act = info.until ? `<div class="pm-on"><i class="fas fa-crown"></i> Premium active until <b>${fmtD(info.until)}</b></div>` : '';
        const plans = info.plans.map(p => `<button class="pm-plan ${p.months === plan ? 'sel' : ''}" onclick="pmPick(${p.months})"><b>${p.months === 12 ? '12 months' : p.months + (p.months === 1 ? ' month' : ' months')}</b><span>$${p.usd}</span><small>${p.stars} ⭐</small></button>`).join('');
        const cur = info.plans.find(p => p.months === plan) || info.plans[0];
        let pay = '';
        if (!info.on) pay = '<p class="pm-note">Premium sales are paused right now.</p>';
        else {
            pay = `<button class="ad-btn" style="width:100%" onclick="pmStars()"><i class="fas fa-star"></i> Pay ${cur.stars} Stars <small style="opacity:.8">(balance ${info.balance})</small></button>`;
            if (info.address) pay += `<div class="pm-bsc"><b>Or pay $${cur.usd} USDT (${esc(info.network)})</b>
                <div class="pm-addr"><code id="pmAddr">${esc(info.address)}</code><button onclick="pmCopy()" aria-label="Copy"><i class="fas fa-copy"></i></button></div>
                ${info.pending ? `<p class="pm-note">⏳ Payment under review (${esc(info.pending.txid.slice(0, 10))}…). We'll message you after approval.</p>` : `<input id="pmTx" class="pm-in" placeholder="Paste transaction hash (0x…)" autocomplete="off"><button class="ad-btn" style="width:100%;background:#16a34a" onclick="pmSubmit()">I have paid — submit</button>`}</div>`;
        }
        el.innerHTML = act + `<p style="margin:6px 0 10px">Get the full SnapPages experience:</p>` + perks.map(r => `<div class="perk-row on"><span class="perk-ic"><i class="fas ${r[0]}"></i></span><span class="perk-t">${r[1]}</span></div>`).join('') +
            `<div class="pm-plans">${plans}</div>` + pay;
    }
    // App version row (Me tab): web build + server build
    const RELEASE = '2.0', build = () => (document.getElementById('appVersion') || {}).textContent || '';
    const mv = document.getElementById('meVer'); if (mv) mv.textContent = RELEASE;
    window.showAppVersion = async () => {
        let srv = '';
        try { const j = await (await fetch('/api/version', { cache: 'no-store' })).json(); srv = j.commit || ''; } catch (e) {}
        tg.showAlert(`SnapPages ${RELEASE}\nApp build: ${build().slice(0, 8) || '-'}\nServer build: ${srv || '-'}`);
    };
    window.openPremium = async () => {
        document.getElementById('legalTitle').textContent = 'SnapPages Premium';
        document.getElementById('legalBody').innerHTML = '<p class="rf-empty">Loading…</p>';
        openSheet('legalModalBg', 'legalSheet');
        const d = await post('/api/premium/info', {});
        if (!d.ok) { document.getElementById('legalBody').innerHTML = `<p>${esc(d.error || 'Open the app inside Telegram to buy Premium.')}</p>`; return; }
        info = d; render();
    };
    window.pmPick = (m) => { plan = m; render(); };
    window.pmCopy = () => { const t = document.getElementById('pmAddr'); if (!t) return; const v = t.textContent; if (navigator.clipboard) navigator.clipboard.writeText(v).then(() => tg.showAlert('Address copied'), () => {}); };
    window.pmStars = async () => {
        const d = await post('/api/premium/buyStars', { plan });
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        if (window.currentUser) { currentUser.is_premium = true; currentUser.is_verified = true; currentUser.premium_until = d.until; if (window.updateProfileUI) try { updateProfileUI(); } catch (e) {} }
        const el = document.getElementById('settingsProfileLevel'); if (el) el.innerText = '👑 Premium';
        info.until = d.until; info.balance = d.balance; render(); tg.showAlert('👑 Premium activated!');
    };
    window.pmSubmit = async () => {
        const tx = (document.getElementById('pmTx') || {}).value || '';
        const d = await post('/api/premium/submitBsc', { plan, txid: tx });
        if (!d.ok) return tg.showAlert(d.error || 'Failed');
        tg.showAlert('Submitted! We will verify and activate Premium soon.'); window.openPremium();
    };
})();
