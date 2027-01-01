'use strict';
// Home top: small search button beside the stories; pull down (or tap) and the search bar grows above the stories.
(function () {
    const top = document.getElementById('homeTop'), inp = document.getElementById('homeSearchInput');
    if (!top || !inp) return;
    let open = false;
    window.htExpand = (on, keep) => {
        if (on === open) return; open = on;
        top.classList.toggle('open', on);
        try { tg.HapticFeedback.impactOccurred('light'); } catch (e) {}
        if (on && !keep) setTimeout(() => inp.focus({ preventScroll: true }), 260);
        if (!on) inp.blur();
    };
    inp.addEventListener('blur', () => { setTimeout(() => { if (open && !inp.value.trim()) htExpand(false); }, 150); });
    const origClear = window.clearHomeSearch;
    window.clearHomeSearch = () => { origClear(); if (!inp.value.trim() && document.activeElement !== inp) htExpand(false); };
    // pull-down gesture at the very top of Home
    let y0 = null, dy = 0;
    document.addEventListener('touchstart', (e) => { y0 = (window.scrollY <= 0 && currentTab === 'home' && e.touches.length === 1) ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    document.addEventListener('touchmove', (e) => {
        if (y0 == null) return; dy = e.touches[0].clientY - y0;
        if (!open && dy > 55) { htExpand(true); y0 = null; }
        else if (open && dy < -45 && !inp.value.trim()) { htExpand(false); y0 = null; }
    }, { passive: true });
})();
