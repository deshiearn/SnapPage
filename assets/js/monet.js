// ================= Monetization & Earn =================
const MN = { d: null };
const mnEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mnN = (n) => Number(n || 0).toLocaleString('en-US');
const mnConv = (stars, c) => {
    const out = [];
    if (c.stars_per_usd > 0) out.push(['USDT', stars / c.stars_per_usd, 2]);
    if (c.stars_per_ton > 0) out.push(['TON', stars / c.stars_per_ton, 3]);
    if (c.stars_per_gram > 0) out.push(['GRAM', stars / c.stars_per_gram, 2]);
    return out.map(([k, v, dp]) => `<span class="mn-chip"><b>${v.toFixed(dp)}</b> ${k}</span>`).join('');
};
const mnBar = (have, need) => `<div class="mn-bar"><i style="width:${Math.min(100, Math.round(have / Math.max(1, need) * 100))}%"></i></div>`;

window.openMonet = async () => {
    if (!isRealTgUser()) return sxNeedTelegram();
    openSheet('monetBg', 'monetSheet');
    const body = document.getElementById('monetBody');
    if (!MN.d) body.innerHTML = '<div class="mn-load"><div class="skeleton" style="height:130px;border-radius:18px"></div><div class="skeleton" style="height:90px;border-radius:18px;margin-top:12px"></div></div>';
    const d = await sxPost('/api/monet/status', {});
    if (d.error) { body.innerHTML = `<p class="mn-empty">${mnEsc(d.error)}</p>`; return; }
    MN.d = d; mnRender();
};

function mnRender() {
    const d = MN.d, body = document.getElementById('monetBody');
    if (!d.enabled) { body.innerHTML = '<p class="mn-empty">Monetization is paused right now.</p>'; return; }
    const c = d.conv, r = d.rates;
    const hero = `<div class="tgi-card mn-hero">
        <p class="mn-lbl">Available balance</p>
        <p class="mn-bal">${sxStar('sx-inl')}<span>${mnN(d.balance)}</span></p>
        <div class="mn-chips">${mnConv(d.balance, c)}</div>
        <div class="mn-actions"><button class="sx-cta" onclick="closeSheet('monetBg','monetSheet');setTimeout(openWallet,250)"><i class="fas fa-wallet"></i> Wallet &amp; Withdraw</button></div>
    </div>`;
    let main = '';
    if (d.revoked) main = `<div class="tgi-card mn-note bad"><i class="fas fa-ban"></i><p>Monetization was turned off for your account.</p></div>`;
    else if (!d.joined) {
        main = `<p class="tgi-head">Requirements</p><div class="tgi-card mn-req">${d.checks.map(k => `<div class="mn-rq ${k.ok ? 'ok' : ''}"><span class="mn-tick"><i class="fas ${k.ok ? 'fa-check' : 'fa-minus'}"></i></span><div><b>${mnEsc(k.label)}</b>${k.key === 'level' ? `<small>Level ${k.have} of ${k.need}</small>` : `<small>${mnN(k.have)} / ${mnN(k.need)}</small>`}${k.ok ? '' : mnBar(k.have, k.need)}</div></div>`).join('')}</div>
            <button class="mn-join ${d.eligible ? '' : 'off'}" onclick="mnJoin('')">${d.eligible ? 'Start earning' : 'Complete the requirements to unlock'}</button>`;
    } else {
        const s = d.stats;
        main = `<p class="tgi-head">Earnings</p>
            <div class="mn-grid3"><div class="tgi-card mn-stat"><b>${sxStar('sx-inl')}${mnN(d.today)}</b><small>Today</small></div><div class="tgi-card mn-stat"><b>${sxStar('sx-inl')}${mnN(d.week)}</b><small>7 days</small></div><div class="tgi-card mn-stat"><b>${sxStar('sx-inl')}${mnN(d.earned)}</b><small>Total (you)</small></div></div>
            <p class="tgi-head">Activity (monetized content)</p>
            <div class="mn-grid4"><div class="tgi-card mn-stat"><i class="fas fa-eye"></i><b>${mnN(s.views)}</b><small>Views</small></div><div class="tgi-card mn-stat"><i class="fas fa-heart"></i><b>${mnN(s.likes)}</b><small>Likes</small></div><div class="tgi-card mn-stat"><i class="fas fa-comment"></i><b>${mnN(s.comments)}</b><small>Comments</small></div><div class="tgi-card mn-stat"><i class="fas fa-share"></i><b>${mnN(s.shares)}</b><small>Shares</small></div></div>`;
    }
    const chs = d.channels.length ? `<p class="tgi-head">Channels</p><div class="tgi-card">${d.channels.map(h => {
        let act;
        if (h.active) act = `<span class="mn-pill ok">Earning</span>`;
        else if (h.revoked) act = `<span class="mn-pill bad">Off</span>`;
        else if (h.eligible) act = `<button class="mn-mini" onclick="mnJoin('${mnEsc(h.id)}')">Start</button>`;
        else act = `<span class="mn-pill">Locked</span>`;
        const sub = h.active ? `${sxStar('sx-inl')}${mnN(h.earned)} earned · 👁 ${mnN(h.stats.views)}` : `${mnN(h.members)}/${mnN(h.membersNeed)} subscribers · ${mnN(h.posts)}/${mnN(h.postsNeed)} posts`;
        return `<div class="mn-ch">${h.photo ? `<img src="${mnEsc(h.photo)}" loading="lazy">` : '<span class="mn-chph"><i class="fas fa-bullhorn"></i></span>'}<div><b>${mnEsc(h.name)}</b><small>${sub}</small></div>${act}</div>`;
    }).join('')}</div>` : '';
    const how = `<p class="tgi-head">How you earn</p><div class="tgi-card mn-how">
        <div><span><i class="fas fa-eye"></i> 1,000 views</span><b>${sxStar('sx-inl')}${r.view}</b></div>
        <div><span><i class="fas fa-heart"></i> Like</span><b>${sxStar('sx-inl')}${r.like}</b></div>
        <div><span><i class="fas fa-comment"></i> Comment (others)</span><b>${sxStar('sx-inl')}${r.comment}</b></div>
        <div><span><i class="fas fa-share"></i> Share</span><b>${sxStar('sx-inl')}${r.share}</b></div>
        <small>Rewards are added to your balance automatically every hour. Daily limit: ${mnN(d.daycap)} Stars. Channel earnings go to your balance too.</small></div>`;
    body.innerHTML = hero + main + chs + how + '<div style="height:calc(env(safe-area-inset-bottom,0px) + 24px)"></div>';
}

window.mnJoin = async (channelId) => {
    if (MN.busy) return; MN.busy = true;
    const d = await sxPost('/api/monet/join', { channelId });
    MN.busy = false;
    if (d.error) { sxHaptic('light'); return tg.showAlert(d.error); }
    sxHaptic('ok'); sxToast('Monetization is on 🎉');
    MN.d = null; openMonet();
};
