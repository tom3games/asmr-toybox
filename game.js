window.__jsUp = true
// ASMR TOY BOX（試作 フェーズ1: ガラス玉）
// トレーの上のガラス玉を、弾く・なぞって転がす・押し続けて持ち上げる・離して落とす・投げる。音は当たった速さ・相手の素材・位置で変わる
;(function () {
  const $ = s => document.querySelector(s)
  const Q = new URLSearchParams(location.search)
  const KEY = 'asmr-toybox'
  let save = { tray: 'wood', vol: 0.8, mute: false, n: 3, hint: 0, toy: 'marble', nb: 5, hints: {}, on: null, last: 'marble' }
  try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')) } catch (e) {}
  // 確かめ用: ?mute=1 で音を消して始める
  if (Q.get('mute')) save.mute = true
  if (!save.on || typeof save.on !== 'object') save.on = { marble: true }
  if (!['marble', 'slime', 'wrap', 'block'].includes(save.last)) save.last = 'marble'
  const ON = k => !!save.on[k]
  if (!save.hints || typeof save.hints !== 'object') save.hints = {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)) } catch (e) {} }
  const cl = (x, a, b) => Math.max(a, Math.min(b, x))
  const rnd = (a, b) => a + Math.random() * (b - a)

  // ---- トレー: 写真と、床の内側（割合）・素材の性質 ----
  const TRAYS = {
    wood: { img: 'img/wood.webp', w: 648, h: 1152, ix: 0.052, iy: 0.032, cr: 0.05, e: 0.42, wallE: 0.55, mu: 0.62, hit: { l: ['wl1', 'wl2', 'wl3'], m: ['wm1', 'wm2', 'wm3'], x: 0.4 }, wall: { l: ['wm1', 'wm2', 'wm3'], m: ['wm1', 'wm2', 'wm3'], x: 0.42 }, hitRate: 1.15, wallRate: 0.92, vol: 1.15, layer: 0.3, roll: 'wl2', rollRate: 0.85, rollLP: 1400, name: { ja: '木', en: 'Wood' } },
    enamel: { img: 'img/enamel.webp', w: 768, h: 1152, ix: 0.062, iy: 0.048, cr: 0.06, e: 0.5, wallE: 0.62, mu: 0.34, hit: { l: ['pl1', 'pl2', 'pl3'], m: ['pm1', 'pm2', 'pm3'], x: 0.4 }, wall: { l: ['pm1', 'pm2', 'pm3'], m: ['t1', 't2', 't3'], x: 0.42 }, hitRate: 1.1, wallRate: 0.95, vol: 0.8, layer: 0.3, roll: 'pl1', rollRate: 0.9, rollLP: 2200, name: { ja: 'ホーロー', en: 'Enamel' } },
    steel: { img: 'img/steel.webp', w: 768, h: 1152, ix: 0.058, iy: 0.042, cr: 0.06, e: 0.56, wallE: 0.66, mu: 0.26, hit: { l: ['ml1', 'ml2', 'ml3'], m: ['mm1', 'mm2', 'mm3'], x: 0.4 }, wall: { l: ['ml1', 'ml2', 'ml3'], m: ['t1', 't2', 't3'], x: 0.42 }, hitRate: 1.05, wallRate: 1.0, vol: 0.82, layer: 0.26, roll: 'ml2', rollRate: 1.0, rollLP: 2800, name: { ja: 'ステンレス', en: 'Steel' } },
  }
  const TINTS = [['#bfe8ff', '#2a86c8', '#0d3c66'], ['#ffd59a', '#e08a1e', '#6b3507'], ['#c9f5c9', '#3aa65a', '#0f4a24'], ['#e7d0ff', '#8a54d6', '#3a1670'], ['#ffd0d6', '#d9465e', '#6b1020'], ['#f2f2f2', '#9aa7b3', '#3a444d']]

  // ---- 音 ----
  // 録音は Kenney「Impact Sounds」（CC0）。素材ごとに弱（l）と中（m）の打ち方を3本ずつ
  const SND = ['gl', 'gm', 'wl', 'wm', 'pl', 'pm', 'ml', 'mm'].flatMap(k => [1, 2, 3].map(i => k + i)).concat(['t1', 't2', 't3'])
    // スライム s1〜16・泡 b1〜3・べちゃ f1〜4（rubberduck / qubodup・CC0）、プチ pp1〜3（wubitog・CC0）、シートのしわ c1〜4（OwlishMedia・CC0）、木 k1〜3（rubberduck・CC0）
    .concat(Array.from({ length: 16 }, (_, i) => 's' + (i + 1)), ['b1', 'b2', 'b3', 'f1', 'f2', 'f3', 'f4', 'pp1', 'pp2', 'pp3', 'c1', 'c2', 'c3', 'c4', 'k1', 'k2', 'k3'])
  const GLASS = { l: ['gl1', 'gl2', 'gl3'], m: ['gm1', 'gm2', 'gm3'], x: 0.5 }
  const A = { ctx: null, buf: {}, master: null, verb: null, voices: [], last: {}, played: {}, req: {}, peak: 0, rec: null }
  // 録音の取り寄せはページを開いた時に始める（さわる前に届いている）。失敗は1回だけ取り直す
  const raw = {}
  const getRaw = (n, k = 0) => fetch(`snd/${n}.mp3?v=2`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer() }).catch(() => k ? null : getRaw(n, 1))
  for (const n of SND) raw[n] = getRaw(n)
  // mp3 の頭の詰め物（Safari は飛ばさず、小さな雑音のまま 9〜13ms 遅れる）を、最大の2割を超える所まで削る。本物の音は最初の1msで最大に届く
  function trimHead(c, b) {
    const d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]))
    let i0 = 0; while (i0 < d.length && Math.abs(d[i0]) < pk * 0.2) i0++
    i0 = Math.max(0, i0 - Math.round(b.sampleRate * 0.0005)); if (i0 < 8) return b
    const o = c.createBuffer(b.numberOfChannels, b.length - i0, b.sampleRate)
    for (let ch = 0; ch < b.numberOfChannels; ch++) o.copyToChannel(b.getChannelData(ch).subarray(i0), ch)
    return o
  }
  function audioInit() {
    if (A.ctx) { if (A.ctx.state !== 'running') A.ctx.resume(); return }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return
    // iPhone の消音スイッチが入っていても鳴らす（Safari 16.4 から）
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) {}
    const c = A.ctx = new AC({ latencyHint: 'interactive' })
    Object.assign(A, graph(c, save.mute ? 0 : save.vol))
    for (const n of SND) raw[n].then(ab => ab && new Promise((ok, ng) => c.decodeAudioData(ab.slice(0), ok, ng))).then(b => { if (b) A.buf[n] = trimHead(c, b) }).catch(() => {})
    if (c.state !== 'running') c.resume()
  }
  const audioReady = () => Object.keys(A.buf).length >= SND.length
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
    const now = (E.at ?? c.currentTime) + (o.delay ?? (E.at == null ? subT : 0))
    E.voices = E.voices.filter(v => v.end > now)
    if (o.soft && E.voices.length >= 12) return
    // 同時に18まで。あふれたら、一番小さい音より小さい新しい音は鳴らさず、大きければ一番小さい音を止める
    if (E.voices.length >= 18) {
      const q = E.voices.reduce((a, b) => (a.g < b.g ? a : b)); if (q.g >= o.gain) return
      try { q.g0.gain.setTargetAtTime(0, now, 0.01); q.src.stop(now + 0.05) } catch (e) {}
      E.voices.splice(E.voices.indexOf(q), 1)
    }
    const s = c.createBufferSource(); s.buffer = A.buf[name]; s.playbackRate.value = o.rate || 1
    const g = c.createGain(); g.gain.value = o.gain
    // 録音の途中から鳴らす時は、頭に4msの入りを付けてプチッを消す
    if (o.off) { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(o.gain, now + 0.004) }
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
  function pick(pool) { pool.rr = ((pool.rr ?? Math.floor(Math.random() * pool.length)) + 1 + Math.floor(Math.random() * Math.max(1, pool.length - 1))) % pool.length; return pool[pool.rr] }
  function hit(key, list, v, o) {
    const now = performance.now(), L = A.last[key]
    if (L && now - L.t < 18 && L.v >= v) return
    A.last[key] = { t: now, v }
    // 当たった速さ → 大きさ（曲線）・明るさ・少しだけ高さ
    const n = cl((v - o.v0) / (o.v1 - o.v0), 0, 1); if (n <= 0) return
    const gain = Math.pow(n, 1.15) * (o.max || 1)
    play(pick(tier(list, n)), { gain, rate: (o.rate || 1) * (0.96 + Math.random() * 0.08) * (0.96 + 0.08 * n), pan: o.pan, lp: (o.lp0 ?? 5000) + (o.lp1 ?? 13000) * Math.pow(n, 0.8), delay: o.delay })
    // 重ねる層: 録音の一覧を渡せばそこから、名前だけならガラスの弱から選ぶ
    if (o.layer) play(pick(Array.isArray(o.layer[0]) ? o.layer[0] : GLASS.l), { gain: gain * o.layer[1], rate: o.layer[2] * (0.96 + Math.random() * 0.08), pan: o.pan, lp: (o.lp0 ?? 6000) + (o.lp1 ?? 12000) * n, verb: 0, delay: o.delay })
    window.__toyHits = (window.__toyHits || 0) + 1
  }

  // ---- 画面 ----
  const cv = $('#cv')
  let ctx = cv.getContext('2d')
  let W = 0, H = 0, DPR = 1, view = { x: 0, y: 0, s: 1, w: 0, h: 0 }, floor = { x0: 0, x1: 1, y0: 0, y1: 1, cr: 0 }, R = 24
  const imgs = {}
  for (const [k, t] of Object.entries(TRAYS)) { const i = new Image(); i.src = t.img; imgs[k] = i }
  const marbles = []
  function resize() {
    const ov = { ...view }
    DPR = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR)
    const t = TRAYS[save.tray], s = Math.min(W / t.w, H / t.h)
    view = { s, w: t.w * s, h: t.h * s, x: (W - t.w * s) / 2, y: (H - t.h * s) / 2 }
    floor = { x0: view.x + view.w * t.ix, x1: view.x + view.w * (1 - t.ix), y0: view.y + view.h * t.iy, y1: view.y + view.h * (1 - t.iy), cr: view.w * t.cr }
    R = Math.round(cl(view.w * 0.072, 16, 44))
    for (const m of marbles) { m.r = R; keepIn(m) }
    if (ov.w && (ov.w !== view.w || ov.h !== view.h || ov.x !== view.x || ov.y !== view.y)) {
      const kx = view.w / ov.w, ky = view.h / ov.h, mp = (x, y) => [view.x + (x - ov.x) * kx, view.y + (y - ov.y) * ky]
      for (const k in TOYS) if (TOYS[k].ready) TOYS[k].remap(mp, kx, ky)
    }
  }
  // ---- 玉 ----
  function addMarble(x, y) {
    const t = TINTS[marbles.length % TINTS.length]
    const m = { x: x ?? rnd(floor.x0 + R * 2, floor.x1 - R * 2), y: y ?? rnd(floor.y0 + R * 2, floor.y1 - R * 2), z: 0, vx: 0, vy: 0, vz: 0, r: R, t, rot: Math.random() * 6.28, dir: Math.random() * 6.28, held: false, rollAcc: 0, seed: Math.random() * 6.28 }
    marbles.push(m); keepIn(m); return m
  }
  function setCount(n) { if (!ON('marble')) return; n = cl(n, 1, 6); while (marbles.length < n) { const m = addMarble(); m.z = R * 4; m.vz = 0 } while (marbles.length > n) marbles.pop(); save.n = n; store(); $('#nTxt').textContent = n }
  function keepIn(m) { m.x = cl(m.x, floor.x0 + m.r, floor.x1 - m.r); m.y = cl(m.y, floor.y0 + m.r, floor.y1 - m.r) }
  const pan = m => cl(((m.x - view.x) / view.w) * 2 - 1, -1, 1) * 0.85
  const T = () => TRAYS[save.tray]

  // ---- 物理（毎フレームを細かく刻む。高さ z は影と大きさで見せる）----
  const G = 2600, HOLD_Z = 2.4
  let tilt = { x: 0, y: 0 }, tiltOn = false, waitUntil = 0, subT = 0
  function step(dt) {
    const t = T(), sc = view.s
    const wait = !audioReady() && performance.now() < waitUntil
    for (const m of marbles) {
      if (m.held) continue
      if (wait && m.z > 0) continue
      if (m.z > 0 || m.vz > 0) {
        m.vz -= G * sc * dt; m.z += m.vz * dt
        if (m.z <= 0) {
          const imp = -m.vz / sc
          m.z = 0
          if (m.inS) { slimeLand(m, imp, 'm' + marbles.indexOf(m)); m.vz = 0; m.vx *= 0.5; m.vy *= 0.5 }
          else if (imp > 70) {
            onLand(m.x, m.y, m.r * 0.8, imp)
            hit('floor' + marbles.indexOf(m), t.hit, imp, { v0: 40, v1: 1500, max: 0.95 * t.vol, rate: t.hitRate, pan: pan(m), layer: ['gl1', t.layer, 1.6] })
            m.vz = -m.vz * t.e; if (m.vz / sc < 60) m.vz = 0
            m.vx *= 0.9; m.vy *= 0.9
          } else m.vz = 0
        }
      }
      if (tiltOn && m.z === 0) { m.vx += tilt.x * 900 * sc * dt; m.vy += tilt.y * 900 * sc * dt }
      if (m.z === 0) {
        const k = Math.exp(-t.mu * dt); m.vx *= k; m.vy *= k
        const v = Math.hypot(m.vx, m.vy), dec = 22 * (1 + t.mu) * sc * dt
        if (v > 0 && !tiltOn) { const q = Math.max(0, v - dec) / v; m.vx *= q; m.vy *= q }
      }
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
    const nx = dx / d, ny = dy / d, ov = (min - d) * 0.5
    const ma = a.held ? 0 : 1, mb = b.held ? 0 : 1, s = ma + mb || 1
    a.x -= nx * ov * ma / s; a.y -= ny * ov * ma / s; b.x += nx * ov * mb / s; b.y += ny * ov * mb / s
    const ia = marbles.indexOf(a), ib = marbles.indexOf(b), key = 'gg' + Math.min(ia, ib) + '-' + Math.max(ia, ib)
    // 上から落ちてきた玉: 縦の速さで鳴らし、横へ転がり落とす
    const vz = (a.held || b.held) ? 0 : Math.abs(a.vz - b.vz) / view.s
    if (vz > 90 && Math.abs(a.z - b.z) > a.r * 0.15) {
      const top = a.z > b.z ? a : b, low = top === a ? b : a, sg = top === a ? -1 : 1, push = Math.min(500, vz * 0.45) * view.s
      top.vx += sg * nx * push; top.vy += sg * ny * push; top.vz = Math.max(0, -top.vz * 0.3); low.vx -= sg * nx * push * 0.4; low.vy -= sg * ny * push * 0.4
      hit(key, GLASS, vz * 0.8, { v0: 18, v1: 1400, max: 0.7, rate: 1.3, pan: pan({ x: (a.x + b.x) / 2 }) })
      return
    }
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
    if (rv >= 0) return
    const j = -(1 + 0.9) * rv
    if (a.held) { b.vx += j * nx; b.vy += j * ny } else if (b.held) { a.vx -= j * nx; a.vy -= j * ny }
    else { a.vx -= j / 2 * nx; a.vy -= j / 2 * ny; b.vx += j / 2 * nx; b.vy += j / 2 * ny }
    // ガラスどうし: 高くて短い「カチン」
    hit(key, GLASS, -rv / view.s, { v0: 18, v1: 1400, max: 0.7, rate: 1.3, pan: pan({ x: (a.x + b.x) / 2 }) })
  }
  // 転がる音: 床の弱い打音の頭の近くから短い粒を、速さに合わせた間隔で重ねる。速いほど粒が細かく明るい
  function rolling(m, sp, dt) {
    if (m.z > 0.5 || sp < 25 || m.inS) { m.rollAcc = 0; return }
    const t = T(), rate = 14 + sp * 0.05
    const before = m.rollAcc
    m.rollAcc += dt * rate
    const n = cl(sp / 1200, 0, 1), fade = cl((sp - 25) / 60, 0, 1)
    while (m.rollAcc >= 1) {
      // 粒の時刻: この刻みの中で1に達した位置。間隔は毎回±30%ゆらす
      const f = cl((1 - before) / Math.max(1e-6, m.rollAcc - before), 0, 1)
      m.rollAcc -= rnd(0.7, 1.3)
      play(t.roll, { gain: (0.05 + 0.22 * Math.pow(n, 0.9)) * fade * t.vol, rate: t.rollRate * rnd(0.92, 1.08) * (0.9 + 0.3 * n), pan: pan(m), lp: t.rollLP + 4000 * n, off: rnd(0.004, 0.04), dur: rnd(0.035, 0.06), verb: 0, soft: 1, delay: subT + f * dt })
    }
  }

  // ---- 指 ----
  const ptrs = new Map()
  function at(x, y) { let best = null, bd = 1e9; for (const m of marbles) { const d = Math.hypot(m.x - x, m.y - m.z * 0.35 - y); if (d < m.r * 1.35 && d < bd) { bd = d; best = m } } return best }
  cv.addEventListener('pointerdown', e => {
    audioInit(); e.preventDefault(); try { cv.setPointerCapture(e.pointerId) } catch (er) {}
    // トレーの設定が開いていたら、閉じるだけ
    if (!$('#opts').hidden) { setOpts(false); return }
    const x = e.offsetX, y = e.offsetY, m = ON('marble') ? at(x, y) : null, now = performance.now()
    const own = m ? 'marble' : ON('block') && TOYS.block.hitAt(x, y) ? 'block' : ON('slime') && TOYS.slime.hitAt(x, y) ? 'slime' : ON('wrap') && TOYS.wrap.hitAt(x, y) ? 'wrap' : null
    owners.set(e.pointerId, own); hideHint()
    if (!own) {
      knockAll(x, y)
      // プチプチのシートの上なら、泡の隙間から始めても、なぞった所の泡がつぶれる
      if (ON('wrap') && x > floor.x0 && x < floor.x1 && y > floor.y0 && y < floor.y1) { owners.set(e.pointerId, 'wrap'); TOYS.wrap.down(e.pointerId, x, y) }
      return
    }
    if (own !== 'marble') { TOYS[own].down(e.pointerId, x, y); return }
    const p = { x0: x, y0: y, x, y, t0: now, m: m && !m.held ? m : null, hist: [[now, x, y]], moved: false, lifted: false, sx: x, sy: y, st: now }
    ptrs.set(e.pointerId, p)
    if (p.m) { m.held = true; m.vx = m.vy = m.vz = 0; m.gx = m.x - x; m.gy = m.y - y; m.holdFrom = now }
  }, { passive: false })
  const owners = new Map()
  cv.addEventListener('pointermove', e => {
    const own = owners.get(e.pointerId); if (own && own !== 'marble') { TOYS[own].move(e.pointerId, e.offsetX, e.offsetY); return }
    const p = ptrs.get(e.pointerId); if (!p) return
    p.x = e.offsetX; p.y = e.offsetY; const now = performance.now(); p.hist.push([now, p.x, p.y]); while (p.hist.length > 2 && now - p.hist[0][0] > 90) p.hist.shift()
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 8) p.moved = true
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 5) { p.sx = p.x; p.sy = p.y; p.st = now }
  })
  const up = e => {
    // iOS は指を離した時の方が音の再開を許すので、ここでも起こす
    if (e.type === 'pointerup') audioInit()
    const own = owners.get(e.pointerId); owners.delete(e.pointerId)
    if (own && own !== 'marble') { TOYS[own].up(e.pointerId, e.type === 'pointercancel'); return }
    const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId)
    const m = p.m; if (!m || !m.held) return
    m.held = false
    // システムに指を取られた時は、その場に置くだけ
    if (e.type === 'pointercancel') { m.vx = m.vy = 0; m.vz = 0; return }
    const now = performance.now(), h = p.hist, a = h[0], b = h[h.length - 1], dtt = Math.max(16, b[0] - a[0]) / 1000
    let vx = (b[1] - a[1]) / dtt, vy = (b[2] - a[2]) / dtt; const sp = Math.hypot(vx, vy), lim = 2600 * view.s
    if (sp > lim) { vx *= lim / sp; vy *= lim / sp }
    // 指を止めてから離したら、投げずにその場に置く
    if (now - b[0] > 60) { vx = 0; vy = 0 }
    if (!p.moved && !p.lifted && m.z < m.r * 0.5) { flick(m, p.x0, p.y0); return }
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
      const nowT = performance.now()
      if (!p.moved && nowT - m.holdFrom > 320) p.lifted = true
      if (p.moved && nowT - p.st > 450) p.lifted = true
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
    play(pick(GLASS.l), { gain: 0.18, rate: 1.9 * rnd(0.96, 1.04), pan: pan(m), lp: 9000, verb: 0 })
  }
  // 何もない所を叩くと、トレーが鳴って近い玉ほど跳ねる
  function knock(x, y) {
    const t = T()
    if (!(x > floor.x0 && x < floor.x1 && y > floor.y0 && y < floor.y1)) return
    play(pick(t.wall.l), { gain: 0.28 * t.vol, rate: t.wallRate * 0.82 * rnd(0.96, 1.04), pan: cl(((x - view.x) / view.w) * 2 - 1, -1, 1) * 0.85, lp: 6000 })
    marbleHop(x, y)
  }
  function marbleHop(x, y) {
    for (const m of marbles) {
      if (m.held) continue
      const k = Math.max(0, 1 - Math.hypot(m.x - x, m.y - y) / view.w * 1.6)
      if (k > 0) { m.vz = Math.max(m.vz, (160 + 380 * k) * view.s); m.vx += rnd(-60, 60) * k * view.s; m.vy += rnd(-60, 60) * k * view.s }
    }
  }

  // ======== ほかのおもちゃ: スライム・プチプチ・積み木 ========
  // どれもトレーの床の上で遊ぶ。init（置く）・down/move/up（指）・step（刻み）・draw（描く）・busy（動いているか）・remap（画面が変わった時）・cancel（指を全部放す）を持つ
  const TOYS = {}
  const SL = { poke: ['s1', 's2', 's7', 's11', 's12'], deep: ['s4', 's9', 's10', 's13', 's15', 's16'], str: ['s3', 's5', 's6', 's8', 's14'] }
  const SPLAT = { l: SL.deep, m: ['f1', 'f2', 'f3'], x: 0.45 }
  const POP = ['pp1', 'pp2', 'pp3'], CRINKLE = ['c1', 'c2', 'c3', 'c4']
  const WOOD = ['wl1', 'wl2', 'wl3'], CLICK = { l: WOOD, m: ['wm1', 'wm2', 'wm3'], x: 0.5 }, KNOCK = { l: ['k2', 'k3'], m: ['k1', 'wm1', 'wm2'], x: 0.5 }
  const nowMs = () => performance.now()
  const panX = x => cl(((x - view.x) / view.w) * 2 - 1, -1, 1) * 0.85
  // 床の内側（角は丸い）に点を戻す。戻した時は内向きの向きを返す
  function clampPt(q, r = 0) {
    const f = floor; let nx = 0, ny = 0
    if (q.x < f.x0 + r) { q.x = f.x0 + r; nx = 1 } else if (q.x > f.x1 - r) { q.x = f.x1 - r; nx = -1 }
    if (q.y < f.y0 + r) { q.y = f.y0 + r; ny = 1 } else if (q.y > f.y1 - r) { q.y = f.y1 - r; ny = -1 }
    const cx = cl(q.x, f.x0 + f.cr, f.x1 - f.cr), cy = cl(q.y, f.y0 + f.cr, f.y1 - f.cr), dx = q.x - cx, dy = q.y - cy, d = Math.hypot(dx, dy)
    if (dx && dy && d > f.cr - r) { const k = (f.cr - r) / d; q.x = cx + dx * k; q.y = cy + dy * k; nx = -dx / d; ny = -dy / d }
    if (!nx && !ny) return null
    const l = Math.hypot(nx, ny); return [nx / l, ny / l]
  }
  // 指の速さ（最後の90ms）と、最後に動いてからの時間
  function fingerVel(h) { const a = h[0], b = h[h.length - 1], d = Math.max(16, b[0] - a[0]) / 1000; return [(b[1] - a[1]) / d, (b[2] - a[2]) / d, nowMs() - b[0]] }
  function pushHist(g, x, y) { const t = nowMs(); g.hist.push([t, x, y]); while (g.hist.length > 2 && t - g.hist[0][0] > 90) g.hist.shift() }
  function throwVel(g, cancel) {
    let [vx, vy, idle] = fingerVel(g.hist); const lim = 2600 * view.s, sp = Math.hypot(vx, vy)
    if (sp > lim) { vx *= lim / sp; vy *= lim / sp }
    // 指を止めてから離したら、投げずにその場に置く
    if (idle > 60 || cancel) { vx = 0; vy = 0 }
    return [vx, vy]
  }
  // 何もない所を叩いた時のトレーの音
  function trayKnock(x, y) {
    const t = T(); if (!(x > floor.x0 && x < floor.x1 && y > floor.y0 && y < floor.y1)) return false
    play(pick(t.wall.l), { gain: 0.28 * t.vol, rate: t.wallRate * 0.82 * rnd(0.96, 1.04), pan: panX(x), lp: 6000 }); return true
  }
  function smooth(P, dx = 0, dy = 0) {
    const n = P.length; let a = P[n - 1], b = P[0]
    ctx.moveTo((a.x + b.x) / 2 + dx, (a.y + b.y) / 2 + dy)
    for (let i = 0; i < n; i++) { a = P[i]; b = P[(i + 1) % n]; ctx.quadraticCurveTo(a.x + dx, a.y + dy, (a.x + b.x) / 2 + dx, (a.y + b.y) / 2 + dy) }
    ctx.closePath()
  }

  // ---- スライム: 周りの点をばねでつないだ柔らかい体。中の量を保ち、表面の張りでゆっくり丸に戻る ----
  TOYS.slime = (() => {
    const blobs = [], grips = new Map()
    const COLS = [['#d2fff1', '#5fd8b8', '#16806a'], ['#ffe0ee', '#f48ab9', '#962f66'], ['#ebe2ff', '#ad94f4', '#51359f'], ['#fff6c4', '#f4cf5a', '#8f6a12']]
    let R0 = 60, col = COLS[0]
    const area = P => { let s = 0; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; s += a.x * b.y - b.x * a.y } return s / 2 }
    const cen = P => { let x = 0, y = 0; for (const q of P) { x += q.x; y += q.y } return { x: x / P.length, y: y / P.length } }
    const req = b => Math.sqrt(b.A0 / Math.PI)
    // ほぼ動かない状態が1.2秒続いたら休ませる（中に物があると縁に沿ってゆっくり回り続けるため）。触る・叩く・物が入る・落ちると起きる
    const wake = b => { if (b) { b.sleep = false; b.calm = 0 } }
    const minA = () => Math.PI * (0.3 * R0) ** 2
    // 小さいかたまりほど少し高い音
    const sizeK = b => cl(Math.pow(R0 / req(b), 0.3), 0.9, 1.35)
    function inside(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c } return c }
    function mk(cx, cy, A0, n = 36) {
      const r = Math.sqrt(A0 / Math.PI), b = { p: [], A0, z: 0, vz: 0, lift: false, dents: [], snap: 0, e: 1 }
      for (let i = 0; i < n; i++) { const a = i / n * 6.2832; b.p.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, vx: 0, vy: 0, ax: 0, ay: 0 }) }
      blobs.push(b); return b
    }
    const S = {
      ready: false, blobs, grips,
      init() {
        blobs.length = 0; grips.clear(); R0 = view.w * 0.22; col = COLS[Math.floor(Math.random() * COLS.length)]
        const b = mk((floor.x0 + floor.x1) / 2, (floor.y0 + floor.y1) / 2 + view.h * 0.04, Math.PI * R0 * R0); b.z = R0 * 1.4
        S.ready = true
      },
      get R0() { return R0 }, req, area, cen,
    }
    function weights(g, x, y) {
      const P = g.b.p, sg = req(g.b) * 0.5; let mx = 0
      g.w = P.map(q => Math.exp(-((Math.hypot(q.x - x, q.y - y) / sg) ** 2))); for (const w of g.w) mx = Math.max(mx, w); g.w = g.w.map(w => w / mx)
      g.ox = P.map(q => q.x); g.oy = P.map(q => q.y); g.x0 = x; g.y0 = y
    }
    // かたまりごと持つ（持ち上げ・小さすぎてちぎれない時）
    function weightsAll(g) { const P = g.b.p; g.w = P.map(() => 1); g.ox = P.map(q => q.x); g.oy = P.map(q => q.y); g.x0 = g.x; g.y0 = g.y }
    S.hitAt = (x, y) => {
      for (let i = blobs.length - 1; i >= 0; i--) { const o = blobs[i], yy = y + o.z * 0.35; if (inside(o.p, x, yy) || o.p.some(q => Math.hypot(q.x - x, q.y - yy) < R0 * 0.16)) return o }
      return null
    }
    S.down = (id, x, y) => {
      const b = S.hitAt(x, y)
      if (!b || b.lift) return
      wake(b)
      for (const g of grips.values()) if (g.b === b && g.mode !== 'str') return
      const c = cen(b.p), g = { b, x, y, t0: nowMs(), mode: 'press', hist: [[nowMs(), x, y]], acc: 0, s: 0, deep: false }
      weights(g, x, y)
      g.dent = { x: x - c.x, y: y - c.y, r: req(b) * 0.38, d: 0.3, held: true }; b.dents.push(g.dent); if (b.dents.length > 6) b.dents.shift()
      grips.set(id, g)
      // 指が入った「ぷちゅ」
      play(pick(SL.poke), { gain: 0.3 * rnd(0.85, 1.1), rate: sizeK(b) * rnd(0.95, 1.06), pan: panX(x), lp: 8000 })
    }
    S.move = (id, x, y) => {
      const g = grips.get(id); if (!g) return
      const dist = Math.hypot(x - g.x, y - g.y); g.x = x; g.y = y; pushHist(g, x, y)
      if (g.mode === 'press' && Math.hypot(x - g.x0, y - g.y0) > 9) { g.mode = 'str'; g.dent.held = false }
      if (g.mode !== 'str') return
      // 伸ばす音: 指が動いた分だけ、ぬちゃっとした録音の短い粒を重ねる。速いほど大きく明るく高い
      const [vx, vy] = fingerVel(g.hist), sp = Math.hypot(vx, vy) / view.s, n = cl(sp / 1600, 0, 1)
      g.acc += dist
      if (g.acc > view.w * 0.05 && sp > 40) {
        g.acc = 0
        play(pick(SL.str), { gain: 0.06 + 0.34 * Math.pow(n, 1.1), rate: sizeK(g.b) * (0.8 + 0.3 * n) * rnd(0.95, 1.05), pan: panX(x), lp: 1400 + 9000 * Math.pow(n, 0.8), off: rnd(0, 0.06), dur: rnd(0.1, 0.2), soft: 1 })
      }
    }
    S.up = (id, cancel) => {
      const g = grips.get(id); if (!g) return; grips.delete(id)
      const b = g.b; if (g.dent) g.dent.held = false
      if (g.mode === 'lift' || g.mode === 'drag') {
        const [vx, vy] = throwVel(g, cancel)
        for (const q of b.p) { q.vx = vx * 0.85; q.vy = vy * 0.85 }
        // 持ち上げていたら落ちる。払って離すと少し上へも飛ぶ
        if (g.mode === 'lift') { b.lift = false; b.vz = Math.min(900, Math.hypot(vx, vy) * 0.18) * view.s }
        return
      }
      if (cancel) return
      if (g.mode === 'press') {
        // 指が離れる「ちゅぱ」: 長く押したほど大きく低い
        const n = cl((nowMs() - g.t0) / 500, 0, 1)
        play('b2', { gain: 0.06 + 0.14 * n, rate: (1.5 - 0.4 * n) * sizeK(b), pan: panX(g.x), lp: 5000, verb: 0 })
      } else {
        // 伸ばして離すと戻る音: 長く伸ばしたほど大きく明るい
        const n = cl((g.s - 1) / 1.3, 0, 1)
        if (n > 0.05) play(pick(SL.poke), { gain: 0.08 + 0.3 * n, rate: sizeK(b) * (1.05 + 0.2 * n), pan: panX(g.x), lp: 3000 + 9000 * n })
        b.snap = 0.25
      }
    }
    S.cancel = () => { for (const id of [...grips.keys()]) S.up(id, true) }
    function knock(x, y) { if (trayKnock(x, y)) S.hop(x, y) }
    S.hop = (x, y) => {
      for (const b of blobs) {
        if (b.lift) continue
        const c = cen(b.p), k = Math.max(0, 1 - Math.hypot(c.x - x, c.y - y) / (view.w * 0.9)); if (k <= 0) continue
        wake(b)
        b.vz = Math.max(b.vz, (120 + 260 * k) * view.s)
        for (const q of b.p) { const dx = q.x - c.x, dy = q.y - c.y, l = Math.hypot(dx, dy) || 1, w = req(b) * 2.2 * k * rnd(0.5, 1.2); q.vx += dx / l * w; q.vy += dy / l * w }
      }
    }
    S.knock = knock
    // 床に落ちた: 外へ広がって平たくなり、べちゃっと鳴る。強いほど大きく明るく広がる
    function splat(b, imp) {
      const c = cen(b.p), Rq = req(b), n = cl((imp - 50) / 1300, 0, 1)
      wake(b)
      for (const q of b.p) { const dx = q.x - c.x, dy = q.y - c.y, l = Math.hypot(dx, dy) || 1, k = Rq * (0.8 + 5 * n) * rnd(0.8, 1.2); q.vx = q.vx * 0.3 + dx / l * k; q.vy = q.vy * 0.3 + dy / l * k }
      b.dents.push({ x: 0, y: 0, r: Rq * 0.7, d: 0.3 + 0.5 * n, held: false }); if (b.dents.length > 6) b.dents.shift()
      onLand(c.x, c.y, Rq * 0.8, imp)
      hit('sf' + blobs.indexOf(b), SPLAT, imp, { v0: 50, v1: 1400, max: 0.95, rate: sizeK(b) * 0.95, pan: panX(c.x), lp0: 1600, lp1: 14000, layer: [SL.deep, 0.45, 0.9 * sizeK(b)] })
      window.__toySplats = (window.__toySplats || 0) + 1
    }
    S.splat = splat
    S.sink = (o, r, key, dt) => {
      let into = null
      for (const b of blobs) { if (b.lift || b.z > r) continue; if (inside(b.p, o.x, o.y)) { into = b; break } }
      if (into && (Math.hypot(o.vx, o.vy) > 15 * view.s || Math.abs(o.vz || 0) > 15 * view.s || o.held)) wake(into)
      if (into && o.z < r * 1.2 && !o.held) {
        const b = into
        if (!o.inS) {
          const sp = (Math.hypot(o.vx, o.vy) + Math.abs(o.vz || 0)) / view.s
          hit('in' + key, { l: SL.poke, m: SL.deep, x: 0.5 }, sp, { v0: 20, v1: 1200, max: 0.6, rate: sizeK(b) * 1.05, pan: panX(o.x), lp0: 1500, lp1: 9000 })
          const c = cen(b.p); b.dents.push({ x: o.x - c.x, y: o.y - c.y, r: r * 1.1, d: 0.6, held: false }); if (b.dents.length > 6) b.dents.shift()
        }
        const k = Math.exp(-6 * dt); o.vx *= k; o.vy *= k; if (o.va) o.va *= k
      }
      o.inS = into
      // 中の物の周りを押しのける
      if (into && o.z < r * 1.2) for (const q of into.p) {
        const dx = q.x - o.x, dy = q.y - o.y, d = Math.hypot(dx, dy) || 1, R = r * 1.2
        // 押しのけた点は物の縁に張り付き、物と一緒に動く（ばねと押し合って震えないように）
        if (d < R) { q.x = o.x + dx / d * R; q.y = o.y + dy / d * R; q.vx = (o.vx || 0) * 0.5; q.vy = (o.vy || 0) * 0.5; q.t = 1 }
      }
    }
    // 遠くまで引くとちぎれる。ちぎれた方は指に持たれたまま
    function checkTear(g) {
      const b = g.b, P = b.p, Rq = req(b); let x = 0, y = 0, k = 0
      for (let i = 0; i < P.length; i++) if (g.w[i] < 0.25) { x += P[i].x; y += P[i].y; k++ }
      if (k < P.length / 3) return
      g.s = Math.hypot(g.x - x / k, g.y - y / k) / Rq
      if (g.s < 1.9) return
      const mA = minA()
      // 小さすぎる・数が多すぎる時は、ちぎれずにかたまりごと付いてくる
      if (blobs.length >= 8 || b.A0 < mA * 2) { g.mode = 'drag'; weightsAll(g); b.snap = 0.4; return }
      let sw = 0; for (const w of g.w) sw += w
      const A1 = cl(cl(sw / P.length * 0.8, 0.12, 0.4) * b.A0, mA, b.A0 - mA)
      b.A0 -= A1; b.snap = 0.45; wake(b)
      const nb = mk(g.x, g.y, A1, 28); nb.lift = true; nb.z = req(nb) * 0.6
      g.b = nb; g.mode = 'lift'; weightsAll(g)
      // ちぎれた音: 高く短いぬちゃと泡のはじけ。速く引いたほど大きく明るい
      const [vx, vy] = fingerVel(g.hist), n = cl(Math.hypot(vx, vy) / view.s / 1600, 0.2, 1)
      play(pick(['s2', 's11', 's12']), { gain: 0.25 + 0.4 * n, rate: 1.1 * sizeK(nb), pan: panX(g.x), lp: 4000 + 12000 * n })
      play('b3', { gain: 0.1 + 0.15 * n, rate: 1.3, pan: panX(g.x), lp: 9000, verb: 0 })
      window.__toyTears = (window.__toyTears || 0) + 1
    }
    // 触れ合ったかたまりは、ひとつにくっつく
    function merge() {
      for (let i = 0; i < blobs.length; i++) for (let j = i + 1; j < blobs.length; j++) {
        const a = blobs[i], b = blobs[j]
        if (a.lift || b.lift || a.z > 0 || b.z > 0) continue
        let held = false; for (const g of grips.values()) if (g.b === a || g.b === b) held = true
        if (held) continue
        const ca = cen(a.p), cb = cen(b.p)
        if (Math.hypot(ca.x - cb.x, ca.y - cb.y) > (req(a) + req(b)) * 0.85) continue
        const big = a.A0 >= b.A0 ? a : b, sm = big === a ? b : a, cB = big === a ? ca : cb, cS = big === a ? cb : ca, k = sm.A0 / (big.A0 + sm.A0)
        for (const q of big.p) { q.x += (cS.x - cB.x) * k; q.y += (cS.y - cB.y) * k }
        big.A0 += sm.A0; big.snap = 0.2; wake(big)
        blobs.splice(blobs.indexOf(sm), 1)
        const n = cl(Math.sqrt(sm.A0 / Math.PI) / R0, 0.2, 1)
        play(pick(['b1', 'b2']), { gain: 0.12 + 0.2 * n, rate: rnd(0.9, 1.05), pan: panX(cS.x), lp: 6000, verb: 0 })
        play(pick(SL.deep), { gain: 0.15 + 0.25 * n, rate: sizeK(big) * rnd(0.95, 1.05), pan: panX(cS.x), lp: 2500 + 5000 * n })
        window.__toyMerges = (window.__toyMerges || 0) + 1
        return
      }
    }
    S.step = dt => {
      const sc = view.s, now = nowMs(), damp = Math.exp(-9 * dt)
      // 押したまま止めると深く沈み、0.55秒で持ち上がる
      for (const g of grips.values()) {
        const b = g.b
        if (g.mode === 'press') {
          const t = (now - g.t0) / 1000; g.dent.d = Math.min(1, 0.3 + t * 1.6)
          if (!g.deep && t > 0.22) { g.deep = true; play(pick(SL.deep), { gain: 0.3, rate: sizeK(b) * 0.88 * rnd(0.96, 1.04), pan: panX(g.x), lp: 2600 }) }
          if (t > 0.55) { g.mode = 'lift'; b.lift = true; g.dent.held = false; weightsAll(g); play(pick(SL.str), { gain: 0.16, rate: sizeK(b) * 0.9, pan: panX(g.x), lp: 3000, off: 0.02, dur: 0.18 }) }
        }
        if (g.mode === 'str') checkTear(g)
      }
      for (const b of blobs) {
        const P = b.p, n = P.length, Rq = req(b)
        let gripped = false; for (const g of grips.values()) if (g.b === b) gripped = true
        if (gripped || b.lift || b.z > 0 || b.vz) wake(b)
        if (b.sleep) continue
        if (b.lift) { b.z += (Rq * 1.2 - b.z) * Math.min(1, dt * 10); b.vz = 0 }
        else if (b.z > 0 || b.vz > 0) {
          b.vz -= G * sc * dt; b.z += b.vz * dt
          if (b.z <= 0) { const imp = -b.vz / sc; b.z = 0; b.vz = 0; if (imp > 50) splat(b, imp) }
        }
        const A = area(P), c = cen(P); let per = 0
        for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n]; per += Math.hypot(q.x - a.x, q.y - a.y) }
        const rest = per / n, dp = cl((b.A0 - A) / b.A0, -0.5, 0.5), km = b.snap > 0 ? 70 : b.lift ? 30 : 4
        b.snap = Math.max(0, b.snap - dt)
        for (let i = 0; i < n; i++) {
          const q = P[i], a = P[(i + n - 1) % n], d = P[(i + 1) % n]
          let ax = 0, ay = 0
          // 隣との間隔をそろえる
          for (const o of [a, d]) { const dx = o.x - q.x, dy = o.y - q.y, l = Math.hypot(dx, dy) || 1, f = 420 * (l - rest) / l; ax += dx * f; ay += dy * f }
          // 表面の張り（隣の真ん中へ）
          ax += 260 * ((a.x + d.x) / 2 - q.x); ay += 260 * ((a.y + d.y) / 2 - q.y)
          // 中の量を保つ（外向きに押す・引く）
          let nx = d.y - a.y, ny = -(d.x - a.x); const nl = Math.hypot(nx, ny) || 1
          ax += 260 * Rq * dp * nx / nl; ay += 260 * Rq * dp * ny / nl
          // ゆっくり丸に戻る
          const rx = q.x - c.x, ry = q.y - c.y, rl = Math.hypot(rx, ry) || 1
          ax += km * (Rq - rl) * rx / rl; ay += km * (Rq - rl) * ry / rl
          q.ax = ax; q.ay = ay
        }
        for (const g of grips.values()) {
          if (g.b !== b) continue
          if (g.mode === 'press') {
            // 押した所の周りが外へ逃げる
            const pr = g.dent.d
            for (const q of P) { const dx = q.x - g.x, dy = q.y - g.y, d = Math.hypot(dx, dy) || 1, f = Math.max(0, 1 - d / (Rq * 1.4)); q.ax += 80 * pr * f * Rq * dx / d; q.ay += 80 * pr * f * Rq * dy / d }
          } else {
            const fx = g.x - g.x0, fy = g.y - g.y0
            for (let i = 0; i < n; i++) { const w = g.w[i]; if (w < 0.02) continue; const q = P[i]; q.ax += 1100 * w * (g.ox[i] + fx * w - q.x) - 40 * w * q.vx; q.ay += 1100 * w * (g.oy[i] + fy * w - q.y) - 40 * w * q.vy }
          }
        }
        let wallV = 0, e = 0
        for (const q of P) {
          q.vx = (q.vx + q.ax * dt) * damp; q.vy = (q.vy + q.ay * dt) * damp
          q.x += q.vx * dt; q.y += q.vy * dt
          const nn = clampPt(q)
          if (nn) { const vn = q.vx * nn[0] + q.vy * nn[1]; if (vn < 0) { wallV = Math.max(wallV, -vn); q.vx = (q.vx - vn * nn[0]) * 0.6; q.vy = (q.vy - vn * nn[1]) * 0.6 } }
          // 中の物に張り付いた点は、動いているかの数に入れない
          if (!q.t) e = Math.max(e, Math.abs(q.vx) + Math.abs(q.vy)); q.t = 0
        }
        b.e = e
        b.calm = !gripped && !b.lift && b.z === 0 && b.snap === 0 && e < 15 ? (b.calm || 0) + dt : 0
        if (b.calm > 1.2 && !b.dents.length) { b.sleep = true; for (const q of P) { q.vx = 0; q.vy = 0 } }
        // 投げて縁にぶつかった時だけ、べちゃっと鳴る（指で押し付けている間は鳴らさない）
        let held = false; for (const g of grips.values()) if (g.b === b) held = true
        if (!held && wallV / sc > 150) hit('sw' + blobs.indexOf(b), SPLAT, wallV / sc * 0.7, { v0: 100, v1: 1500, max: 0.7, rate: sizeK(b), pan: panX(c.x), lp0: 1500, lp1: 12000 })
        for (const d of b.dents) if (!d.held) d.d *= Math.exp(-1.4 * dt)
        b.dents = b.dents.filter(d => d.d > 0.02)
        for (const g of grips.values()) if (g.dent && g.dent.held && g.b === b && !b.dents.includes(g.dent)) b.dents.push(g.dent)
      }
      merge()
    }
    S.busy = () => grips.size > 0 || blobs.some(b => !b.sleep && (b.z > 0 || b.vz || b.lift || b.e > 5 || b.dents.length || b.snap > 0))
    S.ver = () => blobs.length
    S.remap = (mp, kx, ky) => {
      S.cancel(); R0 *= kx
      for (const b of blobs) { for (const q of b.p) [q.x, q.y] = mp(q.x, q.y); b.A0 *= kx * ky; b.z *= kx; for (const d of b.dents) { d.x *= kx; d.y *= ky; d.r *= kx } }
    }
    S.draw = () => {
      const order = blobs.slice().sort((a, b) => a.z - b.z)
      // 影: 形をずらしてぼかす（形は画面の外に描き、影だけを戻す）
      for (const b of order) {
        const Rq = req(b), h = b.z / Rq, off = Rq * (0.1 + h * 0.45)
        ctx.save(); ctx.shadowColor = `rgba(0,0,0,${0.4 / (1 + h * 0.8)})`; ctx.shadowBlur = Rq * (0.18 + h * 0.3) * DPR; ctx.shadowOffsetX = (10000 + off) * DPR; ctx.shadowOffsetY = off * 0.9 * DPR
        ctx.fillStyle = '#000'; ctx.beginPath(); smooth(b.p, -10000, 0); ctx.fill(); ctx.restore()
      }
      for (const b of order) {
        const P = b.p, c = cen(P), Rq = req(b), h = b.z / Rq, s = 1 + h * 0.08
        ctx.save(); ctx.translate(c.x, c.y - b.z * 0.35); ctx.scale(s, s); ctx.translate(-c.x, -c.y)
        ctx.beginPath(); smooth(P)
        // 平たく広がった、少し透ける濡れたかたまり（球のような陰は付けない）
        const g = ctx.createLinearGradient(c.x - Rq, c.y - Rq, c.x + Rq, c.y + Rq)
        g.addColorStop(0, hexA(col[0], 0.82)); g.addColorStop(0.45, hexA(col[1], 0.8)); g.addColorStop(1, hexA(col[1], 0.86))
        ctx.fillStyle = g; ctx.fill()
        ctx.save(); ctx.clip()
        // 縁の内側を少し濃く（厚みの見え方）・左上の縁に細い濡れた光
        ctx.lineWidth = Rq * 0.16; ctx.strokeStyle = hexA(col[2], 0.32); ctx.stroke()
        ctx.beginPath(); smooth(P, Rq * 0.035, Rq * 0.045); ctx.lineWidth = Math.max(1.2, Rq * 0.035); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.stroke()
        // 中の小さな気泡（かたまりと一緒に動く）
        ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1
        for (let i = 0; i < 6; i++) { const a = i * 2.4 + 0.7, r = Rq * (0.2 + 0.11 * i), br = Math.max(1.2, Rq * (0.018 + 0.008 * (i % 3))); ctx.beginPath(); ctx.arc(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r * 0.9, br, 0, 6.28); ctx.stroke() }
        // へこみ: 左上の内壁が陰、右下の内壁に光
        for (const d of b.dents) {
          const x = c.x + d.x, y = c.y + d.y, r = d.r
          const k = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x - r * 0.1, y - r * 0.1, r * 1.1); k.addColorStop(0, hexA(col[2], 0.62 * d.d)); k.addColorStop(0.7, hexA(col[2], 0.25 * d.d)); k.addColorStop(1, hexA(col[2], 0))
          ctx.fillStyle = k; ctx.beginPath(); ctx.arc(x - r * 0.1, y - r * 0.1, r * 1.1, 0, 6.28); ctx.fill()
          const l = ctx.createRadialGradient(x + r * 0.45, y + r * 0.5, 0, x + r * 0.45, y + r * 0.5, r * 0.55); l.addColorStop(0, `rgba(255,255,255,${0.55 * d.d})`); l.addColorStop(1, 'rgba(255,255,255,0)')
          ctx.fillStyle = l; ctx.beginPath(); ctx.arc(x + r * 0.45, y + r * 0.5, r * 0.55, 0, 6.28); ctx.fill()
        }
        // つやの光: 細長い光の筋と小さな点（面が平たいので小さく）
        ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.ellipse(c.x - Rq * 0.42, c.y - Rq * 0.5, Rq * 0.2, Rq * 0.05, -0.75, 0, 6.28); ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(c.x + Rq * 0.3, c.y + Rq * 0.42, Rq * 0.12, Rq * 0.035, -0.75, 0, 6.28); ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(c.x - Rq * 0.18, c.y - Rq * 0.62, Math.max(1.5, Rq * 0.03), 0, 6.28); ctx.fill()
        ctx.restore()
        ctx.beginPath(); smooth(P); ctx.lineWidth = 1.2; ctx.strokeStyle = hexA(col[2], 0.55); ctx.stroke()
        ctx.restore()
      }
    }
    return S
  })()

  // ---- プチプチ: シートの泡を押してつぶす。ゆっくり押すほど大きく明るく鳴る・なぞるとまとめてつぶれる ----
  TOYS.wrap = (() => {
    let B = [], rb = 16, renewAt = 0, appear = 0, spr = null
    const press = new Map()
    const S = { ready: false, get bubbles() { return B } }
    S.init = () => {
      B = []; press.clear(); rb = view.w * 0.058; renewAt = 0; appear = 1
      const dx = rb * 2.3, dy = dx * 0.866, f = floor, m = rb * 1.05
      const cols = Math.floor((f.x1 - f.x0 - m * 2) / dx) + 1, rows = Math.floor((f.y1 - f.y0 - m * 2) / dy) + 1
      const ox = (f.x0 + f.x1) / 2 - (cols - 1) * dx / 2 - dx / 4, oy = (f.y0 + f.y1) / 2 - (rows - 1) * dy / 2
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = ox + c * dx + (r % 2 ? dx / 2 : 0), y = oy + r * dy, q = { x, y }
        if (x < f.x0 + m || x > f.x1 - m || clampPt(q, m)) continue
        B.push({ x, y, r: rb * rnd(0.93, 1.05), st: 0, pr: 0, th: rnd(0.07, 0.24), seed: Math.floor(Math.random() * 3), pid: null, flash: 0 })
      }
      sprites(); S.ready = true
    }
    // 泡の絵は先に焼いておく（つぶれていない泡1つと、つぶれた泡3つ）
    function sprites() {
      const sz = Math.ceil(rb * 2.8 * DPR), mk = () => { const c = document.createElement('canvas'); c.width = c.height = sz; const g = c.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(rb * 1.4, rb * 1.4); return [c, g] }
      const [a, g] = mk(), r = rb
      g.fillStyle = 'rgba(0,0,0,.16)'; g.beginPath(); g.ellipse(r * 0.14, r * 0.18, r * 1.02, r * 0.98, 0, 0, 6.28); g.fill()
      const d = g.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.05, 0, 0, r); d.addColorStop(0, 'rgba(255,255,255,.42)'); d.addColorStop(0.65, 'rgba(255,255,255,.08)'); d.addColorStop(1, 'rgba(210,228,245,.26)')
      g.fillStyle = d; g.beginPath(); g.arc(0, 0, r, 0, 6.28); g.fill()
      g.lineWidth = r * 0.08; g.strokeStyle = 'rgba(255,255,255,.5)'; g.stroke()
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = r * 0.1; g.beginPath(); g.arc(0, 0, r * 0.86, 0.1, 1.9); g.stroke()
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(-r * 0.36, -r * 0.4, r * 0.28, r * 0.13, -0.7, 0, 6.28); g.fill()
      g.beginPath(); g.arc(r * 0.35, r * 0.3, r * 0.06, 0, 6.28); g.fill()
      const pops = []
      for (let k = 0; k < 3; k++) {
        const [c, h] = mk(); h.beginPath()
        for (let i = 0; i < 9; i++) { const an = i / 9 * 6.28, rr = r * rnd(0.72, 0.95); h[i ? 'lineTo' : 'moveTo'](Math.cos(an) * rr, Math.sin(an) * rr) }
        h.closePath(); h.fillStyle = 'rgba(255,255,255,.08)'; h.fill(); h.lineWidth = 1; h.strokeStyle = 'rgba(255,255,255,.26)'; h.stroke()
        h.strokeStyle = 'rgba(255,255,255,.32)'
        for (let i = 0; i < 3; i++) { const a0 = rnd(0, 6.28), a1 = a0 + rnd(1.6, 3.2); h.beginPath(); h.moveTo(Math.cos(a0) * r * 0.7, Math.sin(a0) * r * 0.7); h.quadraticCurveTo(rnd(-r, r) * 0.3, rnd(-r, r) * 0.3, Math.cos(a1) * r * 0.7, Math.sin(a1) * r * 0.7); h.stroke() }
        pops.push(c)
      }
      spr = { a, pops, sz: sz / DPR }
    }
    function at(x, y) { let best = null, bd = 1e9; for (const b of B) { const d = Math.hypot(b.x - x, b.y - y); if (d < b.r * 1.12 && d < bd) { bd = d; best = b } } return best }
    // つぶす。n（0〜1）が大きいほど大きく明るい。小さい泡ほど高い
    function pop(b, n) {
      if (b.st) return
      b.st = 1; b.pid = null; b.pr = 0; b.flash = 1
      play(pick(POP), { gain: 0.1 + 0.72 * Math.pow(n, 1.2), rate: Math.pow(rb / b.r, 1.2) * rnd(0.94, 1.06) * (0.9 + 0.18 * n), pan: panX(b.x), lp: 2500 + 15500 * Math.pow(n, 0.8) })
      if (n > 0.5) play(pick(CRINKLE), { gain: 0.05 * n, rate: rnd(1, 1.2), pan: panX(b.x), lp: 7000, off: rnd(0, 0.08), dur: 0.07, verb: 0, soft: 1 })
      window.__toyPops = (window.__toyPops || 0) + 1
      if (!renewAt && B.every(q => q.st)) renewAt = nowMs() + 1100
    }
    S.pop = pop
    S.hitAt = (x, y) => at(x, y)
    // 上に物が落ちた: 当たった所の泡がつぶれる（強いほど大きく）
    S.press = (x, y, r, imp) => {
      const n = cl((imp - 60) / 1200, 0.2, 1); let k = 0
      for (const b of B) if (!b.st && b.pid == null && Math.hypot(b.x - x, b.y - y) < r + b.r * 0.4 && k++ < 6) pop(b, n * rnd(0.85, 1.05))
    }
    // 上を速く転がった玉: 真下の泡がつぶれて、少し減速する
    S.roll = (m, sp) => {
      if (sp < 350) return
      for (const b of B) if (!b.st && b.pid == null && Math.hypot(b.x - m.x, b.y - m.y) < b.r * 0.9) { pop(b, cl(sp / 3000, 0.2, 0.5)); m.vx *= 0.9; m.vy *= 0.9 }
    }
    S.down = (id, x, y) => {
      const b = at(x, y), p = { b: null, t0: nowMs(), x, y, hist: [[nowMs(), x, y]], acc: 0, over: new Set() }
      press.set(id, p)
      if (b && !b.st && b.pid == null) { b.pid = id; p.b = b; p.over.add(b) }
      // つぶれた所を押すと、シートが小さくしわっと鳴る
      else if (b) play(pick(CRINKLE), { gain: 0.07, rate: rnd(0.9, 1.1), pan: panX(x), lp: 5000, off: rnd(0, 0.1), dur: 0.12, verb: 0, soft: 1 })
    }
    S.move = (id, x, y) => {
      const p = press.get(id); if (!p) return
      const px = p.x, py = p.y, dist = Math.hypot(x - px, y - py); p.x = x; p.y = y; pushHist(p, x, y)
      const [vx, vy] = fingerVel(p.hist), sp = Math.hypot(vx, vy) / view.s
      // 前の位置から今の位置までの線に一番近い所
      const near = b => { const L = dist * dist; let t = L ? ((b.x - px) * (x - px) + (b.y - py) * (y - py)) / L : 1; t = cl(t, 0, 1); return Math.hypot(b.x - (px + (x - px) * t), b.y - (py + (y - py) * t)) }
      // 押している泡から指がずれた: 強く押していればつぶれ、浅ければ戻る
      if (p.b && Math.hypot(p.b.x - x, p.b.y - y) > p.b.r * 0.85) { const b = p.b; p.b = null; if (b.pr > 0.45) pop(b, b.pr * 0.6); else b.pid = null }
      // なぞった所の泡: ゆっくりなら押し込み、速いほど軽くつぶれる（取りこぼしもある）
      for (const b of B) {
        if (b.st || p.over.has(b) || near(b) > b.r * 0.8) continue
        p.over.add(b)
        if (sp < 220 && !p.b && b.pid == null) { b.pid = id; p.b = b; p.t0 = nowMs(); continue }
        if (Math.random() < cl(1.2 - sp / 8000, 0.5, 1)) pop(b, cl(0.6 - sp / 12000, 0.2, 0.6) * rnd(0.8, 1.1))
      }
      for (const b of p.over) if (Math.hypot(b.x - x, b.y - y) > b.r * 1.3 && b !== p.b) p.over.delete(b)
      // つぶれたシートの上をこする音: 速いほど大きく明るい
      p.acc += dist
      if (p.acc > view.w * 0.08 && sp > 60) { p.acc = 0; const n = cl(sp / 1500, 0, 1); play(pick(CRINKLE), { gain: 0.03 + 0.12 * n, rate: rnd(0.9, 1.05) * (0.9 + 0.25 * n), pan: panX(x), lp: 2500 + 9000 * n, off: rnd(0, 0.15), dur: rnd(0.05, 0.1), verb: 0, soft: 1 }) }
    }
    S.up = (id, cancel) => {
      const p = press.get(id); if (!p) return; press.delete(id)
      const b = p.b; if (!b) return
      // 指を離した時に押していた泡はつぶれる（短く押したほど小さい音）
      if (!cancel) pop(b, 0.3 + 0.5 * b.pr); else b.pid = null
    }
    S.cancel = () => { for (const id of [...press.keys()]) S.up(id, true) }
    S.step = dt => {
      const now = nowMs()
      for (const p of press.values()) {
        const b = p.b; if (!b || b.st) continue
        b.pr = Math.min(1, b.pr + dt / b.th)
        // 押し続けて限界まで来たら、大きく鳴ってつぶれる
        if (b.pr >= 1) { pop(b, 0.85 + 0.15 * Math.random()); p.b = null }
      }
      for (const b of B) { if (b.flash) b.flash = Math.max(0, b.flash - dt * 7); if (b.pid == null && b.pr && !b.st) b.pr = Math.max(0, b.pr - dt * 6) }
      if (appear) appear = Math.max(0, appear - dt * 3)
      if (renewAt && now > renewAt) { S.init(); play(pick(CRINKLE), { gain: 0.2, rate: 0.9, pan: 0, lp: 6000, verb: 0 }) }
    }
    S.busy = () => press.size > 0 || appear > 0 || renewAt > 0 || B.some(b => b.flash || (b.pr && !b.st))
    S.ver = () => B.length
    S.remap = (mp, kx, ky) => {
      S.cancel()
      if (Math.abs(kx - ky) > 0.02) { S.init(); return }
      for (const b of B) { [b.x, b.y] = mp(b.x, b.y); b.r *= kx }
      rb *= kx; sprites()
    }
    S.draw = () => {
      if (!spr) sprites()
      const f = floor, sy = appear * view.h * 0.12
      ctx.save(); ctx.globalAlpha = 1 - appear; ctx.translate(0, -sy)
      // シート
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(f.x0 + 3, f.y0 + 3, f.x1 - f.x0 - 6, f.y1 - f.y0 - 6, f.cr) : ctx.rect(f.x0 + 3, f.y0 + 3, f.x1 - f.x0 - 6, f.y1 - f.y0 - 6)
      const sh = ctx.createLinearGradient(f.x0, f.y0, f.x1, f.y1); sh.addColorStop(0, 'rgba(240,248,255,.2)'); sh.addColorStop(0.5, 'rgba(240,248,255,.1)'); sh.addColorStop(1, 'rgba(240,248,255,.18)')
      ctx.fillStyle = sh; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.stroke()
      const S2 = spr.sz
      for (const b of B) {
        const k = b.r / rb
        if (b.st) ctx.drawImage(spr.pops[b.seed], b.x - S2 / 2 * k, b.y - S2 / 2 * k, S2 * k, S2 * k)
        else if (b.pr > 0) {
          // 押されている泡: 平たく広がり、光が細る
          const s = k * (1 + 0.14 * b.pr)
          ctx.globalAlpha = (1 - appear) * (1 - 0.35 * b.pr); ctx.drawImage(spr.a, b.x - S2 / 2 * s, b.y - S2 / 2 * s, S2 * s, S2 * s); ctx.globalAlpha = 1 - appear
          ctx.fillStyle = `rgba(0,0,0,${0.16 * b.pr})`; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.55 * b.pr, 0, 6.28); ctx.fill()
          ctx.strokeStyle = `rgba(255,255,255,${0.5 * b.pr})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * s / k * 0.98, 0, 6.28); ctx.stroke()
        } else ctx.drawImage(spr.a, b.x - S2 / 2 * k, b.y - S2 / 2 * k, S2 * k, S2 * k)
        if (b.flash) { ctx.strokeStyle = `rgba(255,255,255,${0.5 * b.flash})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (1.5 - 0.5 * b.flash), 0, 6.28); ctx.stroke() }
      }
      ctx.restore()
    }
    return S
  })()

  // ---- 積み木: 回る直方体。すべらせる・はじく・持ち上げて積む ----
  TOYS.block = (() => {
    const bl = [], grips = new Map(), K = 0.5
    let U = 20
    const KINDS = [[1, 1], [2, 1], [1, 1], [2, 1], [1, 1], [2, 1], [1, 1], [2, 1]]
    const PAINT = [null, '#c8463c', '#3d6fb5', null, '#e2b33a', '#4f9a5a', null, '#c8463c']
    const S = { ready: false, blocks: bl }
    const inertia = b => (b.hw * b.hw + b.hh * b.hh) / 3
    function corners(b) { const c = Math.cos(b.a), s = Math.sin(b.a); return [[b.hw, b.hh], [-b.hw, b.hh], [-b.hw, -b.hh], [b.hw, -b.hh]].map(([x, y]) => [b.x + x * c - y * s, b.y + x * s + y * c]) }
    function contains(b, x, y, m = 0) { const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dy = y - b.y, lx = dx * c + dy * s, ly = -dx * s + dy * c; return Math.abs(lx) <= b.hw + m && Math.abs(ly) <= b.hh + m }
    function mkB(i) {
      const [a, c] = KINDS[i % KINDS.length]
      const b = { x: rnd(floor.x0 + U * 3, floor.x1 - U * 3), y: rnd(floor.y0 + U * 3, floor.y1 - U * 3), a: rnd(-0.5, 0.5), vx: 0, vy: 0, va: 0, z: U * (4 + i * 1.5), vz: 0, hw: a * U, hh: c * U, th: U * 1.5, paint: PAINT[i % PAINT.length], seed: Math.random(), held: false, acc: 0, i }
      bl.push(b); return b
    }
    S.init = () => { bl.length = 0; grips.clear(); U = view.w * 0.07; for (let i = 0; i < cl(save.nb, 1, 8); i++) mkB(i); S.ready = true }
    S.setCount = n => { n = cl(n, 1, 8); while (bl.length < n) mkB(bl.length); while (bl.length > n) { const b = bl.pop(); for (const [id, g] of grips) if (g.b === b) grips.delete(id) } save.nb = n; store(); $('#nTxt').textContent = n }
    S.count = () => bl.length
    // 下にある積み木の上面（中心が乗っている物の中で一番高い所）
    function support(b) { let z = 0, s = null; for (const o of bl) { if (o === b) continue; const top = o.z + o.th; if (top <= b.z + 1 && top > z && contains(o, b.x, b.y)) { z = top; s = o } } return [z, s] }
    function topAll(b) { let z = 0; for (const o of bl) if (o !== b) z = Math.max(z, o.z + o.th); return z }
    function land(b, imp, onBlock) {
      const t = T()
      if (b.inS && !onBlock) { slimeLand(b, imp, 'b' + b.i); b.vz = 0; b.vx *= 0.5; b.vy *= 0.5; return }
      if (imp > 50 && !onBlock) onLand(b.x, b.y, Math.max(b.hw, b.hh) * 0.9, imp)
      if (imp > 50) {
        if (onBlock) hit('bs' + b.i, KNOCK, imp, { v0: 30, v1: 1300, max: 0.85, rate: 1.15, pan: panX(b.x), lp0: 3000, lp1: 14000 })
        else hit('bf' + b.i, t.hit, imp * 0.9, { v0: 40, v1: 1500, max: 0.95 * t.vol, rate: t.hitRate * 0.8, pan: panX(b.x), layer: [WOOD, 0.45, 1.25] })
      }
      b.vz = imp > 220 ? -b.vz * 0.22 : 0
      if (imp > 220) b.va += rnd(-1, 1) * imp * 0.002
      b.vx *= 0.85; b.vy *= 0.85
    }
    function walls(b) {
      const t = T(), I = inertia(b); let hitV = 0
      for (const p of corners(b)) {
        const q = { x: p[0], y: p[1] }, n = clampPt(q); if (!n) continue
        b.x += q.x - p[0]; b.y += q.y - p[1]
        if (b.held) continue
        const rx = p[0] - b.x, ry = p[1] - b.y, vn = (b.vx - b.va * ry) * n[0] + (b.vy + b.va * rx) * n[1]
        if (vn >= 0) continue
        const rn = rx * n[1] - ry * n[0], j = -(1 + 0.35) * vn / (1 + rn * rn / I)
        b.vx += j * n[0]; b.vy += j * n[1]; b.va += rn * j / I; hitV = Math.max(hitV, -vn)
      }
      if (hitV) hit('bw' + b.i, t.wall, hitV / view.s, { v0: 30, v1: 1600, max: 0.75 * t.vol, rate: t.wallRate * 0.85, pan: panX(b.x), layer: [WOOD, 0.35, 1.2] })
    }
    // 積み木どうし: 分離軸で重なりの一番浅い向きを探し、角の当たった所で押し返す（回りも付く）
    function collide(A, B) {
      if (Math.abs(A.z - B.z) > Math.min(A.th, B.th) * 0.6) return
      if (Math.hypot(A.x - B.x, A.y - B.y) > Math.hypot(A.hw, A.hh) + Math.hypot(B.hw, B.hh)) return
      const ca = corners(A), cb = corners(B), axes = [[Math.cos(A.a), Math.sin(A.a)], [-Math.sin(A.a), Math.cos(A.a)], [Math.cos(B.a), Math.sin(B.a)], [-Math.sin(B.a), Math.cos(B.a)]]
      let best = 1e9, n = null
      for (const [ax, ay] of axes) {
        let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9
        for (const p of ca) { const d = p[0] * ax + p[1] * ay; a0 = Math.min(a0, d); a1 = Math.max(a1, d) }
        for (const p of cb) { const d = p[0] * ax + p[1] * ay; b0 = Math.min(b0, d); b1 = Math.max(b1, d) }
        const o = Math.min(a1, b1) - Math.max(a0, b0); if (o <= 0) return
        if (o < best) { best = o; n = [ax, ay] }
      }
      if ((B.x - A.x) * n[0] + (B.y - A.y) * n[1] < 0) n = [-n[0], -n[1]]
      const pts = cb.filter(p => contains(A, p[0], p[1], 0.5)).concat(ca.filter(p => contains(B, p[0], p[1], 0.5)))
      const P = pts.length ? pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]) : [(A.x + B.x) / 2, (A.y + B.y) / 2]
      const ima = A.held ? 0 : 1, imb = B.held ? 0 : 1, iIa = ima / inertia(A), iIb = imb / inertia(B), sm = ima + imb; if (!sm) return
      A.x -= n[0] * best * ima / sm; A.y -= n[1] * best * ima / sm; B.x += n[0] * best * imb / sm; B.y += n[1] * best * imb / sm
      const rax = P[0] - A.x, ray = P[1] - A.y, rbx = P[0] - B.x, rby = P[1] - B.y
      const vn = ((B.vx - B.va * rby) - (A.vx - A.va * ray)) * n[0] + ((B.vy + B.va * rbx) - (A.vy + A.va * rax)) * n[1]
      if (vn >= 0) return
      const ran = rax * n[1] - ray * n[0], rbn = rbx * n[1] - rby * n[0], j = -(1 + 0.25) * vn / (ima + imb + ran * ran * iIa + rbn * rbn * iIb)
      A.vx -= j * n[0] * ima; A.vy -= j * n[1] * ima; A.va -= ran * j * iIa; B.vx += j * n[0] * imb; B.vy += j * n[1] * imb; B.va += rbn * j * iIb
      // 木どうしの「カチッ」: 速いほど大きく明るい
      hit('bb' + Math.min(A.i, B.i) + '-' + Math.max(A.i, B.i), CLICK, -vn / view.s, { v0: 25, v1: 1400, max: 0.7, rate: 1.45, pan: panX(P[0]), lp0: 4000, lp1: 14000 })
    }
    // すべる音: 床の弱い打音の頭から短い粒を、速さに合わせて重ねる
    function slide(b, sp, dt) {
      if (sp < 30 || b.inS) { b.acc = 0; return }
      const t = T(), n = cl(sp / 1200, 0, 1), fade = cl((sp - 30) / 80, 0, 1), before = b.acc
      b.acc += dt * (10 + sp * 0.03)
      while (b.acc >= 1) {
        const f = cl((1 - before) / Math.max(1e-6, b.acc - before), 0, 1); b.acc -= rnd(0.7, 1.3)
        play(t.roll, { gain: (0.04 + 0.16 * Math.pow(n, 0.9)) * fade * t.vol, rate: t.rollRate * 0.7 * rnd(0.92, 1.08), pan: panX(b.x), lp: t.rollLP * 0.8 + 2500 * n, off: rnd(0.004, 0.04), dur: rnd(0.04, 0.07), verb: 0, soft: 1, delay: subT + f * dt })
      }
    }
    function at(x, y) {
      const order = bl.slice().sort((p, q) => (q.y + q.z * 0.8) - (p.y + p.z * 0.8))
      for (const b of order) if (contains(b, x, y + (b.z + b.th) * K, U * 0.25)) return b
      return null
    }
    S.hitAt = (x, y) => at(x, y)
    S.down = (id, x, y) => {
      const b = at(x, y), now = nowMs()
      if (!b || b.held) return
      b.held = true; b.vx = b.vy = b.va = b.vz = 0
      grips.set(id, { b, x0: x, y0: y, x, y, gx: b.x - x, gy: b.y - y, t0: now, hist: [[now, x, y]], moved: false, lifted: false, sx: x, sy: y, st: now })
    }
    S.move = (id, x, y) => {
      const g = grips.get(id); if (!g) return
      g.x = x; g.y = y; pushHist(g, x, y); const now = nowMs()
      if (Math.hypot(x - g.x0, y - g.y0) > 8) g.moved = true
      if (Math.hypot(x - g.sx, y - g.sy) > 5) { g.sx = x; g.sy = y; g.st = now }
    }
    S.up = (id, cancel) => {
      const g = grips.get(id); if (!g) return; grips.delete(id)
      const b = g.b; b.held = false
      if (cancel) { b.vx = b.vy = b.va = 0; return }
      const [vx, vy] = throwVel(g)
      if (!g.moved && !g.lifted && nowMs() - g.t0 < 320) { flick(b, g.x0, g.y0 + (b.z + b.th) * K); return }
      if (g.lifted) { b.vx = vx * 0.85; b.vy = vy * 0.85; b.vz = Math.min(900, Math.hypot(vx, vy) * 0.18) * view.s; b.va += rnd(-0.5, 0.5) * Math.hypot(vx, vy) / view.s * 0.003 }
      else { b.vx = vx; b.vy = vy }
    }
    S.cancel = () => { for (const id of [...grips.keys()]) S.up(id, true) }
    // はじく: 指から積み木の中心へ。端をはじくほど回る
    function flick(b, x, y) {
      const c = Math.cos(b.a), s = Math.sin(b.a), lx = (x - b.x) * c + (y - b.y) * s, ly = -(x - b.x) * s + (y - b.y) * c
      // 指に近い面を押す: 面の向きに押し出し、当たった所が中心からずれた分だけ回る
      let nx, ny
      if (Math.abs(lx) / b.hw > Math.abs(ly) / b.hh) { nx = -Math.sign(lx) || 1; ny = 0 } else { nx = 0; ny = -Math.sign(ly) || 1 }
      const wx = nx * c - ny * s, wy = nx * s + ny * c, rx = x - b.x, ry = y - b.y, I = inertia(b), rn = rx * wy - ry * wx
      const v = 620 * view.s, J = v / (1 + rn * rn / I * 0.5)
      b.vx = wx * J; b.vy = wy * J; b.va = rn * J / I
      play(pick(WOOD), { gain: 0.17, rate: 1.9 * rnd(0.96, 1.04), pan: panX(b.x), lp: 8000, verb: 0 })
    }
    S.flick = flick
    S.circle = (m, key) => {
      for (const b of bl) {
        if (Math.abs(m.z - b.z) > b.th * 0.8) continue
        const c = Math.cos(b.a), s = Math.sin(b.a), dx0 = m.x - b.x, dy0 = m.y - b.y, lx = dx0 * c + dy0 * s, ly = -dx0 * s + dy0 * c
        if (Math.abs(lx) > b.hw + m.r || Math.abs(ly) > b.hh + m.r) continue
        let nx, ny, pen, px = cl(lx, -b.hw, b.hw), py = cl(ly, -b.hh, b.hh)
        const ix = Math.abs(lx) <= b.hw && Math.abs(ly) <= b.hh
        if (ix) { if (b.hw - Math.abs(lx) < b.hh - Math.abs(ly)) { nx = Math.sign(lx) || 1; ny = 0; pen = b.hw - Math.abs(lx) + m.r; px = nx * b.hw } else { nx = 0; ny = Math.sign(ly) || 1; pen = b.hh - Math.abs(ly) + m.r; py = ny * b.hh } }
        else { const dx = lx - px, dy = ly - py, d = Math.hypot(dx, dy); if (d >= m.r) continue; nx = dx / d; ny = dy / d; pen = m.r - d }
        const wx = nx * c - ny * s, wy = nx * s + ny * c, Px = b.x + px * c - py * s, Py = b.y + px * s + py * c
        const im = m.held ? 0 : 1, ib = b.held ? 0 : 0.5, iI = ib / inertia(b), sm = im + ib; if (!sm) continue
        m.x += wx * pen * im / sm; m.y += wy * pen * im / sm; b.x -= wx * pen * ib / sm; b.y -= wy * pen * ib / sm
        const rx = Px - b.x, ry = Py - b.y, vn = (m.vx - (b.vx - b.va * ry)) * wx + (m.vy - (b.vy + b.va * rx)) * wy
        if (vn >= 0) continue
        const rn = rx * wy - ry * wx, j = -(1 + 0.5) * vn / (im + ib + rn * rn * iI)
        m.vx += j * wx * im; m.vy += j * wy * im; b.vx -= j * wx * ib; b.vy -= j * wy * ib; b.va -= rn * j * iI
        // ガラスが木に当たる「コツ」: 速いほど大きく明るい
        hit('mb' + key + '-' + b.i, CLICK, -vn / view.s, { v0: 25, v1: 1400, max: 0.7, rate: 1.6, pan: panX(Px), lp0: 4000, lp1: 14000, layer: ['gl1', 0.35, 1.4] })
      }
    }
    function knock(x, y) { if (trayKnock(x, y)) S.hop(x, y) }
    S.hop = (x, y) => {
      for (const b of bl) {
        if (b.held) continue
        const k = Math.max(0, 1 - Math.hypot(b.x - x, b.y - y) / view.w * 1.6)
        if (k > 0) { b.vz = Math.max(b.vz, (160 + 380 * k) * view.s); b.vx += rnd(-60, 60) * k * view.s; b.vy += rnd(-60, 60) * k * view.s; b.va += rnd(-3, 3) * k }
      }
    }
    S.knock = knock
    S.step = dt => {
      const sc = view.s, now = nowMs()
      // 指で持っている積み木: 指を追う。動かさず押し続けると持ち上がる
      for (const g of grips.values()) {
        const b = g.b, tx = g.x + g.gx, ty = g.y + g.gy, k = Math.min(1, dt * 28)
        const nx = b.x + (tx - b.x) * k, ny = b.y + (ty - b.y) * k
        b.vx = (nx - b.x) / Math.max(dt, 1e-3); b.vy = (ny - b.y) / Math.max(dt, 1e-3); b.x = nx; b.y = ny
        if (!g.moved && now - g.t0 > 320) g.lifted = true
        if (g.moved && now - g.st > 450) g.lifted = true
        const zT = g.lifted ? topAll(b) + U * 0.6 : support(b)[0]
        b.z += (zT - b.z) * Math.min(1, dt * 10)
        walls(b)
      }
      for (const b of bl) {
        if (b.held) continue
        const [fz, sup] = support(b)
        if (b.z > fz + 0.01 || b.vz > 0) {
          b.vz -= G * sc * dt; b.z += b.vz * dt
          if (b.z <= fz) { const imp = -b.vz / sc; b.z = fz; land(b, imp, !!sup) }
        } else { b.z = fz; b.vz = 0 }
        if (b.z <= fz + 0.01) {
          // 下の積み木と一緒に動く
          if (sup) { const k = Math.min(1, dt * 20); b.vx += (sup.vx - b.vx) * k; b.vy += (sup.vy - b.vy) * k }
          const k = Math.exp(-3.2 * dt); b.vx *= k; b.vy *= k
          const v = Math.hypot(b.vx, b.vy), dec = 260 * sc * dt
          if (v > 0) { const q = Math.max(0, v - dec) / v; b.vx *= q; b.vy *= q }
          b.va *= Math.exp(-4 * dt); b.va = Math.sign(b.va) * Math.max(0, Math.abs(b.va) - 6 * dt)
          slide(b, Math.hypot(b.vx, b.vy) / sc, dt)
        }
        b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt
        walls(b)
        if (Math.hypot(b.vx, b.vy) < 2 && Math.abs(b.va) < 0.03 && b.z <= fz + 0.01 && !(sup && (sup.vx || sup.vy))) { b.vx = b.vy = b.va = 0 }
      }
      for (let i = 0; i < bl.length; i++) for (let j = i + 1; j < bl.length; j++) collide(bl[i], bl[j])
      for (const b of bl) for (const p of corners(b)) { const q = { x: p[0], y: p[1] }; if (clampPt(q)) { b.x += q.x - p[0]; b.y += q.y - p[1] } }
    }
    S.busy = () => grips.size > 0 || bl.some(b => b.vx || b.vy || b.va || b.vz || b.z > support(b)[0] + 0.01)
    S.ver = () => bl.length
    S.remap = (mp, kx) => {
      S.cancel(); U *= kx
      for (const b of bl) { [b.x, b.y] = mp(b.x, b.y); b.hw *= kx; b.hh *= kx; b.th *= kx; b.z *= kx }
    }
    function shade(hex, k) { const n = parseInt(hex.slice(1), 16); return `rgb(${Math.round((n >> 16) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})` }
    S.draw = pred => {
      // 影は床に落ちる。高いほど離れて薄い
      for (const b of bl.filter(pred || (() => true))) {
        const off = U * 0.22 + b.z * 0.5, a = 0.34 / (1 + b.z / U * 0.4)
        ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.beginPath(); corners(b).forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0] + off, p[1] + off * 0.9)); ctx.closePath(); ctx.fill()
        ctx.fillStyle = `rgba(0,0,0,${a * 0.4})`; ctx.beginPath(); corners({ ...b, hw: b.hw * 1.12, hh: b.hh * 1.12 }).forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0] + off * 1.2, p[1] + off * 1.1)); ctx.closePath(); ctx.fill()
      }
      // 奥から手前へ（積んだ物は上が後）
      const order = bl.filter(pred || (() => true)).sort((p, q) => (p.y + p.z * 0.8) - (q.y + q.z * 0.8))
      for (const b of order) {
        const cs = corners(b), zb = b.z * K, zt = (b.z + b.th) * K, base = b.paint || '#d8ae78'
        // 横の面: 手前（下）を向いている辺だけ
        for (let i = 0; i < 4; i++) {
          const p = cs[i], q = cs[(i + 1) % 4], my = (p[1] + q[1]) / 2 - b.y, mx = (p[0] + q[0]) / 2 - b.x
          if (my <= 0.01) continue
          const l = Math.hypot(mx, my), lit = 0.62 + 0.14 * (mx / l)
          ctx.fillStyle = shade(base, lit); ctx.beginPath(); ctx.moveTo(p[0], p[1] - zb); ctx.lineTo(q[0], q[1] - zb); ctx.lineTo(q[0], q[1] - zt); ctx.lineTo(p[0], p[1] - zt); ctx.closePath(); ctx.fill()
          ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1; ctx.stroke()
        }
        // 上の面と木目
        ctx.save(); ctx.translate(b.x, b.y - zt); ctx.rotate(b.a)
        const g = ctx.createLinearGradient(-b.hw, -b.hh, b.hw, b.hh); g.addColorStop(0, shade(base, 1.08)); g.addColorStop(1, shade(base, 0.92))
        ctx.fillStyle = g; ctx.beginPath(); ctx.rect(-b.hw, -b.hh, b.hw * 2, b.hh * 2); ctx.fill()
        ctx.save(); ctx.clip(); ctx.strokeStyle = b.paint ? 'rgba(0,0,0,.08)' : 'rgba(120,72,30,.32)'; ctx.lineWidth = 1
        for (let k = -3; k <= 3; k++) { const y0 = k * b.hh * 0.3 + (b.seed - 0.5) * b.hh * 0.4; ctx.beginPath(); ctx.moveTo(-b.hw, y0); ctx.bezierCurveTo(-b.hw * 0.3, y0 + b.hh * 0.12 * Math.sin(b.seed * 9 + k), b.hw * 0.3, y0 - b.hh * 0.1, b.hw, y0 + b.hh * 0.05 * k); ctx.stroke() }
        ctx.restore()
        ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-b.hw + 1, b.hh - 1); ctx.lineTo(-b.hw + 1, -b.hh + 1); ctx.lineTo(b.hw - 1, -b.hh + 1); ctx.stroke()
        ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; ctx.strokeRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2)
        ctx.restore()
      }
    }
    return S
  })()

  // ======== 組み合わせ: 同じトレーに置いた物どうし ========
  // 何もない所を叩く: トレーが1回鳴り、置いてある物が全部跳ねる
  function knockAll(x, y) {
    if (!trayKnock(x, y)) return
    if (ON('marble')) marbleHop(x, y)
    if (ON('block')) TOYS.block.hop(x, y)
    if (ON('slime')) TOYS.slime.hop(x, y)
  }
  // 物が床に落ちた: 下にプチプチがあればつぶれる
  function onLand(x, y, r, imp) { if (ON('wrap') && TOYS.wrap.ready) TOYS.wrap.press(x, y, r, imp) }
  // スライムの中に落ちた: 跳ねずに沈み、べちゃでなく低い「ぬちゃ」
  function slimeLand(o, imp, key) { if (imp > 40) hit('sl' + key, { l: SL.deep, m: ['s4', 's15', 'f4'], x: 0.55 }, imp, { v0: 40, v1: 1400, max: 0.7, rate: 1.1, pan: panX(o.x), lp0: 1200, lp1: 8000 }) }
  function cross(dt) {
    const ms = ON('marble') ? marbles : [], Bk = ON('block') && TOYS.block.ready ? TOYS.block : null, Sl = ON('slime') && TOYS.slime.ready ? TOYS.slime : null, Wr = ON('wrap') && TOYS.wrap.ready ? TOYS.wrap : null
    if (Bk) ms.forEach((m, i) => Bk.circle(m, i))
    if (Sl) { ms.forEach((m, i) => Sl.sink(m, m.r, 'm' + i, dt)); if (Bk) for (const b of Bk.blocks) Sl.sink(b, Math.max(b.hw, b.hh) * 0.8, 'b' + b.i, dt) }
    else { for (const m of ms) m.inS = null; if (Bk) for (const b of Bk.blocks) b.inS = null }
    if (Wr) for (const m of ms) if (m.z === 0 && !m.inS) Wr.roll(m, Math.hypot(m.vx, m.vy) / view.s)
  }

  // ---- 描く ----
  const bg = document.createElement('canvas'), bgc = bg.getContext('2d'); let bgKey = ''
  function bake() {
    const img = imgs[save.tray], ok = img.complete && img.naturalWidth, key = [W, H, DPR, save.tray, ok].join()
    if (key === bgKey) return
    bgKey = key; bg.width = cv.width; bg.height = cv.height
    bgc.setTransform(DPR, 0, 0, DPR, 0, 0); bgc.fillStyle = '#1e1a17'; bgc.fillRect(0, 0, W, H)
    bgc.save(); bgc.shadowColor = 'rgba(0,0,0,.55)'; bgc.shadowBlur = 30; bgc.shadowOffsetY = 10
    if (ok) bgc.drawImage(img, view.x, view.y, view.w, view.h); else { bgc.fillStyle = '#8a5a3b'; bgc.fillRect(view.x, view.y, view.w, view.h) }
    bgc.restore()
  }
  function draw() {
    window.__toyDraws = (window.__toyDraws || 0) + 1
    bake()
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(bg, 0, 0)
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
    if (ON('wrap') && TOYS.wrap.ready) TOYS.wrap.draw()
    const slime = ON('slime') && TOYS.slime.ready, blk = ON('block') && TOYS.block.ready
    if (slime) {
      const inM = marbles.filter(m => m.inS); for (const m of inM) shadow(m); for (const m of inM) body(m)
      if (blk) TOYS.block.draw(b => b.inS)
      TOYS.slime.draw()
    }
    if (blk) TOYS.block.draw(slime ? (b => !b.inS) : null)
    const order = marbles.filter(m => !(slime && m.inS)).sort((a, b) => a.z - b.z)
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
    // 床に触れている所の小さく濃い影。浮くと消える
    const ca = 0.45 * Math.max(0, 1 - h * 2.5)
    if (ca > 0.01) { const k = ctx.createRadialGradient(m.x + m.r * 0.08, m.y + m.r * 0.1, 0, m.x + m.r * 0.08, m.y + m.r * 0.1, m.r * 0.75); k.addColorStop(0, `rgba(0,0,0,${ca})`); k.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = k; ctx.beginPath(); ctx.arc(m.x + m.r * 0.08, m.y + m.r * 0.1, m.r * 0.75, 0, 6.28); ctx.fill() }
  }
  function body(m, c2) {
    const ctx0 = ctx; if (c2) ctx = c2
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
    ctx = ctx0
  }

  // ---- ループ ----
  let last = performance.now(), drawnKey = '', frames = 0
  function loop(t) {
    requestAnimationFrame(loop)
    const dt = Math.min(0.033, (t - last) / 1000); last = t
    if ($('#vPlay').hidden) return
    if (W !== cv.clientWidth || H !== cv.clientHeight) resize()
    const ks = ['slime', 'wrap', 'block'].filter(ON)
    for (const k of ks) if (!TOYS[k].ready) TOYS[k].init()
    const n = Math.max(1, Math.ceil(dt / 0.006))
    for (let i = 0; i < n; i++) { subT = i * dt / n; if (ON('marble')) { holdStep(dt / n); step(dt / n) } for (const k of ks) TOYS[k].step(dt / n); cross(dt / n) }
    subT = 0
    const moving = (ON('marble') && (ptrs.size || marbles.some(m => m.vx || m.vy || m.vz || m.z > 0 || m.held))) || ks.some(k => TOYS[k].busy())
    const key = [W, H, save.tray, JSON.stringify(save.on), marbles.length, ks.map(k => TOYS[k].ver()).join('.'), imgs[save.tray].complete].join()
    if (moving || key !== drawnKey || frames < 3) { draw(); drawnKey = key; frames = moving ? 0 : frames + 1 }

  }

  // ---- UI ----
  const LANG = (Q.get('lang') || navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en'
  const UI = {
    ja: { sub: '触って鳴らす、音のおもちゃ箱', start: 'さわる', ear: 'イヤホンで聴くと、玉の位置が左右から聞こえます', hint: 'はじく・なぞる・押して持ち上げる', noTilt: 'この端末では傾きを使えません', how: ['ガラス玉: タップではじく。なぞると転がる。押し続けると持ち上がり、離すと落ちる', 'スライム: 押す。つまんで伸ばす。遠くまで引くとちぎれる。押し続けて持ち上げ、離すとべちゃっと落ちる', 'プチプチ: 押してつぶす。ゆっくり押すほど大きく鳴る。なぞるとまとめてつぶれる', '積み木: はじく・すべらせる。押し続けて持ち上げ、ほかの積み木の上で離すと積める', '下のボタンで、おもちゃをトレーに足す・もう一度押すと外す。いくつでも一緒に置ける', 'トレーの空いた所を叩くと、上の物が跳ねる。右下でトレーの素材と数を変えられる'], close: '閉じる', tilt: '傾ける',
      toys: { marble: 'ガラス玉', slime: 'スライム', wrap: 'プチプチ', block: '積み木' }, hints: { marble: 'はじく・なぞる・押して持ち上げる', slime: '押す・伸ばす・ちぎる', wrap: '押してつぶす・なぞってつぶす', block: 'はじく・すべらせる・積む' }, opt: 'トレー' },
    en: { sub: 'A box of toys you play by touch and sound', start: 'Touch', ear: 'With earphones you hear where each marble is', hint: 'Flick, drag, press to lift', noTilt: 'Tilt is not available on this device', how: ['Marbles: tap to flick, drag to roll, hold to lift and let go to drop', 'Slime: press it, pinch and stretch, pull far to tear, hold to lift and let go to splat', 'Bubble wrap: press to pop (press slowly for a louder pop), drag to pop many', 'Blocks: flick or slide them, hold to lift and let go on another block to stack', 'Tap a toy below to add it to the tray, tap again to remove it. Mix as many as you like', 'Tap the empty tray to make things hop. Change the tray and the count at the bottom right'], close: 'Close', tilt: 'Tilt',
      toys: { marble: 'Marbles', slime: 'Slime', wrap: 'Bubbles', block: 'Blocks' }, hints: { marble: 'Flick, drag, press to lift', slime: 'Press, stretch, tear', wrap: 'Press to pop, drag to pop', block: 'Flick, slide, lift and stack' }, opt: 'Tray' },
  }[LANG]
  document.documentElement.lang = LANG
  $('#tSub').textContent = UI.sub; $('#bStart').textContent = UI.start; $('#tEarT').textContent = UI.ear; $('#hint').textContent = UI.hint; $('#howBtn').textContent = UI.close; $('#bTilt').setAttribute('aria-label', UI.tilt); $('#bTilt').hidden = true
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
  $('#bAddB').onclick = () => { audioInit(); TOYS.block.setCount(TOYS.block.count() + 1); $('#nTxtB').textContent = TOYS.block.count() }
  $('#bSubB').onclick = () => { audioInit(); TOYS.block.setCount(TOYS.block.count() - 1); $('#nTxtB').textContent = TOYS.block.count() }
  // 下の1段: 押すとそのおもちゃをトレーに足し、もう一度押すと外す。いくつでも一緒に置ける。トレーと数は右の「トレー」ボタンで開く
  if (save.hint && !save.hints.marble) save.hints.marble = Math.min(2, save.hint)
  document.querySelectorAll('#toys button').forEach(b => { b.querySelector('span').textContent = UI.toys[b.dataset.k]; b.addEventListener('click', () => { audioInit(); setOn(b.dataset.k, !ON(b.dataset.k)) }) })
  $('#bOpt').setAttribute('aria-label', UI.opt)
  $('#bOpt').onclick = () => { audioInit(); setOpts($('#opts').hidden) }
  function setOpts(on) {
    const o = $('#opts'); o.hidden = !on; $('#bOpt').classList.toggle('on', on); $('#bOpt').setAttribute('aria-expanded', on ? 'true' : 'false')
    if (on) o.style.bottom = (innerHeight - $('#bar').getBoundingClientRect().top + 6) + 'px'
  }
  let tiltAvail = false
  function dropMarbles() { marbles.length = 0; for (let i = 0; i < save.n; i++) { const m = addMarble(); m.z = R * (3 + i * 1.5) } }
  function setOn(k, v) {
    if (ON(k) === v) return
    // そのおもちゃを持っている指は放す
    for (const [id, o] of owners) if (o === k) owners.delete(id)
    if (k === 'marble') { for (const p of ptrs.values()) if (p.m) p.m.held = false; ptrs.clear() } else if (TOYS[k].ready) TOYS[k].cancel()
    save.on[k] = v
    // 足した物は上から落ちてくる。外した物はトレーから消える
    if (v) { if (k === 'marble') dropMarbles(); else TOYS[k].init(); save.last = k } else if (k === 'marble') marbles.length = 0
    store(); toyUI(); if (v) showHint()
  }
  // 確かめ用: 1つだけ置く
  function setOnly(k) { for (const j of ['marble', 'slime', 'wrap', 'block']) if (j !== k) setOn(j, false); setOn(k, true) }
  function toyUI() {
    document.querySelectorAll('#toys button').forEach(b => { const on = ON(b.dataset.k); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false') })
    $('#cntM').hidden = !ON('marble'); $('#cntB').hidden = !ON('block')
    $('#nTxt').textContent = marbles.length; $('#nTxtB').textContent = TOYS.block.ready ? TOYS.block.count() : save.nb
    $('#bTilt').hidden = !tiltAvail || !ON('marble')
    if (!ON('marble') && tiltOn) setTilt(false)
  }
  // 最初の操作の案内（おもちゃごとに2回まで。触ると消える）
  // 案内の幅は右上の操作（傾ける・音量）の手前まで
  function fitHint(h) { h.style.maxWidth = Math.max(120, $('#corner').getBoundingClientRect().left - 18) + 'px' }
  function showHint() { const h = $('#hint'); fitHint(h); h.textContent = UI.hints[save.last]; h.classList.remove('off'); h.hidden = (save.hints[save.last] || 0) >= 2 }
  $('#vol').value = Math.round(save.vol * 100)
  $('#vol').addEventListener('input', e => { save.vol = e.target.value / 100; save.mute = false; store(); if (A.master) A.master.gain.value = save.vol; muteIco() })
  function muteIco() { $('#bMute').style.opacity = save.mute ? 0.45 : 1; $('#bMute').setAttribute('aria-pressed', save.mute ? 'true' : 'false') }
  $('#bMute').onclick = () => { audioInit(); save.mute = !save.mute; store(); if (A.master) A.master.gain.value = save.mute ? 0 : save.vol; muteIco() }
  muteIco()
  $('#bHow').onclick = () => { $('#how').hidden = false }; $('#howBtn').onclick = () => { $('#how').hidden = true }
  // 傾き（スマホ）。iOS は押した時に許可を聞く
  $('#bTilt').onclick = async () => {
    audioInit()
    if (!tiltOn && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return say(UI.noTilt) } catch (e) { return say(UI.noTilt) } }
    setTilt(!tiltOn)
    // 1秒たってもセンサーの値が来なければ、使えない端末として戻す
    if (tiltOn) { tiltGot = false; setTimeout(() => { if (tiltOn && !tiltGot) { setTilt(false); say(UI.noTilt) } }, 1000) }
  }
  let tiltGot = false
  function setTilt(on) { tiltOn = on; $('#bTilt').classList.toggle('on', on); $('#bTilt').setAttribute('aria-pressed', on ? 'true' : 'false'); if (!on) tilt = { x: 0, y: 0 } }
  addEventListener('deviceorientation', e => { if (!tiltOn || e.gamma == null) return; tiltGot = true; tilt = { x: cl(e.gamma / 35, -1, 1), y: cl((e.beta - 30) / 35, -1, 1) } })
  // 短い知らせ（ヒントの場所を借りる）
  function say(t) { const h = $('#hint'); fitHint(h); h.textContent = t; h.hidden = false; h.classList.remove('off'); clearTimeout(say.t); say.t = setTimeout(() => h.classList.add('off'), 2200) }
  function hideHint() { const h = $('#hint'); if (!h.hidden && !h.classList.contains('off')) { h.classList.add('off'); save.hints[save.last] = (save.hints[save.last] || 0) + 1; store() } }
  $('#bStart').onclick = () => {
    audioInit(); $('#vTitle').hidden = true; $('#vPlay').hidden = false; resize(); waitUntil = performance.now() + 1500
    if (!marbles.length && ON('marble')) dropMarbles()
    tiltAvail = 'DeviceOrientationEvent' in window && (/iPhone|iPad|Android/i.test(navigator.userAgent) || !!Q.get('tilt'))
    for (const k of ['slime', 'wrap', 'block']) if (ON(k) && !TOYS[k].ready) TOYS[k].init()
    toyUI(); showHint()
  }
  addEventListener('visibilitychange', () => { if (!A.ctx) return; if (document.hidden) A.ctx.suspend(); else if (!$('#vPlay').hidden) A.ctx.resume() })
  addEventListener('pagehide', () => { if (A.ctx) A.ctx.suspend() })

  // タイトルの玉も、遊ぶ画面と同じガラス玉で描く
  function drawTitle() {
    const c = $('#tBalls'), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return
    const d = Math.min(2, window.devicePixelRatio || 1); c.width = Math.round(w * d); c.height = Math.round(h * d)
    const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0)
    const iw = h * 648 / 1152, r = iw * 0.075
    const pos = [[-0.13, 0.36, 0, 0.4], [0.06, 0.52, 1, 2.1], [-0.06, 0.68, 2, 4.0]]
    for (const [px, py, ti, rot] of pos) {
      const m = { x: w / 2 + px * iw * 1.6, y: py * h, z: 0, r, t: TINTS[ti], rot, dir: 0.6 + ti, seed: ti * 1.7 }
      const sh = g.createRadialGradient(m.x + r * 0.3, m.y + r * 0.3, r * 0.2, m.x + r * 0.3, m.y + r * 0.3, r * 1.15); sh.addColorStop(0, 'rgba(0,0,0,.45)'); sh.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = sh; g.beginPath(); g.arc(m.x + r * 0.3, m.y + r * 0.3, r * 1.15, 0, 6.28); g.fill()
      body(m, g)
    }
  }
  addEventListener('resize', () => { if (!$('#vTitle').hidden) drawTitle() })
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
  window.TOY = { marbles, A, TRAYS, TOYS, SND, setOn, setOnly, setOpts, ON, cross, get view() { return view }, get floor() { return floor }, setTray, setCount, flick, knock, step, play, render, get tiltOn() { return tiltOn } }
  requestAnimationFrame(t => { last = t; loop(t) })
  const need = Object.values(imgs); let got = 0
  const ready = () => { got++; if (got >= need.length && !window.__toyReady) { drawTitle(); $('#loading').style.opacity = 0; setTimeout(() => { $('#loading').style.display = 'none' }, 300); window.__toyReady = true } }
  need.forEach(i => { if (i.complete) ready(); else { i.onload = ready; i.onerror = ready } })
  setTimeout(() => { if (!window.__toyReady) { $('#loading').style.display = 'none'; window.__toyReady = true } }, 10000)
})()
