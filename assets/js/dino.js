// ================= Offline runner (shown on the "Server is down" screen after a few retries) =================
// Colourful endless runner: jump over cacti. Tap the game (or Space / ↑) to jump. Sound effects are generated with WebAudio.
(function () {
    const W = 360, H = 210, GROUND = 176, G = 2900, JUMP = 930, S = 1.45;
    let cv, ctx, raf = 0, last = 0, st = null, best = 0, muted = false, ac = null, clouds = [];
    try { best = parseInt(localStorage.getItem('sd_best')) || 0; muted = localStorage.getItem('sd_mute') === '1'; } catch (e) {}

    // ---- sound (tiny synth, no audio files) ----
    function tone(f1, f2, dur, type, vol) {
        if (muted) return;
        try {
            ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
            const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
            o.type = type || 'square'; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
            g.gain.setValueAtTime(vol || 0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
        } catch (e) {}
    }
    const sJump = () => tone(360, 820, 0.14, 'square', 0.06), sTap = () => tone(520, 520, 0.05, 'triangle', 0.08);
    const sDie = () => { tone(320, 55, 0.45, 'sawtooth', 0.09); setTimeout(() => tone(180, 40, 0.3, 'square', 0.05), 90); };
    const sPoint = () => { tone(880, 880, 0.07, 'square', 0.05); setTimeout(() => tone(1320, 1320, 0.1, 'square', 0.05), 85); };

    function reset() {
        st = { y: 0, vy: 0, t: 0, speed: 280, score: 0, obs: [], next: 0.9, run: false, over: false, f: 0, dust: [], ms: 0, shake: 0 };
        clouds = [0, 1, 2, 3].map(i => ({ x: i * 100 + Math.random() * 40, y: 22 + Math.random() * 50, s: .7 + Math.random() * .6 }));
    }
    function jump() {
        if (st.over) { if (st.t0 && performance.now() - st.t0 < 450) return; reset(); st.run = true; sTap(); return; }
        if (!st.run) { st.run = true; sTap(); return; }
        if (st.y === 0) { st.vy = JUMP; sJump(); for (let i = 0; i < 6; i++) st.dust.push({ x: 40, y: GROUND, vx: -40 - Math.random() * 60, vy: -30 - Math.random() * 50, l: .4 }); }
    }
    const R = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

    function dino(x, y, fr, dead) {
        ctx.save(); ctx.translate(x, y); ctx.scale(S, S);
        const g1 = '#30b350', g2 = '#1f8a3b', belly = '#bff0c8';
        R(g2, 2, -20, 8, 5); R(g2, -3, -16, 7, 5);                       // tail
        R(g1, 8, -25, 22, 19); R(belly, 12, -15, 14, 8);                 // body + belly
        R(g1, 22, -38, 17, 15); R(g1, 34, -33, 7, 6);                    // head + snout
        R(g2, 12, -29, 4, 4); R(g2, 18, -31, 4, 4);                      // back spikes
        R(g1, 27, -22, 6, 3);                                            // arm
        R('#fff', 31, -35, 6, 6); R(dead ? '#e0392b' : '#111', dead ? 32 : 34, dead ? 34 - 1 : -33, dead ? 4 : 3, dead ? 2 : 3);
        R(g2, 14, -6, 5, 6 - (fr ? 0 : 3)); R(g2, 23, -6, 5, 6 - (fr ? 3 : 0));    // legs
        ctx.restore();
    }
    function cactus(o) {
        const c1 = '#2e9e49', c2 = '#1d7a35', cx = o.x + o.w / 2, top = GROUND - o.h;
        R(c1, cx - 5, top, 10, o.h); R(c2, cx + 2, top + 2, 3, o.h - 2);
        R(c1, o.x, top + o.h * .38, 6, 14); R(c1, o.x, top + o.h * .38 + 9, cx - o.x - 2, 6);
        R(c1, o.x + o.w - 6, top + o.h * .2, 6, 16); R(c1, cx + 2, top + o.h * .2 + 11, o.x + o.w - cx - 2, 6);
        R('#ff6fa1', cx - 2, top - 5, 4, 5);                             // little flower
    }

    function frame(ts) {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.033, (ts - (last || ts)) / 1000); last = ts;
        if (st.run && !st.over) {
            st.t += dt; st.speed = Math.min(640, 280 + st.t * 10); st.score += dt * st.speed / 16; st.f += dt * 11;
            const ps = Math.floor(st.score / 100); if (ps > st.ms) { st.ms = ps; sPoint(); }
            st.vy -= G * dt; st.y = Math.max(0, st.y + st.vy * dt); if (st.y === 0) st.vy = 0;
            st.next -= dt;
            if (st.next <= 0) { const n = Math.random() < .3 ? 2 : 1; for (let i = 0; i < n; i++) st.obs.push({ x: W + 10 + i * 26, w: 22 + Math.random() * 8, h: 38 + Math.random() * 24 }); st.next = (0.8 + Math.random() * 0.9) * (330 / st.speed) + 0.4; }
            st.obs.forEach(o => o.x -= st.speed * dt); st.obs = st.obs.filter(o => o.x > -50);
            for (const o of st.obs) if (o.x < 20 + 38 * S - 8 && o.x + o.w > 20 + 6 && st.y < o.h - 8) {
                st.over = true; st.t0 = performance.now(); st.shake = .3; sDie();
                if (Math.floor(st.score) > best) { best = Math.floor(st.score); try { localStorage.setItem('sd_best', best); } catch (e) {} }
            }
            if (st.y === 0 && Math.random() < .25) st.dust.push({ x: 28, y: GROUND, vx: -st.speed * .4, vy: -20 - Math.random() * 25, l: .3 });
        }
        st.dust.forEach(d => { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 200 * dt; d.l -= dt; }); st.dust = st.dust.filter(d => d.l > 0);
        st.shake = Math.max(0, st.shake - dt);

        // sky cycles day → sunset → night as the score grows
        const ph = (st.score % 400) / 400, day = [135, 206, 250], dusk = [255, 160, 110], night = [24, 32, 70];
        const sky = ph < .5 ? mix(day, dusk, ph * 2) : mix(dusk, night, (ph - .5) * 2), sky2 = mix(sky, [255, 255, 255], ph > .5 ? .05 : .45);
        const gr = ctx.createLinearGradient(0, 0, 0, GROUND); gr.addColorStop(0, rgb(sky)); gr.addColorStop(1, rgb(sky2));
        ctx.save(); if (st.shake) ctx.translate((Math.random() - .5) * 6, (Math.random() - .5) * 6);
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
        const sx = 300 - ph * 40, sy = 40 + Math.sin(ph * Math.PI) * -8 + ph * 30;           // sun
        ctx.fillStyle = ph > .6 ? '#f4f1d0' : '#ffd84d'; ctx.beginPath(); ctx.arc(sx, sy, 17, 0, 7); ctx.fill();
        if (ph > .6) { ctx.fillStyle = '#fff'; for (let i = 0; i < 14; i++) ctx.fillRect((i * 97) % W, (i * 41) % 90, 2, 2); }            // stars
        const sp = st.run && !st.over ? st.speed : 0;
        clouds.forEach(c => { c.x -= sp * dt * .12 * c.s; if (c.x < -70) c.x = W + 20; ctx.fillStyle = 'rgba(255,255,255,.85)'; const w = 46 * c.s; ctx.beginPath(); ctx.arc(c.x, c.y, 11 * c.s, 0, 7); ctx.arc(c.x + 14 * c.s, c.y - 6 * c.s, 14 * c.s, 0, 7); ctx.arc(c.x + 30 * c.s, c.y, 11 * c.s, 0, 7); ctx.fill(); ctx.fillRect(c.x, c.y, w - 8, 11 * c.s); });
        for (let L = 0; L < 2; L++) {                                                          // parallax hills
            ctx.fillStyle = L ? 'rgba(46,160,90,.55)' : 'rgba(80,120,190,.35)'; const off = (st.t * st.speed * (L ? .35 : .15)) % 220;
            ctx.beginPath(); ctx.moveTo(0, GROUND); for (let x = -220; x <= W + 220; x += 20) ctx.lineTo(x - off + 220 * 0, GROUND - (L ? 26 : 46) - Math.sin((x + (L ? 0 : 70)) / (L ? 45 : 70)) * (L ? 12 : 20)); ctx.lineTo(W + 220, GROUND); ctx.fill();
        }
        R('#c89b5c', 0, GROUND, W, H - GROUND); R('#8bd26a', 0, GROUND, W, 6); R('#6bb34e', 0, GROUND + 6, W, 2);
        for (let i = 0; i < 14; i++) R('#a97f45', ((i * 47 - st.t * st.speed) % W + W) % W, GROUND + 14 + (i % 4) * 7, 5 + (i % 3) * 3, 2);
        st.obs.forEach(cactus);
        st.dust.forEach(d => { ctx.fillStyle = `rgba(230,200,150,${Math.max(0, d.l * 2)})`; ctx.fillRect(d.x, d.y - 2, 4, 4); });
        dino(20, GROUND - st.y, st.y > 0 ? 1 : Math.floor(st.f) % 2, st.over);
        ctx.restore();
        ctx.fillStyle = ph > .55 ? '#fff' : '#1c2a3a'; ctx.font = '700 14px ui-monospace,Menlo,monospace'; ctx.textAlign = 'right';
        ctx.fillText((best ? 'HI ' + String(best).padStart(5, '0') + '  ' : '') + String(Math.floor(st.score)).padStart(5, '0'), W - 8, 20);
        ctx.textAlign = 'center';
        if (!st.run) { ctx.font = '800 20px system-ui,sans-serif'; ctx.fillStyle = '#1c2a3a'; ctx.fillText('Tap to play', W / 2, 78); }
        if (st.over) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = '800 26px system-ui,sans-serif'; ctx.fillText('GAME OVER', W / 2, 84); ctx.font = '600 14px system-ui,sans-serif'; ctx.fillText('Tap to play again', W / 2, 108); }
    }
    function key(e) { if (!cv || !cv.offsetParent) return; if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); jump(); } }
    function paintMute() { const b = document.getElementById('sdMute'); if (b) b.innerHTML = muted ? '<i class="fas fa-volume-xmark"></i>' : '<i class="fas fa-volume-high"></i>'; }

    window.sdMute = () => { muted = !muted; try { localStorage.setItem('sd_mute', muted ? '1' : '0'); } catch (e) {} paintMute(); if (!muted) sTap(); };
    window.sdDino = {
        show() {
            const box = document.getElementById('sdGame'); if (!box || !box.classList.contains('hidden')) return;
            box.classList.remove('hidden'); paintMute();
            if (!cv) {
                cv = document.getElementById('sdCanvas'); const r = Math.min(2, window.devicePixelRatio || 1);
                cv.width = W * r; cv.height = H * r; ctx = cv.getContext('2d'); ctx.scale(r, r);
                cv.addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });
                document.addEventListener('keydown', key);
            }
            reset(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
        }
    };
})();
