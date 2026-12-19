// ================= Offline runner (shown on the "Server is down" screen after a few retries) =================
// Colourful endless runner: jump over cacti. Tap the game (or Space / ↑) to jump. Sound effects are generated with WebAudio.
(function () {
    const W = 360, H = 276, GROUND = 214, G = 2900, JUMP = 930, S = 1.45;
    let cv, ctx, raf = 0, last = 0, st = null, best = 0, muted = false, ac = null, clouds = [], main = null;
    try { best = parseInt(localStorage.getItem('sd_best')) || 0; muted = localStorage.getItem('sd_mute') === '1'; } catch (e) {}

    // ---- sound (small WebAudio synth: louder, layered, through a compressor) ----
    let bus = null, noiseBuf = null;
    function audio() {
        if (!ac) {
            ac = new (window.AudioContext || window.webkitAudioContext)();
            const comp = ac.createDynamicsCompressor(), master = ac.createGain(); master.gain.value = 1.3;
            comp.connect(master); master.connect(ac.destination); bus = comp;
            noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (ac.state === 'suspended') ac.resume(); return ac;
    }
    function tone(f1, f2, dur, type, vol, delay) {
        if (muted) return;
        try {
            const a = audio(), t = a.currentTime + (delay || 0);
            [0, 7].forEach((det, i) => {                                   // two slightly detuned voices = fuller sound
                const o = a.createOscillator(), g = a.createGain();
                o.type = type || 'square'; o.detune.value = det; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
                g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((vol || 0.2) * (i ? .6 : 1), t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.03);
            });
        } catch (e) {}
    }
    function noise(dur, vol, f, delay) {
        if (muted) return;
        try {
            const a = audio(), t = a.currentTime + (delay || 0), s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
            s.buffer = noiseBuf; fl.type = 'lowpass'; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(120, t + dur);
            g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            s.connect(fl); fl.connect(g); g.connect(bus); s.start(t); s.stop(t + dur);
        } catch (e) {}
    }
    const sJump = () => { tone(300, 900, 0.16, 'square', 0.22); tone(600, 1300, 0.12, 'triangle', 0.18, 0.02); };
    const sTap = () => { tone(660, 990, 0.08, 'triangle', 0.3); };
    const sDie = () => { noise(0.35, 0.5, 2500); tone(420, 50, 0.55, 'sawtooth', 0.3); tone(210, 40, 0.5, 'square', 0.2, 0.12); };
    const sPoint = () => { [880, 1175, 1568].forEach((f, i) => tone(f, f, 0.11, 'square', 0.2, i * 0.08)); };
    const sLand = () => noise(0.06, 0.18, 900);

    // ---- pre-rendered sprites / layers: the per-frame work is only a handful of drawImage calls ----
    let RS = 1, spr = {}, layer = {}, cact = new Map(), skyCache = { k: -1, g: null };
    function mk(w, h, fn) {
        const c = document.createElement('canvas'); c.width = Math.ceil(w * RS); c.height = Math.ceil(h * RS);
        const o = c.getContext('2d'), prev = ctx; ctx = o; o.scale(RS, RS); fn(); ctx = prev; return c;
    }
    const R = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

    function drawDino(fr, dead) {
        ctx.save(); ctx.translate(4 * S, 40 * S); ctx.scale(S, S);
        const g1 = '#30b350', g2 = '#1f8a3b', belly = '#bff0c8';
        R(g2, 2, -20, 8, 5); R(g2, -3, -16, 7, 5);
        R(g1, 8, -25, 22, 19); R(belly, 12, -15, 14, 8);
        R(g1, 22, -38, 17, 15); R(g1, 34, -33, 7, 6);
        R(g2, 12, -29, 4, 4); R(g2, 18, -31, 4, 4);
        R(g1, 27, -22, 6, 3);
        R('#fff', 31, -35, 6, 6); R(dead ? '#e0392b' : '#111', dead ? 32 : 34, dead ? 33 : -33, dead ? 4 : 3, dead ? 2 : 3);
        R(g2, 14, -6, 5, 6 - (fr ? 0 : 3)); R(g2, 23, -6, 5, 6 - (fr ? 3 : 0));
        ctx.restore();
    }
    function cactusSprite(w, h) {
        const key = w + 'x' + h; let c = cact.get(key); if (c) return c;
        c = mk(w, h + 6, () => {
            ctx.translate(0, 6);
            const c1 = '#2e9e49', c2 = '#1d7a35', cx = w / 2;
            R(c1, cx - 5, 0, 10, h); R(c2, cx + 2, 2, 3, h - 2);
            R(c1, 0, h * .38, 6, 14); R(c1, 0, h * .38 + 9, cx - 2, 6);
            R(c1, w - 6, h * .2, 6, 16); R(c1, cx + 2, h * .2 + 11, w - cx - 2, 6);
            R('#ff6fa1', cx - 2, -5, 4, 5);
        });
        cact.set(key, c); return c;
    }
    function build() {
        RS = Math.min(2, window.devicePixelRatio || 1);
        spr.run0 = mk(50 * S, 42 * S, () => drawDino(0, false)); spr.run1 = mk(50 * S, 42 * S, () => drawDino(1, false));
        spr.dead = mk(50 * S, 42 * S, () => drawDino(0, true));
        spr.cloud = mk(60, 32, () => { ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.beginPath(); ctx.arc(14, 20, 11, 0, 7); ctx.arc(28, 13, 14, 0, 7); ctx.arc(44, 20, 11, 0, 7); ctx.fill(); ctx.fillRect(14, 20, 30, 11); });
        spr.sun = mk(40, 40, () => { ctx.fillStyle = '#ffd84d'; ctx.beginPath(); ctx.arc(20, 20, 17, 0, 7); ctx.fill(); });
        spr.moon = mk(40, 40, () => { ctx.fillStyle = '#f4f1d0'; ctx.beginPath(); ctx.arc(20, 20, 17, 0, 7); ctx.fill(); });
        // hills and ground tile seamlessly (width = W)
        const hill = (col, base, amp, k, ph) => mk(W, H, () => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, GROUND); for (let x = 0; x <= W; x += 6) ctx.lineTo(x, GROUND - base - Math.sin(x / W * 6.2832 * k + ph) * amp); ctx.lineTo(W, GROUND); ctx.fill(); });
        layer.h1 = hill('rgba(80,120,190,.38)', 50, 20, 1, 1); layer.h2 = hill('rgba(46,160,90,.6)', 28, 12, 2, 0);
        layer.ground = mk(W, H - GROUND, () => {
            ctx.translate(0, -GROUND); R('#c89b5c', 0, GROUND, W, H - GROUND); R('#8bd26a', 0, GROUND, W, 6); R('#6bb34e', 0, GROUND + 6, W, 2);
            for (let i = 0; i < 16; i++) R('#a97f45', (i * 23 + (i % 3) * 7) % (W - 10), GROUND + 14 + (i % 5) * 8, 5 + (i % 3) * 3, 2);
        });
        layer.stars = mk(W, 100, () => { ctx.fillStyle = '#fff'; for (let i = 0; i < 16; i++) ctx.fillRect((i * 97) % W, (i * 41) % 95, 2, 2); });
    }
    function scroll(img, off) { const x = -(off % W); ctx.drawImage(img, x, img === layer.ground ? GROUND : 0, W, img.height / RS); ctx.drawImage(img, x + W, img === layer.ground ? GROUND : 0, W, img.height / RS); }

    function reset() {
        st = { y: 0, vy: 0, t: 0, speed: 280, score: 0, obs: [], next: 0.9, run: false, over: false, f: 0, dust: [], ms: 0, shake: 0, hx: 0, h2x: 0, gx: 0 };
        clouds = [0, 1, 2, 3].map(i => ({ x: i * 100 + Math.random() * 40, y: 12 + Math.random() * 60, s: .7 + Math.random() * .5 }));
    }
    function jump() {
        if (st.over) { if (st.t0 && performance.now() - st.t0 < 450) return; reset(); st.run = true; sTap(); return; }
        if (!st.run) { st.run = true; sTap(); return; }
        if (st.y === 0) { st.vy = JUMP; sJump(); for (let i = 0; i < 6; i++) st.dust.push({ x: 40, y: GROUND, vx: -40 - Math.random() * 60, vy: -30 - Math.random() * 50, l: .4 }); }
    }
    const WS = [22, 26, 30], HS = [40, 48, 56, 62];

    function frame(ts) {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.033, (ts - (last || ts)) / 1000); last = ts;
        const running = st.run && !st.over;
        if (running) {
            st.t += dt; st.speed = Math.min(640, 280 + st.t * 10); st.score += dt * st.speed / 16; st.f += dt * 11;
            st.hx += st.speed * dt * .15; st.h2x += st.speed * dt * .35; st.gx += st.speed * dt;
            const ps = Math.floor(st.score / 100); if (ps > st.ms) { st.ms = ps; sPoint(); }
            const air = st.y > 0; st.vy -= G * dt; st.y = Math.max(0, st.y + st.vy * dt); if (st.y === 0) { if (air) sLand(); st.vy = 0; }
            st.next -= dt;
            if (st.next <= 0) { const n = Math.random() < .3 ? 2 : 1; for (let i = 0; i < n; i++) st.obs.push({ x: W + 10 + i * 28, w: WS[(Math.random() * 3) | 0], h: HS[(Math.random() * 4) | 0] }); st.next = (0.8 + Math.random() * 0.9) * (330 / st.speed) + 0.4; }
            for (const o of st.obs) o.x -= st.speed * dt;
            while (st.obs.length && st.obs[0].x < -50) st.obs.shift();
            for (const o of st.obs) if (o.x < 20 + 38 * S - 8 && o.x + o.w > 26 && st.y < o.h - 8) {
                st.over = true; st.t0 = performance.now(); st.shake = .3; sDie();
                if (Math.floor(st.score) > best) { best = Math.floor(st.score); try { localStorage.setItem('sd_best', best); } catch (e) {} }
            }
            if (st.y === 0 && Math.random() < .2 && st.dust.length < 20) st.dust.push({ x: 28, y: GROUND, vx: -st.speed * .4, vy: -20 - Math.random() * 25, l: .3 });
        }
        for (const d of st.dust) { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 200 * dt; d.l -= dt; }
        if (st.dust.length) st.dust = st.dust.filter(d => d.l > 0);
        st.shake = Math.max(0, st.shake - dt);

        const ph = (st.score % 400) / 400, k = Math.floor(st.score / 3);
        if (skyCache.k !== k) {
            const day = [135, 206, 250], dusk = [255, 160, 110], night = [24, 32, 70];
            const sky = ph < .5 ? mix(day, dusk, ph * 2) : mix(dusk, night, (ph - .5) * 2), sky2 = mix(sky, [255, 255, 255], ph > .5 ? .05 : .45);
            const gr = ctx.createLinearGradient(0, 0, 0, GROUND); gr.addColorStop(0, rgb(sky)); gr.addColorStop(1, rgb(sky2)); skyCache = { k, g: gr };
        }
        ctx.save(); if (st.shake) ctx.translate((Math.random() - .5) * 6, (Math.random() - .5) * 6);
        ctx.fillStyle = skyCache.g; ctx.fillRect(0, 0, W, H);
        if (ph > .6) ctx.drawImage(layer.stars, 0, 0, W, 100);
        ctx.drawImage(ph > .6 ? spr.moon : spr.sun, 280 - ph * 40, 18 + ph * 30, 40, 40);
        for (const c of clouds) { if (running) { c.x -= st.speed * dt * .12 * c.s; if (c.x < -70) c.x = W + 20; } ctx.drawImage(spr.cloud, c.x, c.y, 60 * c.s, 32 * c.s); }
        scroll(layer.h1, st.hx); scroll(layer.h2, st.h2x); scroll(layer.ground, st.gx);
        for (const o of st.obs) ctx.drawImage(cactusSprite(o.w, o.h), o.x, GROUND - o.h - 6, o.w, o.h + 6);
        if (st.dust.length) { ctx.fillStyle = 'rgba(230,200,150,.7)'; for (const d of st.dust) ctx.fillRect(d.x, d.y - 2, 4, 4); }
        ctx.drawImage(st.over ? spr.dead : (st.y > 0 || Math.floor(st.f) % 2 ? spr.run1 : spr.run0), 20 - 4 * S, GROUND - st.y - 40 * S, 50 * S, 42 * S);
        ctx.restore();
        ctx.fillStyle = ph > .55 ? '#fff' : '#1c2a3a'; ctx.font = '700 14px ui-monospace,Menlo,monospace'; ctx.textAlign = 'right';
        ctx.fillText((best ? 'HI ' + String(best).padStart(5, '0') + '  ' : '') + String(Math.floor(st.score)).padStart(5, '0'), W - 8, 20);
        ctx.textAlign = 'center';
        if (!st.run) { ctx.font = '800 22px system-ui,sans-serif'; ctx.fillStyle = '#1c2a3a'; ctx.fillText('Tap to play', W / 2, 90); }
        if (st.over) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = '800 28px system-ui,sans-serif'; ctx.fillText('GAME OVER', W / 2, 100); ctx.font = '600 15px system-ui,sans-serif'; ctx.fillText('Tap to play again', W / 2, 126); }
    }
    function key(e) { if (!cv || !cv.offsetParent) return; if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); jump(); } }
    function paintMute() { const b = document.getElementById('sdMute'); if (b) b.innerHTML = muted ? '<i class="fas fa-volume-xmark"></i>' : '<i class="fas fa-volume-high"></i>'; }

    window.sdMute = () => { muted = !muted; try { localStorage.setItem('sd_mute', muted ? '1' : '0'); } catch (e) {} paintMute(); if (!muted) sTap(); };
    window.sdDino = {
        show() {
            const box = document.getElementById('sdGame'); if (!box || !box.classList.contains('hidden')) return;
            box.classList.remove('hidden'); paintMute();
            const ov = document.getElementById('serverDownOverlay'); if (ov) ov.classList.add('sd-playing');   // Retry button goes away while the game is open
            if (!cv) {
                cv = document.getElementById('sdCanvas'); const r = Math.min(2, window.devicePixelRatio || 1);
                cv.width = W * r; cv.height = H * r; ctx = main = cv.getContext('2d', { alpha: false }); ctx.scale(r, r); build();
                document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf && st) { last = 0; raf = requestAnimationFrame(frame); } });
                cv.addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });
                document.addEventListener('keydown', key);
            }
            reset(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
        }
    };
})();
