window.__jsUp = true
// ASMR TOY BOX（試作 フェーズ1: ガラス玉）
// トレーの上のガラス玉を、弾く・なぞって転がす・押し続けて持ち上げる・離して落とす・投げる。音は当たった速さ・相手の素材・位置で変わる
;(function () {
  const $ = s => document.querySelector(s)
  const Q = new URLSearchParams(location.search)
  const KEY = 'asmr-toybox'
  let save = { tray: 'wood', vol: 0.8, mute: false, n: 3, hint: 0 }
  try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')) } catch (e) {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)) } catch (e) {} }
  const cl = (x, a, b) => Math.max(a, Math.min(b, x))
  const rnd = (a, b) => a + Math.random() * (b - a)

  // ---- トレー: 写真と、床の内側（割合）・素材の性質 ----
  const TRAYS = {
    wood: { img: 'img/wood.webp', w: 648, h: 1152, ix: 0.052, iy: 0.032, cr: 0.05, e: 0.42, wallE: 0.55, mu: 0.62, hit: { l: ['wl1', 'wl2', 'wl3'], m: ['wm1', 'wm2', 'wm3'], x: 0.55 }, wall: { l: ['wl1', 'wl2', 'wl3'], m: ['wm1', 'wm2', 'wm3'], x: 0.5 }, hitRate: 1.15, wallRate: 1.05, vol: 1.15, layer: 0.3, roll: 'wl2', rollRate: 0.85, rollLP: 1400, name: { ja: '木', en: 'Wood' } },
    enamel: { img: 'img/enamel.webp', w: 768, h: 1152, ix: 0.062, iy: 0.048, cr: 0.06, e: 0.5, wallE: 0.62, mu: 0.34, hit: { l: ['pl1', 'pl2', 'pl3'], m: ['pm1', 'pm2', 'pm3'], x: 0.55 }, wall: { l: ['pl1', 'pl2', 'pl3'], m: ['pm1', 'pm2', 'pm3'], x: 0.5 }, hitRate: 1.1, wallRate: 1.0, vol: 1.0, layer: 0.3, roll: 'pl1', rollRate: 0.9, rollLP: 2200, name: { ja: 'ホーロー', en: 'Enamel' } },
    steel: { img: 'img/steel.webp', w: 768, h: 1152, ix: 0.058, iy: 0.042, cr: 0.06, e: 0.56, wallE: 0.66, mu: 0.26, hit: { l: ['ml1', 'ml2', 'ml3'], m: ['mm1', 'mm2', 'mm3'], x: 0.5 }, wall: { l: ['ml1', 'ml2', 'ml3'], m: ['t1', 't2', 't3'], x: 0.45 }, hitRate: 1.05, wallRate: 1.0, vol: 0.65, layer: 0.26, roll: 'ml2', rollRate: 1.0, rollLP: 2800, name: { ja: 'ステンレス', en: 'Steel' } },
  }
  const TINTS = [['#bfe8ff', '#2a86c8', '#0d3c66'], ['#ffd59a', '#e08a1e', '#6b3507'], ['#c9f5c9', '#3aa65a', '#0f4a24'], ['#e7d0ff', '#8a54d6', '#3a1670'], ['#ffd0d6', '#d9465e', '#6b1020'], ['#f2f2f2', '#9aa7b3', '#3a444d']]

  // ---- 音 ----
  // 録音は Kenney「Impact Sounds」（CC0）。素材ごとに弱（l）と中（m）の打ち方を3本ずつ
  const SND = ['gl', 'gm', 'wl', 'wm', 'pl', 'pm', 'ml', 'mm'].flatMap(k => [1, 2, 3].map(i => k + i)).concat(['t1', 't2', 't3'])
  const GLASS = { l: ['gl1', 'gl2', 'gl3'], m: ['gm1', 'gm2', 'gm3'], x: 0.6 }
  const A = { ctx: null, buf: {}, master: null, verb: null, voices: [], last: {}, played: {}, req: {}, peak: 0, rec: null }
  function audioInit() {
    if (A.ctx) { if (A.ctx.state !== 'running') A.ctx.resume(); return }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return
    const c = A.ctx = new AC({ latencyHint: 'interactive' })
    Object.assign(A, graph(c, save.mute ? 0 : save.vol))
    for (const n of SND) fetch(`snd/${n}.mp3?v=2`).then(r => r.arrayBuffer()).then(b => new Promise((ok, ng) => c.decodeAudioData(b, ok, ng))).then(b => { A.buf[n] = b }).catch(() => {})
    if (c.state !== 'running') c.resume()
  }
  window.__toyAudio = A
  // 出口: 音量 → 圧縮（音割れ止め）→ スピーカー。小さな部屋の響き（響きの形だけを作る。鳴る音そのものは録音だけ）
  function graph(c, vol) {
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.15
    const master = c.createGain(); master.gain.value = vol; master.connect(comp)
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08; comp.connect(lim)
    const out = c.createGain(); out.gain.value = 0.8; lim.connect(out); out.connect(c.destination)   // 最悪の連打でも振れ幅に余裕を残す
    const len = Math.floor(c.sampleRate * 0.42), ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < 40 ? i / 40 : 1) }
    const verb = c.createConvolver(); verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.16; verb.connect(vg); vg.connect(master)
    return { c, master, verb, voices: [] }
  }
  // 1つ鳴らす。gain 0〜1・rate・pan -1〜1・lp（低い通過の上限 Hz）・off（頭からの位置）・dur（切る長さ）
  function play(name, o, E) {
    A.req[name] = (A.req[name] || 0) + 1
    if (A.rec) A.rec.push([performance.now(), name, o])
    E = E || A; const c = E.c || A.ctx; if (!c || !A.buf[name] || (!E.at && c.state !== 'running')) return
    const now = E.at ?? c.currentTime
    E.voices = E.voices.filter(v => v.end > now)
    // 同時に18まで。あふれたら、一番小さい音より小さい新しい音は鳴らさず、大きければ一番小さい音を止める
    if (E.voices.length >= 18) {
      const q = E.voices.reduce((a, b) => (a.g < b.g ? a : b)); if (q.g >= o.gain) return
      try { q.g0.gain.setTargetAtTime(0, now, 0.01); q.src.stop(now + 0.05) } catch (e) {}
      E.voices.splice(E.voices.indexOf(q), 1)
    }
    const s = c.createBufferSource(); s.buffer = A.buf[name]; s.playbackRate.value = o.rate || 1
    const g = c.createGain(); g.gain.value = o.gain
    let head = s
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.5; s.connect(f); head = f }
    head.connect(g)
    const p = c.createStereoPanner ? c.createStereoPanner() : null
    const out = p || g
    if (p) { p.pan.value = cl(o.pan || 0, -1, 1); g.connect(p) }
    out.connect(E.master); if (o.verb !== 0) out.connect(E.verb)
    const dur = o.dur || (A.buf[name].duration / (o.rate || 1))
    if (o.dur) { g.gain.setValueAtTime(o.gain, now + Math.max(0, o.dur - 0.012)); g.gain.linearRampToValueAtTime(0, now + o.dur) }
    s.start(now, o.off || 0, o.dur ? o.dur * (o.rate || 1) + 0.02 : undefined)
    E.voices.push({ src: s, g0: g, g: o.gain, end: now + dur })
    A.played[name] = (A.played[name] || 0) + 1; A.peak = Math.max(A.peak, o.gain)
  }
  // 当たりの強さで弱（l）か中（m）の録音を選ぶ。境目の前後0.08はどちらかをランダムにして、急に音色が変わらないようにする
  function tier(list, n) {
    if (Array.isArray(list)) return list
    const d = n - list.x
    return Math.abs(d) < 0.08 ? (Math.random() < 0.5 + d / 0.16 ? list.m : list.l) : (d > 0 ? list.m : list.l)
  }
  // 同じ組み合わせで続けざまに鳴らさない（18ms）。続いた時は大きい方だけ
  let rr = 0
  function hit(key, list, v, o) {
    const now = performance.now(), L = A.last[key]
    if (L && now - L.t < 18 && L.v >= v) return
    A.last[key] = { t: now, v }
    // 当たった速さ → 大きさ（曲線）・明るさ・少しだけ高さ
    const n = cl((v - o.v0) / (o.v1 - o.v0), 0, 1); if (n <= 0) return
    const gain = Math.pow(n, 1.5) * (o.max || 1)
    const pool = tier(list, n)
    rr = (rr + 1 + Math.floor(Math.random() * Math.max(1, pool.length - 1))) % pool.length
    play(pool[rr], { gain, rate: (o.rate || 1) * (0.975 + Math.random() * 0.05) * (0.96 + 0.08 * n), pan: o.pan, lp: 1800 + 16000 * Math.pow(n, 0.8) })
    if (o.layer) play(o.layer[0], { gain: gain * o.layer[1], rate: o.layer[2] * (0.97 + Math.random() * 0.06), pan: o.pan, lp: 3000 + 15000 * n, verb: 0 })
    window.__toyHits = (window.__toyHits || 0) + 1
  }

  // ---- 画面 ----
  const cv = $('#cv'), ctx = cv.getContext('2d')
  let W = 0, H = 0, DPR = 1, view = { x: 0, y: 0, s: 1, w: 0, h: 0 }, floor = { x0: 0, x1: 1, y0: 0, y1: 1, cr: 0 }, R = 24
  const imgs = {}
  for (const [k, t] of Object.entries(TRAYS)) { const i = new Image(); i.src = t.img; imgs[k] = i }
  const marbles = []
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR)
    const t = TRAYS[save.tray], s = Math.min(W / t.w, H / t.h)
    view = { s, w: t.w * s, h: t.h * s, x: (W - t.w * s) / 2, y: (H - t.h * s) / 2 }
    floor = { x0: view.x + view.w * t.ix, x1: view.x + view.w * (1 - t.ix), y0: view.y + view.h * t.iy, y1: view.y + view.h * (1 - t.iy), cr: view.w * t.cr }
    R = Math.round(cl(view.w * 0.072, 16, 44))
    for (const m of marbles) { m.r = R; keepIn(m) }
  }
  // ---- 玉 ----
  function addMarble(x, y) {
    const t = TINTS[marbles.length % TINTS.length]
    const m = { x: x ?? rnd(floor.x0 + R * 2, floor.x1 - R * 2), y: y ?? rnd(floor.y0 + R * 2, floor.y1 - R * 2), z: 0, vx: 0, vy: 0, vz: 0, r: R, t, rot: Math.random() * 6.28, dir: Math.random() * 6.28, held: false, rollAcc: 0, seed: Math.random() * 6.28 }
    marbles.push(m); keepIn(m); return m
  }
  function setCount(n) { n = cl(n, 1, 6); while (marbles.length < n) { const m = addMarble(); m.z = R * 4; m.vz = 0 } while (marbles.length > n) marbles.pop(); save.n = n; store(); $('#nTxt').textContent = n }
  function keepIn(m) { m.x = cl(m.x, floor.x0 + m.r, floor.x1 - m.r); m.y = cl(m.y, floor.y0 + m.r, floor.y1 - m.r) }
  const pan = m => cl(((m.x - view.x) / view.w) * 2 - 1, -1, 1) * 0.85
  const T = () => TRAYS[save.tray]

  // ---- 物理（毎フレームを細かく刻む。高さ z は影と大きさで見せる）----
  const G = 2600, HOLD_Z = 2.4
  let tilt = { x: 0, y: 0 }, tiltOn = false
  function step(dt) {
    const t = T(), sc = view.s
    for (const m of marbles) {
      if (m.held) continue
      if (m.z > 0 || m.vz > 0) {
        m.vz -= G * sc * dt; m.z += m.vz * dt
        if (m.z <= 0) {
          const imp = -m.vz / sc
          m.z = 0
          if (imp > 70) {
            hit('floor' + marbles.indexOf(m), t.hit, imp, { v0: 40, v1: 1500, max: 0.95 * t.vol, rate: t.hitRate, pan: pan(m), layer: ['gl1', t.layer, 1.6] })
            m.vz = -m.vz * t.e; if (m.vz / sc < 60) m.vz = 0
            m.vx *= 0.9; m.vy *= 0.9
          } else m.vz = 0
        }
      }
      if (tiltOn && m.z === 0) { m.vx += tilt.x * 900 * sc * dt; m.vy += tilt.y * 900 * sc * dt }
      if (m.z === 0) { const k = Math.exp(-t.mu * dt); m.vx *= k; m.vy *= k }
      m.x += m.vx * dt; m.y += m.vy * dt
      walls(m)
      const sp = Math.hypot(m.vx, m.vy)
      if (sp > 1) m.dir = Math.atan2(m.vy, m.vx)
      m.rot += sp * dt / m.r
      if (sp < 2 && m.z === 0 && !tiltOn) { m.vx = 0; m.vy = 0 }
      rolling(m, sp / sc, dt)
    }
    for (let i = 0; i < marbles.length; i++) for (let j = i + 1; j < marbles.length; j++) collide(marbles[i], marbles[j])
  }
  function walls(m) {
    const t = T(), f = floor, r = m.r
    let nx = 0, ny = 0
    if (m.x < f.x0 + r) { m.x = f.x0 + r; nx = 1 } else if (m.x > f.x1 - r) { m.x = f.x1 - r; nx = -1 }
    if (m.y < f.y0 + r) { m.y = f.y0 + r; ny = 1 } else if (m.y > f.y1 - r) { m.y = f.y1 - r; ny = -1 }
    // 丸い角: 角の円の中に押し戻す
    const cx = cl(m.x, f.x0 + f.cr, f.x1 - f.cr), cy = cl(m.y, f.y0 + f.cr, f.y1 - f.cr), dx = m.x - cx, dy = m.y - cy, d = Math.hypot(dx, dy)
    if (dx && dy && d > f.cr - r) { const k = (f.cr - r) / d; m.x = cx + dx * k; m.y = cy + dy * k; nx = -dx / d; ny = -dy / d }
    if (!nx && !ny) return
    const l = Math.hypot(nx, ny); nx /= l; ny /= l
    const vn = m.vx * nx + m.vy * ny
    if (vn < 0) {
      m.vx -= (1 + t.wallE) * vn * nx; m.vy -= (1 + t.wallE) * vn * ny
      if (!m.held) hit('wall' + marbles.indexOf(m), t.wall, -vn / view.s, { v0: 30, v1: 1600, max: 0.8 * t.vol, rate: t.wallRate, pan: pan(m), layer: ['gl3', t.layer * 0.8, 1.5] })
    }
  }
  function collide(a, b) {
    if (Math.abs(a.z - b.z) > a.r * 1.2) return
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r
    if (d >= min || d === 0) return
    const nx = dx / d, ny = dy / d, ov = min - d
    const ma = a.held ? 0 : 1, mb = b.held ? 0 : 1, s = ma + mb || 1
    a.x -= nx * ov * ma / s; a.y -= ny * ov * ma / s; b.x += nx * ov * mb / s; b.y += ny * ov * mb / s
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
    if (rv >= 0) return
    const j = -(1 + 0.9) * rv
    if (a.held) { b.vx += j * nx; b.vy += j * ny } else if (b.held) { a.vx -= j * nx; a.vy -= j * ny }
    else { a.vx -= j / 2 * nx; a.vy -= j / 2 * ny; b.vx += j / 2 * nx; b.vy += j / 2 * ny }
    // ガラスどうし: 高くて短い「カチン」
    const ia = marbles.indexOf(a), ib = marbles.indexOf(b)
    hit('gg' + Math.min(ia, ib) + '-' + Math.max(ia, ib), GLASS, -rv / view.s, { v0: 18, v1: 1400, max: 0.7, rate: 1.3, pan: pan({ x: (a.x + b.x) / 2 }) })
  }
  // 転がる音: 床の弱い打音の頭の近くから短い粒を、速さに合わせた間隔で重ねる。速いほど粒が細かく明るい
  function rolling(m, sp, dt) {
    if (m.z > 0.5 || sp < 25) { m.rollAcc = 0; return }
    const t = T(), rate = 14 + sp * 0.05
    m.rollAcc += dt * rate
    while (m.rollAcc >= 1) {
      m.rollAcc -= 1
      const n = cl(sp / 1200, 0, 1)
      play(t.roll, { gain: (0.05 + 0.22 * Math.pow(n, 0.9)) * t.vol, rate: t.rollRate * rnd(0.92, 1.08) * (0.9 + 0.3 * n), pan: pan(m), lp: t.rollLP + 4000 * n, off: rnd(0.004, 0.04), dur: rnd(0.035, 0.06), verb: 0 })
    }
  }

  // ---- 指 ----
  const ptrs = new Map()
  function at(x, y) { let best = null, bd = 1e9; for (const m of marbles) { const d = Math.hypot(m.x - x, m.y - m.z * 0.35 - y); if (d < m.r * 1.35 && d < bd) { bd = d; best = m } } return best }
  cv.addEventListener('pointerdown', e => {
    audioInit(); e.preventDefault(); try { cv.setPointerCapture(e.pointerId) } catch (er) {}
    const x = e.offsetX, y = e.offsetY, m = at(x, y), now = performance.now()
    const p = { x0: x, y0: y, x, y, t0: now, m, hist: [[now, x, y]], moved: false, lifted: false }
    ptrs.set(e.pointerId, p)
    if (m && !m.held) { m.held = true; m.vx = m.vy = m.vz = 0; m.gx = m.x - x; m.gy = m.y - y; m.holdFrom = now }
    else if (!m) knock(x, y)
    hideHint()
  }, { passive: false })
  cv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return
    p.x = e.offsetX; p.y = e.offsetY; const now = performance.now(); p.hist.push([now, p.x, p.y]); while (p.hist.length > 2 && now - p.hist[0][0] > 90) p.hist.shift()
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 8) p.moved = true
  })
  const up = e => {
    const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId)
    const m = p.m; if (!m || !m.held) return
    m.held = false
    const now = performance.now(), h = p.hist, a = h[0], b = h[h.length - 1], dtt = Math.max(16, b[0] - a[0]) / 1000
    let vx = (b[1] - a[1]) / dtt, vy = (b[2] - a[2]) / dtt; const sp = Math.hypot(vx, vy), lim = 2600 * view.s
    if (sp > lim) { vx *= lim / sp; vy *= lim / sp }
    if (!p.moved && now - p.t0 < 220 && m.z < m.r * 0.5) { flick(m, p.x0, p.y0); return }
    // 持ち上げていた玉: 離すと落ちる・払うと投げる（少し上へも飛ぶ）
    if (m.z > m.r * 0.5) { m.vx = vx * 0.85; m.vy = vy * 0.85; m.vz = Math.min(900, Math.hypot(vx, vy) * 0.18) * view.s }
    else { m.vx = vx; m.vy = vy }
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
  // 指で持っている玉: 指を追う。動かさず押し続けると持ち上がる
  function holdStep(dt) {
    for (const p of ptrs.values()) {
      const m = p.m; if (!m || !m.held) continue
      const tx = p.x + m.gx, ty = p.y + m.gy, k = Math.min(1, dt * 28)
      const nx = m.x + (tx - m.x) * k, ny = m.y + (ty - m.y) * k
      m.vx = (nx - m.x) / Math.max(dt, 1e-3); m.vy = (ny - m.y) / Math.max(dt, 1e-3); m.x = nx; m.y = ny
      if (!p.moved && performance.now() - m.holdFrom > 320) p.lifted = true
      const zT = p.lifted ? m.r * HOLD_Z : 0
      m.z += (zT - m.z) * Math.min(1, dt * 10); if (m.z < 0.5 && zT === 0) m.z = 0
      walls(m)
      const sp = Math.hypot(m.vx, m.vy); if (sp > 1) m.dir = Math.atan2(m.vy, m.vx); m.rot += sp * dt / m.r
      if (m.z === 0) rolling(m, sp / view.s, dt)
    }
  }
  function flick(m, x, y) {
    let dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy)
    if (d < m.r * 0.25) { const a = Math.random() * 6.28; dx = Math.cos(a); dy = Math.sin(a); d = 1 }
    const v = 720 * view.s; m.vx = dx / d * v; m.vy = dy / d * v; m.vz = 170 * view.s
    // 爪で弾いた小さな「チッ」
    play('gl2', { gain: 0.18, rate: 1.9 * rnd(0.97, 1.03), pan: pan(m), lp: 9000, verb: 0 })
  }
  // 何もない所を叩くと、トレーが鳴って近い玉ほど跳ねる
  function knock(x, y) {
    const t = T()
    if (!(x > floor.x0 && x < floor.x1 && y > floor.y0 && y < floor.y1)) return
    play(t.wall.m[0], { gain: 0.5 * t.vol, rate: t.wallRate * 0.82 * rnd(0.97, 1.03), pan: cl(((x - view.x) / view.w) * 2 - 1, -1, 1) * 0.85, lp: 6000 })
    for (const m of marbles) {
      if (m.held) continue
      const k = Math.max(0, 1 - Math.hypot(m.x - x, m.y - y) / view.w * 1.6)
      if (k > 0) { m.vz = Math.max(m.vz, (160 + 380 * k) * view.s); m.vx += rnd(-60, 60) * k * view.s; m.vy += rnd(-60, 60) * k * view.s }
    }
  }

  // ---- 描く ----
  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
    ctx.fillStyle = '#1e1a17'; ctx.fillRect(0, 0, W, H)
    const img = imgs[save.tray]
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10
    if (img.complete && img.naturalWidth) ctx.drawImage(img, view.x, view.y, view.w, view.h); else { ctx.fillStyle = '#8a5a3b'; ctx.fillRect(view.x, view.y, view.w, view.h) }
    ctx.restore()
    const order = marbles.slice().sort((a, b) => a.z - b.z)
    for (const m of order) shadow(m)
    for (const m of order) body(m)
  }
  function hexA(h, a) { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})` }
  // 光は左上。影は右下に落ち、高いほど離れて薄く大きい。影の中にガラスを通った光が溜まる
  function shadow(m) {
    const h = m.z / m.r, off = m.r * (0.28 + h * 0.5), x = m.x + off, y = m.y + off * 0.9, rr = m.r * (1 + h * 0.18), a = 0.42 / (1 + h * 0.9)
    const g = ctx.createRadialGradient(x, y, rr * 0.2, x, y, rr * 1.15); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rr * 1.15, rr * 0.95, 0.6, 0, 6.28); ctx.fill()
    const cx = x + rr * 0.1, cy = y + rr * 0.1, cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr * 0.55); cg.addColorStop(0, hexA(m.t[0], 0.55 / (1 + h))); cg.addColorStop(1, hexA(m.t[0], 0))
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, rr * 0.55, 0, 6.28); ctx.fill()
  }
  function body(m) {
    const s = 1 + m.z / m.r * 0.12, r = m.r * s, x = m.x, y = m.y - m.z * 0.35
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.clip()
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r); g.addColorStop(0, hexA(m.t[0], 0.75)); g.addColorStop(0.6, hexA(m.t[1], 0.55)); g.addColorStop(1, hexA(m.t[2], 0.95))
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2)
    // 中の羽（キャッツアイ）。転がった分だけ、進む向きに回って見える
    const ph = m.rot % 6.283, k = Math.abs(Math.cos(ph))
    ctx.save(); ctx.translate(x + Math.cos(m.dir) * r * 0.45 * Math.sin(ph), y + Math.sin(m.dir) * r * 0.45 * Math.sin(ph)); ctx.rotate(m.dir + m.seed); ctx.scale(1, 0.25 + 0.75 * k)
    for (let i = 0; i < 3; i++) { ctx.rotate(2.094); ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(r * 0.25, -r * 0.18, r * 0.62, -r * 0.08, r * 0.7, 0); ctx.bezierCurveTo(r * 0.62, r * 0.08, r * 0.25, r * 0.18, 0, 0); ctx.fillStyle = hexA(m.t[1], 0.85 * (0.4 + 0.6 * k)); ctx.fill() }
    ctx.restore()
    const e = ctx.createRadialGradient(x, y, r * 0.65, x, y, r); e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,.35)'); ctx.fillStyle = e; ctx.fillRect(x - r, y - r, r * 2, r * 2)
    const b = ctx.createRadialGradient(x + r * 0.35, y + r * 0.45, 0, x + r * 0.35, y + r * 0.45, r * 0.6); b.addColorStop(0, 'rgba(255,255,255,.35)'); b.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = b; ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.restore()
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.13, -0.7, 0, 6.28); ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(x - r * 0.2, y - r * 0.55, r * 0.05, 0, 6.28); ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = Math.max(1, r * 0.04); ctx.beginPath(); ctx.arc(x, y, r * 0.97, 3.6, 5.4); ctx.stroke()
  }

  // ---- ループ ----
  let last = performance.now()
  function loop(t) {
    requestAnimationFrame(loop)
    const dt = Math.min(0.033, (t - last) / 1000); last = t
    if ($('#vPlay').hidden) return
    if (W !== cv.clientWidth || H !== cv.clientHeight) resize()
    const n = Math.max(1, Math.ceil(dt / 0.006)); for (let i = 0; i < n; i++) { holdStep(dt / n); step(dt / n) }
    draw()
  }

  // ---- UI ----
  const LANG = (Q.get('lang') || navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en'
  const UI = {
    ja: { sub: '触って鳴らす、音のおもちゃ箱', start: 'さわる', ear: 'イヤホンで聴くと、玉の位置が左右から聞こえます', hint: 'はじく・なぞる・押して持ち上げる', how: ['玉をタップするとはじく', '玉をなぞると転がる。速く払うと投げる', '玉を押し続けると持ち上がる。離すと落ちる', 'トレーの空いた所を叩くと、玉が跳ねる', '下でトレーの素材と玉の数を変えられる'], close: '閉じる', tilt: '傾ける' },
    en: { sub: 'A box of toys you play by touch and sound', start: 'Touch', ear: 'With earphones you hear where each marble is', hint: 'Flick, drag, press to lift', how: ['Tap a marble to flick it', 'Drag to roll it. Swipe fast to throw', 'Press and hold to lift it. Let go to drop', 'Tap the empty tray and the marbles hop', 'Change the tray and the number of marbles below'], close: 'Close', tilt: 'Tilt' },
  }[LANG]
  document.documentElement.lang = LANG
  $('#tSub').textContent = UI.sub; $('#bStart').textContent = UI.start; $('#tEarT').textContent = UI.ear; $('#hint').textContent = UI.hint; $('#howBtn').textContent = UI.close; $('#bTiltT').textContent = UI.tilt
  for (const s of UI.how) { const li = document.createElement('li'); li.textContent = s; $('#howBody').appendChild(li) }
  function setTray(k) {
    save.tray = k; store(); document.querySelectorAll('#trays button').forEach(b => b.classList.toggle('on', b.dataset.t === k))
    const keep = marbles.map(m => [(m.x - view.x) / view.w, (m.y - view.y) / view.h]); resize()
    marbles.forEach((m, i) => { m.x = view.x + keep[i][0] * view.w; m.y = view.y + keep[i][1] * view.h; keepIn(m); m.z = Math.max(m.z, m.r * 1.2); m.vz = 0 })
  }
  document.querySelectorAll('#trays button').forEach(b => { b.querySelector('span').textContent = TRAYS[b.dataset.t].name[LANG]; b.addEventListener('click', () => { audioInit(); setTray(b.dataset.t) }) })
  document.querySelectorAll('#trays button').forEach(b => b.classList.toggle('on', b.dataset.t === save.tray))
  $('#bAdd').onclick = () => { audioInit(); setCount(marbles.length + 1) }
  $('#bSub').onclick = () => { audioInit(); setCount(marbles.length - 1) }
  $('#vol').value = Math.round(save.vol * 100)
  $('#vol').addEventListener('input', e => { save.vol = e.target.value / 100; save.mute = false; store(); if (A.master) A.master.gain.value = save.vol; muteIco() })
  function muteIco() { $('#bMute').style.opacity = save.mute ? 0.45 : 1; $('#bMute').setAttribute('aria-pressed', save.mute ? 'true' : 'false') }
  $('#bMute').onclick = () => { audioInit(); save.mute = !save.mute; store(); if (A.master) A.master.gain.value = save.mute ? 0 : save.vol; muteIco() }
  muteIco()
  $('#bHow').onclick = () => { $('#how').hidden = false }; $('#howBtn').onclick = () => { $('#how').hidden = true }
  // 傾き（スマホ）。iOS は押した時に許可を聞く
  $('#bTilt').onclick = async () => {
    audioInit()
    if (!tiltOn && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return } catch (e) { return } }
    tiltOn = !tiltOn; $('#bTilt').classList.toggle('on', tiltOn); $('#bTilt').setAttribute('aria-pressed', tiltOn ? 'true' : 'false'); if (!tiltOn) tilt = { x: 0, y: 0 }
  }
  addEventListener('deviceorientation', e => { if (!tiltOn || e.gamma == null) return; tilt = { x: cl(e.gamma / 35, -1, 1), y: cl((e.beta - 30) / 35, -1, 1) } })
  function hideHint() { const h = $('#hint'); if (!h.hidden && !h.classList.contains('off')) { h.classList.add('off'); save.hint = (save.hint || 0) + 1; store() } }
  $('#bStart').onclick = () => {
    audioInit(); $('#vTitle').hidden = true; $('#vPlay').hidden = false; resize()
    if (!marbles.length) for (let i = 0; i < save.n; i++) { const m = addMarble(); m.z = R * (3 + i * 1.5) }
    $('#nTxt').textContent = marbles.length
    $('#hint').hidden = save.hint >= 3
  }
  addEventListener('visibilitychange', () => { if (!A.ctx) return; if (document.hidden) A.ctx.suspend(); else if (!$('#vPlay').hidden) A.ctx.resume() })
  addEventListener('pagehide', () => { if (A.ctx) A.ctx.suspend() })

  // 検査用: 記録した鳴らし方を、同じ出口の作りで書き出し、一番大きい振れ幅と同時に鳴った数を返す（1.0 を超えたら音割れ）
  async function render(rec, vol) {
    const t0 = rec[0][0], len = (rec[rec.length - 1][0] - t0) / 1000 + 1, oc = new OfflineAudioContext(2, Math.ceil(44100 * len), 44100), E = graph(oc, vol)
    if (oc.__silent) oc.__silent.gain.value = 1   // テストの無音化は書き出しにも掛かるので、書き出しだけ戻す（スピーカーには出ない）
    let maxV = 0
    for (const [t, n, o] of rec) { E.at = (t - t0) / 1000; play(n, o, E); maxV = Math.max(maxV, E.voices.filter(v => v.end > E.at).length) }
    const b = await oc.startRendering(); let pk = 0
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v } }
    return { peak: pk, voices: maxV }
  }
  // 検査用
  window.TOY = { marbles, A, TRAYS, get view() { return view }, get floor() { return floor }, setTray, setCount, flick, knock, step, play, render, get tiltOn() { return tiltOn } }
  requestAnimationFrame(t => { last = t; loop(t) })
  const need = Object.values(imgs); let got = 0
  const ready = () => { got++; if (got >= need.length && !window.__toyReady) { $('#loading').style.opacity = 0; setTimeout(() => { $('#loading').style.display = 'none' }, 300); window.__toyReady = true } }
  need.forEach(i => { if (i.complete) ready(); else { i.onload = ready; i.onerror = ready } })
  setTimeout(() => { if (!window.__toyReady) { $('#loading').style.display = 'none'; window.__toyReady = true } }, 10000)
})()
