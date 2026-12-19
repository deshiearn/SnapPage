// ================= Offline runner (shown on the "Server is down" screen after a few retries) =================
// A tiny endless runner: jump over cacti. Tap the game (or press Space / ↑) to jump. Stops itself when hidden.
(function () {
    const W = 340, H = 130, GROUND = 108, G = 2300, JUMP = 720;
    let cv, ctx, raf = 0, last = 0, st = null, best = 0, ink = '#535353';
    try { best = parseInt(localStorage.getItem('sd_best')) || 0; } catch (e) {}

    function reset() { st = { y: 0, vy: 0, t: 0, speed: 260, score: 0, obs: [], next: 0.9, run: false, over: false, f: 0 }; }
    function jump() {
        if (!st.run) { st.run = true; st.over = false; }
        if (st.over) { reset(); st.run = true; return; }
        if (st.y === 0) st.vy = JUMP;
    }
    function px(x, y, w, h) { ctx.fillRect(Math.round(x), Math.round(y), w, h); }
    function dino(x, y, frame, dead) {                     // a small blocky dinosaur drawn from rectangles
        const b = y;                                       // feet baseline
        px(x + 10, b - 22, 18, 16);                        // body
        px(x + 20, b - 34, 16, 14);                        // head
        px(x + 32, b - 31, 6, 5);                          // snout
        px(x + 4, b - 18, 8, 6); px(x, b - 14, 6, 5);      // tail
        px(x + 14, b - 8, 4, 8 - (frame ? 0 : 3)); px(x + 22, b - 8, 4, 8 - (frame ? 3 : 0));   // legs
        px(x + 26, b - 20, 5, 3);                          // arm
        ctx.save(); ctx.fillStyle = getComputedStyle(cv.parentNode).getPropertyValue('--bg') || '#fff';
        px(x + 29, b - 31, 3, 3); ctx.restore();           // eye
        if (dead) { px(x + 28, b - 32, 5, 1); }
    }
    function cactus(o) { px(o.x + o.w / 2 - 2.5, GROUND - o.h, 5, o.h); px(o.x, GROUND - o.h * .62, 4, 9); px(o.x, GROUND - o.h * .62 + 5, o.w / 2, 4); px(o.x + o.w - 4, GROUND - o.h * .8, 4, 9); px(o.x + o.w / 2, GROUND - o.h * .8 + 5, o.w / 2, 4); }

    function frame(ts) {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.033, (ts - (last || ts)) / 1000); last = ts;
        if (st.run && !st.over) {
            st.t += dt; st.speed = Math.min(620, 260 + st.t * 9); st.score += dt * st.speed / 16; st.f += dt * 10;
            st.vy -= G * dt; st.y = Math.max(0, st.y + st.vy * dt); if (st.y === 0) st.vy = 0;
            st.next -= dt;
            if (st.next <= 0) { const n = Math.random() < .3 ? 2 : 1; for (let i = 0; i < n; i++) st.obs.push({ x: W + 10 + i * 20, w: 16 + Math.random() * 6, h: 26 + Math.random() * 16 }); st.next = (0.75 + Math.random() * 0.9) * (320 / st.speed) + 0.35; }
            st.obs.forEach(o => o.x -= st.speed * dt); st.obs = st.obs.filter(o => o.x > -40);
            for (const o of st.obs) { if (o.x < 62 && o.x + o.w > 18 && st.y < o.h - 6) { st.over = true; if (Math.floor(st.score) > best) { best = Math.floor(st.score); try { localStorage.setItem('sd_best', best); } catch (e) {} } } }
        }
        ctx.clearRect(0, 0, W, H); ctx.fillStyle = ink;
        px(0, GROUND, W, 2);
        for (let i = 0; i < 9; i++) px(((i * 53 - (st.t * st.speed * 0.9)) % W + W) % W, GROUND + 6 + (i % 3) * 5, 8 + (i % 4) * 3, 1);
        st.obs.forEach(cactus);
        dino(20, GROUND - st.y, Math.floor(st.f) % 2, st.over);
        ctx.font = '700 13px ui-monospace,Menlo,monospace'; ctx.textAlign = 'right';
        ctx.fillText((best ? 'HI ' + String(best).padStart(5, '0') + '  ' : '') + String(Math.floor(st.score)).padStart(5, '0'), W - 6, 16);
        ctx.textAlign = 'center';
        if (!st.run) ctx.fillText('Tap to play', W / 2, 52);
        if (st.over) { ctx.font = '800 16px system-ui,sans-serif'; ctx.fillText('GAME OVER', W / 2, 48); ctx.font = '600 12px system-ui,sans-serif'; ctx.fillText('Tap to restart', W / 2, 68); }
    }
    function key(e) { if (!cv || !cv.offsetParent) return; if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); jump(); } }

    window.sdDino = {
        show() {
            const box = document.getElementById('sdGame'); if (!box || !box.classList.contains('hidden')) return;
            box.classList.remove('hidden');
            if (!cv) {
                cv = document.getElementById('sdCanvas'); const r = window.devicePixelRatio || 1;
                cv.width = W * r; cv.height = H * r; ctx = cv.getContext('2d'); ctx.scale(r, r);
                cv.addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });
                document.addEventListener('keydown', key);
                ink = getComputedStyle(document.querySelector('#serverDownOverlay h2')).color || ink;
            }
            reset(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
        }
    };
})();
