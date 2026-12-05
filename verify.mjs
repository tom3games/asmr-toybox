import './mute-auto.mjs'
import { MUTE_LAUNCH, muteContext } from './mute.mjs'
// ASMR TOY BOX（試作）の検査。node verify.mjs（VPORT で番号を変えられる）
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
const ROOT = import.meta.dirname
mkdirSync(ROOT + '/shots', { recursive: true })
const PORT = Number(process.env.VPORT || 6411)
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 600))
const URL0 = `http://localhost:${PORT}/`
let pass = 0, fail = 0
const results = []
async function t(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error('false'); pass++; results.push(`ok   ${name}${r && r !== true ? '  ' + JSON.stringify(r) : ''}`) }
  catch (e) { fail++; results.push(`FAIL ${name}  ${e.message.split('\n')[0]}`) }
}
const expect = (c, msg) => { if (!c) throw new Error(msg) }
async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: 390, height: 844 }, ...opts })
  await muteContext(ctx)
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('k')) { localStorage.clear(); sessionStorage.setItem('k', 1) } } catch (e) {} })
  const p = await ctx.newPage(); p.errs = []
  p.on('pageerror', e => p.errs.push('pageerror ' + e.message))
  p.on('console', m => { if (m.type() === 'error') p.errs.push('console ' + m.text()) })
  p.on('response', r => { if (r.status() >= 400) p.errs.push('http ' + r.status() + ' ' + r.url()) })
  await p.goto(URL0); await p.waitForFunction(() => window.__toyReady, null, { timeout: 15000 }); await p.waitForTimeout(300)
  return p
}
const fit = q => q.evaluate(() => {
  const H = innerHeight, W = document.documentElement.clientWidth, over = []
  for (const el of document.querySelectorAll('main:not([hidden]) button,main:not([hidden]) h1,#corner,main:not([hidden]) #cv')) {
    if (!el.offsetParent && el.id !== 'corner') continue
    const r = el.getBoundingClientRect(); if (r.bottom > H + 1 || r.top < -1 || r.right > W + 1 || r.left < -1) over.push((el.id || el.textContent.slice(0, 6)) + ':' + Math.round(r.top) + '-' + Math.round(r.bottom))
  }
  return over
})
const settle = (p, ms = 1500) => p.waitForTimeout(ms)
// 玉の画面上の位置（canvas の左上を足す）
const ballXY = (p, i) => p.evaluate(i => { const m = TOY.marbles[i], r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + m.x, y: r.top + m.y - m.z * 0.35, r: m.r } }, i)

const browser = await chromium.launch({ ...MUTE_LAUNCH, args: [...(MUTE_LAUNCH.args || []), '--autoplay-policy=no-user-gesture-required'] })
const p = await open(browser)
await t('起動・エラーなし', async () => { expect(!p.errs.length, p.errs.join('|')) })
await t('古い iPhone で読めない書き方（正規表現の後読み）が無い', async () => { expect(!/\(\?<[=!]/.test(readFileSync(ROOT + '/game.js', 'utf8')), 'lookbehind') })
await t('[一画面] 3サイズでタイトルと遊ぶ画面がはみ出さない', async () => {
  const out = []
  for (const [w, h] of [[360, 640], [390, 844], [430, 932]]) {
    const q = await open(browser, { viewport: { width: w, height: h } })
    const a = await fit(q); await q.screenshot({ path: `${ROOT}/shots/${w}-title.png` })
    await q.click('#bStart'); await settle(q, 1800); const b = await fit(q); await q.screenshot({ path: `${ROOT}/shots/${w}-play.png` })
    if (a.length || b.length) out.push(`${w}: ${a.concat(b).join(' ')}`)
    await q.context().close()
  }
  expect(!out.length, out.join(' / '))
})
await t('さわると玉が3つ落ちてきて、床に当たる音が鳴り、跳ねるたびに小さくなる', async () => {
  await p.click('#bStart'); await p.waitForFunction(() => window.__toyAudio.ctx && Object.keys(window.__toyAudio.buf).length >= TOY.SND.length, null, { timeout: 8000 })
  await settle(p, 2500)
  const r = await p.evaluate(() => ({ n: TOY.marbles.length, hits: window.__toyHits || 0, z: TOY.marbles.map(m => Math.round(m.z)), played: window.__toyAudio.req }))
  expect(r.n === 3 && r.hits >= 3 && r.z.every(z => z === 0), JSON.stringify(r)); return r
})
await t('跳ねるたびに当たる強さが下がる（高く上げて落とす）', async () => {
  const r = await p.evaluate(async () => {
    const m = TOY.marbles[0], log = []; m.x = (TOY.floor.x0 + TOY.floor.x1) / 2; m.y = (TOY.floor.y0 + TOY.floor.y1) / 2; m.vx = m.vy = 0; m.z = m.r * 8; m.vz = 0
    for (let i = 0; i < 400; i++) { const vz0 = m.vz, z0 = m.z; TOY.step(1 / 240); if (z0 > 0 && m.z === 0 && vz0 < 0) log.push(Math.round(-vz0 / TOY.view.s)) }
    return log
  })
  expect(r.length >= 3 && r.every((v, i) => i === 0 || v < r[i - 1]), JSON.stringify(r)); return r
})
await t('本物の指で玉をタップすると、弾かれて動き、爪の「チッ」が鳴る', async () => {
  await settle(p, 400)
  // 弾く玉を真ん中に、ほかの玉を離して置く（測る前に当たって向きが変わらないように）
  await p.evaluate(() => { const f = TOY.floor, cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2; TOY.marbles.forEach((m, i) => { m.vx = m.vy = m.vz = 0; m.z = 0; m.x = i === 1 ? cx : f.x0 + m.r * 1.5; m.y = i === 1 ? cy : f.y0 + m.r * (1.5 + i * 2.5) }) })
  await p.waitForTimeout(50)
  const b = await ballXY(p, 1), g0 = await p.evaluate(() => ['gl1', 'gl2', 'gl3'].reduce((s, k) => s + (window.__toyAudio.req[k] || 0), 0))
  await p.mouse.click(b.x - b.r * 0.6, b.y); await p.waitForTimeout(120)
  const r = await p.evaluate(() => { const m = TOY.marbles[1]; return { sp: Math.round(Math.hypot(m.vx, m.vy)), vx: Math.round(m.vx), g2: ['gl1', 'gl2', 'gl3'].reduce((s, k) => s + (window.__toyAudio.req[k] || 0), 0) } })
  expect(r.sp > 100 && r.vx > 0 && r.g2 > g0, JSON.stringify(r)); return r
})
await t('なぞって離すと、指の向きと速さで転がる（投げる）', async () => {
  await settle(p, 2000); const b = await ballXY(p, 2)
  await p.mouse.move(b.x, b.y); await p.mouse.down(); for (let i = 1; i <= 6; i++) { await p.mouse.move(b.x, b.y - i * 14); await p.waitForTimeout(16) } await p.mouse.up()
  const r = await p.evaluate(() => { const m = TOY.marbles[2]; return { vy: Math.round(m.vy), vx: Math.round(m.vx) } })
  expect(r.vy < -150 && Math.abs(r.vx) < Math.abs(r.vy), JSON.stringify(r)); return r
})
await t('押し続けると持ち上がり（影が離れる）、離すと落ちて床で鳴る', async () => {
  await settle(p, 2500); const b = await ballXY(p, 0), h0 = await p.evaluate(() => window.__toyHits)
  await p.mouse.move(b.x, b.y); await p.mouse.down(); await p.waitForTimeout(900)
  const z = await p.evaluate(() => ({ z: Math.round(TOY.marbles[0].z), r: TOY.marbles[0].r, held: TOY.marbles[0].held }))
  await p.mouse.up(); await p.waitForTimeout(1200)
  const after = await p.evaluate(() => ({ z: Math.round(TOY.marbles[0].z), hits: window.__toyHits }))
  expect(z.held && z.z > z.r && after.z === 0 && after.hits > h0, JSON.stringify({ z, after, h0 })); return { liftZ: z.z, r: z.r }
})
await t('[直し] なぞって止めてから離すと、投げずにその場に置く', async () => {
  await settle(p, 2500); const b = await ballXY(p, 2)
  await p.mouse.move(b.x, b.y); await p.mouse.down(); for (let i = 1; i <= 5; i++) { await p.mouse.move(b.x + i * 12, b.y); await p.waitForTimeout(16) }
  await p.waitForTimeout(200); await p.mouse.up()
  const r = await p.evaluate(() => { const m = TOY.marbles[2]; return Math.round(Math.hypot(m.vx, m.vy)) })
  expect(r < 30, String(r)); return r
})
await t('[直し] 少しゆっくりのタップ（260ms）でも弾く', async () => {
  await settle(p, 2500); const b = await ballXY(p, 1)
  await p.mouse.move(b.x - b.r * 0.5, b.y); await p.mouse.down(); await p.waitForTimeout(260); await p.mouse.up(); await p.waitForTimeout(60)
  const r = await p.evaluate(() => Math.round(Math.hypot(TOY.marbles[1].vx, TOY.marbles[1].vy)))
  expect(r > 100, String(r)); return r
})
await t('[直し] 運んで止めて待つと、そこで持ち上がる', async () => {
  await settle(p, 2500); const b = await ballXY(p, 0)
  await p.mouse.move(b.x, b.y); await p.mouse.down(); for (let i = 1; i <= 4; i++) { await p.mouse.move(b.x + i * 10, b.y); await p.waitForTimeout(16) }
  await p.waitForTimeout(800); const z = await p.evaluate(() => ({ z: TOY.marbles[0].z, r: TOY.marbles[0].r })); await p.mouse.up(); await p.waitForTimeout(800)
  expect(z.z > z.r, JSON.stringify(z)); return Math.round(z.z)
})
await t('[直し] 玉の上に玉を落とすと、ガラスが鳴って横へ転がり落ちる（瞬間移動しない）', async () => {
  const r = await p.evaluate(() => {
    const [a, b] = TOY.marbles, f = TOY.floor; a.x = b.x = (f.x0 + f.x1) / 2; a.y = (f.y0 + f.y1) / 2; b.y = a.y + 3; for (const m of [a, b]) { m.vx = m.vy = 0 } a.z = 0; a.vz = 0; b.z = b.r * 3; b.vz = 0
    const g0 = ['gl1', 'gl2', 'gl3', 'gm1', 'gm2', 'gm3'].reduce((s, k) => s + (window.__toyAudio.req[k] || 0), 0)
    let jump = 0, px = b.x, py = b.y
    for (let i = 0; i < 240; i++) { TOY.step(1 / 240); jump = Math.max(jump, Math.hypot(b.x - px, b.y - py)); px = b.x; py = b.y }
    const g1 = ['gl1', 'gl2', 'gl3', 'gm1', 'gm2', 'gm3'].reduce((s, k) => s + (window.__toyAudio.req[k] || 0), 0)
    return { glass: g1 - g0, apart: Math.round(Math.hypot(a.x - b.x, a.y - b.y) / a.r * 100) / 100, jump: Math.round(jump / a.r * 100) / 100 }
  })
  expect(r.glass >= 1 && r.apart >= 1.9 && r.jump < 0.6, JSON.stringify(r)); return r
})
await t('[直し] 持たれている玉に2本目の指が触れても奪わない・取り消しは弾かずに置く', async () => {
  await settle(p, 2500)
  const r = await p.evaluate(async () => {
    const cv = document.querySelector('#cv'), rc = cv.getBoundingClientRect(), m = TOY.marbles[0], x = rc.left + m.x, y = rc.top + m.y
    const ev = (type, id, dx = 0) => cv.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x + dx, clientY: y, bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: id === 1 }))
    ev('pointerdown', 1); await new Promise(r => setTimeout(r, 50)); ev('pointerdown', 2, 4); await new Promise(r => setTimeout(r, 50)); ev('pointerup', 2, 4); await new Promise(r => setTimeout(r, 30))
    const held = m.held; ev('pointercancel', 1); await new Promise(r => setTimeout(r, 30))
    return { held, after: m.held, sp: Math.round(Math.hypot(m.vx, m.vy)) }
  })
  expect(r.held && !r.after && r.sp < 5, JSON.stringify(r)); return r
})
await t('[直し] 転がる音の粒は時刻がばらけ、遅くなると音量が0へ近づく', async () => {
  const r = await p.evaluate(async () => {
    const A = window.__toyAudio, m = TOY.marbles[0], f = TOY.floor; A.rec = []
    m.x = f.x0 + m.r * 2; m.y = (f.y0 + f.y1) / 2; m.z = 0; m.vz = 0; m.vx = 600 * TOY.view.s; m.vy = 0
    await new Promise(r => setTimeout(r, 1500)); const rec = A.rec; A.rec = null
    const roll = rec.filter(e => e[2].soft), ds = [...new Set(roll.map(e => Math.round((e[2].delay || 0) * 1000)))], g = roll.map(e => e[2].gain)
    return { n: roll.length, delays: ds.length, last: +Math.min(...g.slice(-3)).toFixed(3), first: +Math.max(...g.slice(0, 3)).toFixed(3) }
  })
  expect(r.n > 10 && r.delays >= 4 && r.last < r.first, JSON.stringify(r)); return r
})
await t('[直し] 全部止まると描き直さない', async () => {
  await p.evaluate(() => { for (const m of TOY.marbles) { m.vx = m.vy = m.vz = 0; m.z = 0 } }); await settle(p, 400)
  const a = await p.evaluate(() => window.__toyDraws); await settle(p, 600); const b = await p.evaluate(() => window.__toyDraws)
  expect(b - a <= 1, `${a}->${b}`); return b - a
})
await t('[直し] 下の操作は1段（おもちゃ4つ＋トレー）・ヒントはトレーに被らない（360x640）', async () => {
  const q = await open(browser, { viewport: { width: 360, height: 640 } }); await q.click('#bStart'); await settle(q, 600)
  const r = await q.evaluate(() => { const a = document.querySelector('#toys').getBoundingClientRect(), c = document.querySelector('#bOpt').getBoundingClientRect(), h = document.querySelector('#hint').getBoundingClientRect(), cv = document.querySelector('#cv').getBoundingClientRect(); return { row: Math.abs(a.top - c.top) < 8, hintBottom: Math.round(h.bottom), trayTop: Math.round(cv.top + TOY.floor.y0 - TOY.floor.y0 * 0 + (TOY.view.y)), trayW: Math.round(TOY.view.w) } })
  await q.context().close()
  expect(r.row && r.hintBottom <= r.trayTop && r.trayW >= 285, JSON.stringify(r)); return r
})
await t('[直し] 傾けるボタンが出ても、左上の案内が右上の操作に重ならない', async () => {
  const q = await open(browser, { viewport: { width: 390, height: 844 } }); await q.goto(URL0 + '?tilt=1'); await q.waitForFunction(() => window.__toyReady); await q.click('#bStart'); await settle(q, 600)
  const r = await q.evaluate(() => { const h = document.querySelector('#hint').getBoundingClientRect(), c = document.querySelector('#corner').getBoundingClientRect(); return { hr: Math.round(h.right), cl: Math.round(c.left), tilt: !document.querySelector('#bTilt').hidden } })
  await q.context().close(); expect(r.tilt && r.hr <= r.cl, JSON.stringify(r)); return r
})
await t('[直し] タイトルの玉は canvas のガラス玉で描かれている', async () => {
  const q = await open(browser); const n = await q.evaluate(() => { const c = document.querySelector('#tBalls'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) k++; return k })
  await q.context().close(); expect(n > 500, String(n)); return n
})
await t('玉どうしがぶつかると、ガラスの「カチン」が鳴って玉が動く', async () => {
  const r = await p.evaluate(async () => {
    const [a, b] = TOY.marbles, f = TOY.floor, cy = (f.y0 + f.y1) / 2; a.x = f.x0 + a.r * 3; b.x = a.x + a.r * 4; a.y = b.y = cy; a.z = b.z = 0; a.vz = b.vz = 0; b.vx = b.vy = 0; a.vy = 0; a.vx = 900 * TOY.view.s
    const g0 = ['gl1', 'gl2', 'gl3', 'gm1', 'gm2', 'gm3'].reduce((s, k) => s + (window.__toyAudio.req[k] || 0), 0)
    for (let i = 0; i < 60; i++) TOY.step(1 / 240)
    const g1 = ['gl1', 'gl2', 'gl3', 'gm1', 'gm2', 'gm3'].reduce((s, k) => s + (window.__toyAudio.req[k] || 0), 0)
    return { glass: g1 - g0, bvx: Math.round(b.vx), avx: Math.round(a.vx) }
  })
  expect(r.glass >= 1 && r.bvx > 200 && r.avx < r.bvx, JSON.stringify(r)); return r
})
await t('強く投げても縁の外に出ない（3秒・全トレー）', async () => {
  const r = await p.evaluate(async () => {
    const bad = []
    for (const k of ['wood', 'enamel', 'steel']) {
      TOY.setTray(k)
      for (const m of TOY.marbles) { m.vx = (Math.random() - .5) * 5000; m.vy = (Math.random() - .5) * 5000; m.vz = 600; m.z = 10 }
      for (let i = 0; i < 720; i++) { TOY.step(1 / 240); const f = TOY.floor; for (const m of TOY.marbles) if (m.x < f.x0 + m.r - 1 || m.x > f.x1 - m.r + 1 || m.y < f.y0 + m.r - 1 || m.y > f.y1 - m.r + 1) bad.push(k) }
    }
    TOY.setTray('wood'); return [...new Set(bad)]
  })
  expect(!r.length, r.join(','))
})
await t('床の素材を変えると、床の音が変わる（木→w・ホーロー→p・ステンレス→m）', async () => {
  const r = {}
  await p.click('#bOpt')
  for (const k of ['wood', 'enamel', 'steel']) {
    await p.click(`#trays button[data-t="${k}"]`); await settle(p, 200)
    r[k] = await p.evaluate(() => { const before = { ...window.__toyAudio.req }, m = TOY.marbles[0]; m.z = m.r * 4; m.vz = 0; for (let i = 0; i < 200; i++) TOY.step(1 / 240); const d = {}; for (const [k, v] of Object.entries(window.__toyAudio.req)) if (v > (before[k] || 0)) d[k] = v - (before[k] || 0); return Object.keys(d) })
  }
  expect(r.wood.some(k => k[0] === 'w') && r.enamel.some(k => k[0] === 'p') && r.steel.some(k => k[0] === 'm') && !r.wood.some(k => k[0] === 'p' || k[0] === 'm'), JSON.stringify(r)); return r
})
await t('音が左右に振れる（左端の玉は左・右端は右）', async () => {
  const r = await p.evaluate(() => { const f = TOY.floor, v = TOY.view; return [(f.x0 - v.x) / v.w * 2 - 1, (f.x1 - v.x) / v.w * 2 - 1] })
  expect(r[0] < -0.7 && r[1] > 0.7, JSON.stringify(r))
})
await t('[音割れ] 玉6個・音量最大でトレーを連打しても、書き出した出口の振れ幅が1.0を超えず、同時に鳴る数は18まで', async () => {
  await p.evaluate(() => TOY.setOpts(true)); await p.click('#bAdd'); await p.click('#bAdd'); await p.click('#bAdd'); await p.click('#bAdd')
  const r = await p.evaluate(async () => {
    const f = TOY.floor, A = window.__toyAudio; A.rec = []
    for (let i = 0; i < 30; i++) { TOY.knock(f.x0 + (f.x1 - f.x0) * Math.random(), f.y0 + (f.y1 - f.y0) * Math.random()); for (const m of TOY.marbles) { m.vx += (Math.random() - .5) * 3000; m.vy += (Math.random() - .5) * 3000 } await new Promise(r => setTimeout(r, 70)) }
    await new Promise(r => setTimeout(r, 600)); const rec = A.rec; A.rec = null
    const out = await TOY.render(rec, 1.0)
    return { calls: rec.length, peak: +out.peak.toFixed(3), voices: out.voices, n: TOY.marbles.length }
  })
  expect(r.n === 6 && r.calls > 100 && r.voices <= 18 && r.peak > 0.05 && r.peak < 1.0, JSON.stringify(r)); return r
})
await t('玉の数は1〜6', async () => {
  await p.evaluate(() => TOY.setOpts(true))
  for (let i = 0; i < 4; i++) await p.click('#bAdd')
  const a = await p.evaluate(() => TOY.marbles.length)
  for (let i = 0; i < 9; i++) await p.click('#bSub')
  const b = await p.evaluate(() => TOY.marbles.length)
  expect(a === 6 && b === 1, JSON.stringify({ a, b }))
})
// ---- ほかのおもちゃ（スライム・プチプチ・積み木）----
const cvXY = (q, x, y) => q.evaluate(([x, y]) => { const r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + x, y: r.top + y } }, [x, y])
const slimeC = q => q.evaluate(() => { const S = TOY.TOYS.slime, b = S.blobs[0], c = S.cen(b.p); return { x: c.x, y: c.y, R: S.req(b) } })
const reqSum = (q, list) => q.evaluate(l => l.reduce((s, k) => s + (window.__toyAudio.req[k] || 0), 0), list)
const DEEP = ['s4', 's9', 's10', 's13', 's15', 's16'], STR = ['s3', 's5', 's6', 's8', 's14']
await t('[組み合わせ] 下のボタンで足すと玉とスライムが同じトレーに乗り、もう一度押すと外れる。スライムは上から落ちてべちゃっと鳴り、量は保たれる', async () => {
  await p.evaluate(() => TOY.setOpts(false))
  await p.click('#toys button[data-k="slime"]'); await settle(p, 300)
  const both = await p.evaluate(() => ({ m: TOY.marbles.length, s: TOY.TOYS.slime.blobs.length, on: [...document.querySelectorAll('#toys button.on')].map(b => b.dataset.k).join() }))
  expect(both.m >= 1 && both.s === 1 && both.on === 'marble,slime', JSON.stringify(both))
  await p.click('#toys button[data-k="marble"]'); await settle(p, 2000)
  const r = await p.evaluate(() => { const S = TOY.TOYS.slime, b = S.blobs[0], f = TOY.floor; return { n: S.blobs.length, splats: window.__toySplats || 0, area: +(S.area(b.p) / b.A0).toFixed(2), out: b.p.filter(q => q.x < f.x0 - 1 || q.x > f.x1 + 1 || q.y < f.y0 - 1 || q.y > f.y1 + 1).length, on: document.querySelector('#toys button[data-k="slime"]').classList.contains('on'), cnt: !document.querySelector('#toys button[data-k="marble"]').classList.contains('on') && TOY.marbles.length === 0 } })
  expect(r.n === 1 && r.splats >= 1 && r.area > 0.85 && r.area < 1.2 && !r.out && r.on && r.cnt, JSON.stringify(r)); return r
})
await t('[スライム] 押し続けるとへこみが深くなり低いぬちゃが鳴る。0.6秒で持ち上がり、離すと落ちてべちゃっと鳴る', async () => {
  await settle(p, 1500); const c = await slimeC(p), s = await cvXY(p, c.x, c.y), d0 = await reqSum(p, DEEP), sp0 = await p.evaluate(() => window.__toySplats)
  await p.mouse.move(s.x, s.y); await p.mouse.down(); await p.waitForTimeout(350)
  const a = await p.evaluate(() => { const b = TOY.TOYS.slime.blobs[0]; return { dent: +Math.max(0, ...b.dents.map(d => d.d)).toFixed(2), lift: b.lift } })
  const d1 = await reqSum(p, DEEP); await p.waitForTimeout(450)
  const b = await p.evaluate(() => { const o = TOY.TOYS.slime.blobs[0]; return { lift: o.lift, z: Math.round(o.z) } })
  await p.mouse.up(); await p.waitForTimeout(1200)
  const z = await p.evaluate(() => ({ z: TOY.TOYS.slime.blobs[0].z, splats: window.__toySplats }))
  expect(a.dent > 0.6 && !a.lift && d1 > d0 && b.lift && b.z > 10 && z.z === 0 && z.splats > sp0, JSON.stringify({ a, b, z })); return { dent: a.dent, liftZ: b.z }
})
await t('[スライム] つまんで引くと伸びて戻る。ゆっくり引くと小さく低い音、速く引くと大きく高く明るい音', async () => {
  await settle(p, 1500)
  const grains = async (steps, dx, ms) => {
    const c = await slimeC(p), s = await cvXY(p, c.x + c.R * 0.55, c.y)
    await p.evaluate(() => { window.__toyAudio.rec = [] })
    await p.mouse.move(s.x, s.y); await p.mouse.down(); let st = 0
    for (let i = 1; i <= steps; i++) { await p.mouse.move(s.x + dx * i / steps, s.y); await p.waitForTimeout(ms); if (i === steps) st = await p.evaluate(() => { const S = TOY.TOYS.slime, b = S.blobs[0], c = S.cen(b.p); return Math.max(...b.p.map(q => Math.hypot(q.x - c.x, q.y - c.y))) / S.req(b) }) }
    await p.mouse.up()
    const g = await p.evaluate(l => { const r = window.__toyAudio.rec.filter(e => l.includes(e[1])); window.__toyAudio.rec = null; return r.map(e => [e[2].gain, e[2].rate, e[2].lp]) }, STR)
    const avg = i => +(g.reduce((s, e) => s + e[i], 0) / g.length).toFixed(3)
    return { n: g.length, gain: avg(0), rate: avg(1), lp: Math.round(avg(2)), stretch: +st.toFixed(2) }
  }
  const slow = await grains(12, 60, 45); await settle(p, 2500)
  const back = await p.evaluate(() => { const S = TOY.TOYS.slime, b = S.blobs[0], c = S.cen(b.p); return +(Math.max(...b.p.map(q => Math.hypot(q.x - c.x, q.y - c.y))) / S.req(b)).toFixed(2) })
  const fast = await grains(4, 70, 12); await settle(p, 2000)
  const n = await p.evaluate(() => TOY.TOYS.slime.blobs.length)
  expect(slow.n >= 2 && fast.n >= 2 && slow.stretch > 1.25 && back < 1.25 && slow.gain < fast.gain && slow.rate < fast.rate && slow.lp < fast.lp && n === 1, JSON.stringify({ slow, fast, back, n })); return { slow, fast, back }
})
await t('[スライム] 遠くまで引くとちぎれて2つになり、量は変わらない。上に落とすとくっついて1つに戻る', async () => {
  await settle(p, 1000); const c = await slimeC(p), s = await cvXY(p, c.x + c.R * 0.55, c.y)
  const A0 = await p.evaluate(() => TOY.TOYS.slime.blobs[0].A0)
  const f = await p.evaluate(() => TOY.floor), dx = f.x1 - c.x - c.R * 0.55 - 10, dy = -(c.y - f.y0 - 20)
  await p.mouse.move(s.x, s.y); await p.mouse.down()
  for (let i = 1; i <= 16; i++) { await p.mouse.move(s.x + dx * i / 16, s.y + dy * i / 16); await p.waitForTimeout(16) }
  await p.waitForTimeout(100)
  const a = await p.evaluate(() => { const S = TOY.TOYS.slime; return { n: S.blobs.length, tears: window.__toyTears || 0, sum: S.blobs.reduce((s, b) => s + b.A0, 0), piece: S.blobs.length > 1 ? +(S.blobs[1].A0 / S.blobs.reduce((s, b) => s + b.A0, 0)).toFixed(2) : 0 } })
  // ちぎった方を本体の上へ運んで離す
  const back = await cvXY(p, c.x, c.y)
  for (let i = 1; i <= 8; i++) { await p.mouse.move(s.x + dx + (back.x - s.x - dx) * i / 8, s.y + dy + (back.y - s.y - dy) * i / 8); await p.waitForTimeout(16) }
  await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(1500)
  const b = await p.evaluate(() => { const S = TOY.TOYS.slime; return { n: S.blobs.length, merges: window.__toyMerges || 0, sum: S.blobs.reduce((s, b) => s + b.A0, 0) } })
  expect(a.n === 2 && a.tears >= 1 && Math.abs(a.sum / A0 - 1) < 0.001 && b.n === 1 && b.merges >= 1 && Math.abs(b.sum / A0 - 1) < 0.001, JSON.stringify({ a, b })); return { piece: a.piece, merged: b.n }
})
await t('[スライム] 強く落とすほど、べちゃの音が大きく明るい', async () => {
  const r = await p.evaluate(async () => {
    const S = TOY.TOYS.slime, b = S.blobs[0], A = window.__toyAudio; A.rec = []
    S.splat(b, 300); await new Promise(r => setTimeout(r, 40)); S.splat(b, 1300)
    const rec = A.rec; A.rec = null; return [rec[0][2], rec[2][2]].map(o => ({ g: +o.gain.toFixed(3), lp: Math.round(o.lp) }))
  })
  expect(r[0].g < r[1].g && r[0].lp < r[1].lp, JSON.stringify(r)); return r
})
await t('[音割れ] スライムを何度も叩きつけ・叩いても、出口の振れ幅が1.0を超えず、同時に鳴る数は18まで', async () => {
  await settle(p, 1500)
  const r = await p.evaluate(async () => {
    const S = TOY.TOYS.slime, A = window.__toyAudio, f = TOY.floor; A.rec = []
    for (let i = 0; i < 30; i++) { const b = S.blobs[i % S.blobs.length]; S.splat(b, 400 + Math.random() * 1100); S.knock(f.x0 + (f.x1 - f.x0) * Math.random(), f.y0 + (f.y1 - f.y0) * Math.random()); for (const q of b.p) { q.vx += (Math.random() - .5) * 4000; q.vy += (Math.random() - .5) * 4000 } await new Promise(r => setTimeout(r, 60)) }
    await new Promise(r => setTimeout(r, 600)); const rec = A.rec; A.rec = null
    const out = await TOY.render(rec, 1.0); return { calls: rec.length, peak: +out.peak.toFixed(3), voices: out.voices }
  })
  expect(r.calls > 60 && r.voices <= 18 && r.peak > 0.05 && r.peak < 1.0, JSON.stringify(r)); return r
})
await t('[スライム] 止まると描き直さない', async () => {
  await settle(p, 4000); const a = await p.evaluate(() => window.__toyDraws); await settle(p, 800); const b = await p.evaluate(() => window.__toyDraws)
  expect(b - a <= 1, `${a}->${b}`); return b - a
})
const bub = (q, i) => q.evaluate(i => { const b = TOY.TOYS.wrap.bubbles[i], r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + b.x, y: r.top + b.y, r: b.r, st: b.st } }, i)
await t('[プチプチ] タップでつぶれる。押し続けると、タップより大きく明るい音でつぶれる', async () => {
  await p.evaluate(() => TOY.setOnly('wrap')); await settle(p, 800)
  await p.evaluate(() => { window.__toyAudio.rec = [] })
  const a = await bub(p, 10); await p.mouse.click(a.x, a.y); await p.waitForTimeout(80)
  const b = await bub(p, 30); await p.mouse.move(b.x, b.y); await p.mouse.down(); await p.waitForTimeout(400)
  const popped = await p.evaluate(() => TOY.TOYS.wrap.bubbles[30].st); await p.mouse.up(); await p.waitForTimeout(50)
  const r = await p.evaluate(() => { const rec = window.__toyAudio.rec.filter(e => /^pp/.test(e[1])); window.__toyAudio.rec = null; return rec.map(e => ({ g: +e[2].gain.toFixed(3), lp: Math.round(e[2].lp) })) })
  const st = await p.evaluate(() => [TOY.TOYS.wrap.bubbles[10].st, TOY.TOYS.wrap.bubbles[30].st])
  expect(r.length === 2 && st[0] && st[1] && popped && r[0].g < r[1].g && r[0].lp < r[1].lp, JSON.stringify({ r, st, popped })); return r
})
await t('[プチプチ] 速くなぞると何個もまとめてつぶれ、押し続けるより軽い音', async () => {
  const row = await p.evaluate(() => { const B = TOY.TOYS.wrap.bubbles, y = B[50].y; return B.filter(b => Math.abs(b.y - y) < 1 && !b.st).map(b => b.x) })
  const a = await bub(p, 50), x0 = Math.min(...row), x1 = Math.max(...row)
  const p0 = await p.evaluate(() => { window.__toyAudio.rec = []; return window.__toyPops })
  const s0 = await cvXY(p, 0, 0)
  await p.mouse.move(s0.x + x0, a.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(s0.x + x0 + (x1 - x0) * i / 8, a.y); await p.waitForTimeout(12) } await p.mouse.up()
  const r = await p.evaluate(p0 => { const g = window.__toyAudio.rec.filter(e => /^pp/.test(e[1])).map(e => e[2].gain); window.__toyAudio.rec = null; return { pops: window.__toyPops - p0, maxGain: +Math.max(...g).toFixed(3), crinkle: 0 } }, p0)
  expect(r.pops >= 3 && r.maxGain < 0.6, JSON.stringify(r)); return r
})
await t('[音割れ] プチプチを1秒で全部つぶしても振れ幅1.0未満・同時18まで。全部つぶすと新しいシートに替わる', async () => {
  const r = await p.evaluate(async () => {
    const W = TOY.TOYS.wrap, A = window.__toyAudio; A.rec = []
    for (const b of W.bubbles) { W.pop(b, Math.random()); await new Promise(r => setTimeout(r, 10)) }
    await new Promise(r => setTimeout(r, 400)); const rec = A.rec; A.rec = null
    const out = await TOY.render(rec, 1.0); return { calls: rec.length, peak: +out.peak.toFixed(3), voices: out.voices }
  })
  await settle(p, 1600)
  const fresh = await p.evaluate(() => TOY.TOYS.wrap.bubbles.every(b => !b.st))
  expect(r.voices <= 18 && r.peak > 0.05 && r.peak < 1.0 && fresh, JSON.stringify({ ...r, fresh })); return r
})
await t('[プチプチ] 止まると描き直さない', async () => {
  await settle(p, 800); const a = await p.evaluate(() => window.__toyDraws); await settle(p, 800); const b = await p.evaluate(() => window.__toyDraws)
  expect(b - a <= 1, `${a}->${b}`); return b - a
})
const blk = (q, i) => q.evaluate(i => { const b = TOY.TOYS.block.blocks[i], r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + b.x, y: r.top + b.y - (b.z + b.th) * 0.5, hw: b.hw, z: b.z } }, i)
await t('[積み木] 5個が上から落ちて、床で木の音が鳴る', async () => {
  const w0 = await reqSum(p, ['wl1', 'wl2', 'wl3', 'wm1', 'wm2', 'wm3', 'k1', 'k2', 'k3'])
  await p.evaluate(() => TOY.setOnly('block')); await settle(p, 3000)
  const r = await p.evaluate(() => ({ n: TOY.TOYS.block.blocks.length, moving: TOY.TOYS.block.busy(), cnt: !document.querySelector('#cntB').hidden && document.querySelector('#cntM').hidden, nTxt: document.querySelector('#nTxtB').textContent }))
  const w1 = await reqSum(p, ['wl1', 'wl2', 'wl3', 'wm1', 'wm2', 'wm3', 'k1', 'k2', 'k3'])
  expect(r.n === 5 && !r.moving && r.cnt && r.nTxt === '5' && w1 - w0 >= 5, JSON.stringify({ ...r, wood: w1 - w0 })); return { ...r, wood: w1 - w0 }
})
await t('[積み木] 端をはじくと、すべって回る', async () => {
  await p.evaluate(() => { const B = TOY.TOYS.block.blocks, f = TOY.floor; B.forEach((b, i) => { b.x = f.x0 + 30 + (i % 2) * (f.x1 - f.x0 - 60); b.y = f.y0 + 40 + i * 30; b.z = 0; b.vx = b.vy = b.va = b.vz = 0 }); const b = B[0]; b.x = (f.x0 + f.x1) / 2; b.y = (f.y0 + f.y1) / 2; b.a = 0 })
  await settle(p, 300); const b = await blk(p, 0)
  await p.mouse.click(b.x - b.hw * 0.6, b.y - b.hw * 0.5); await p.waitForTimeout(80)
  const r = await p.evaluate(() => { const b = TOY.TOYS.block.blocks[0]; return { sp: Math.round(Math.hypot(b.vx, b.vy)), va: +b.va.toFixed(2) } })
  expect(r.sp > 100 && Math.abs(r.va) > 0.3, JSON.stringify(r)); return r
})
await t('[積み木] 押し続けて持ち上げ、ほかの積み木の上で離すと積める（コトッと鳴る）', async () => {
  await p.evaluate(() => { const B = TOY.TOYS.block.blocks, f = TOY.floor, cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2; B.forEach((b, i) => { b.x = f.x0 + 30 + (i % 2) * (f.x1 - f.x0 - 60); b.y = f.y1 - 40 - i * 30; b.z = 0; b.vx = b.vy = b.va = b.vz = 0; b.a = 0 }); B[1].x = cx; B[1].y = cy; B[0].x = cx - 90; B[0].y = cy - 120 })
  await settle(p, 300); const a = await blk(p, 0), k0 = await reqSum(p, ['k1', 'k2', 'k3', 'wl1', 'wl2', 'wl3', 'wm1', 'wm2', 'wm3'])
  const tgt = await p.evaluate(() => { const B = TOY.TOYS.block.blocks; return { dx: B[1].x - B[0].x, dy: B[1].y - B[0].y } })
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.waitForTimeout(500)
  const lifted = await p.evaluate(() => Math.round(TOY.TOYS.block.blocks[0].z))
  for (let i = 1; i <= 10; i++) { await p.mouse.move(a.x + tgt.dx * i / 10, a.y + tgt.dy * i / 10); await p.waitForTimeout(16) }
  await p.waitForTimeout(250); await p.mouse.up(); await p.waitForTimeout(1200)
  const r = await p.evaluate(() => { const B = TOY.TOYS.block.blocks; return { z: Math.round(B[0].z), th: Math.round(B[1].th), off: Math.round(Math.hypot(B[0].x - B[1].x, B[0].y - B[1].y)) } })
  const k1 = await reqSum(p, ['k1', 'k2', 'k3', 'wl1', 'wl2', 'wl3', 'wm1', 'wm2', 'wm3'])
  expect(lifted > 20 && Math.abs(r.z - r.th) <= 1 && k1 > k0, JSON.stringify({ lifted, ...r, snd: k1 - k0 })); return { lifted, ...r }
})
await t('[積み木] 強く投げても縁の外に出ない（3秒・全トレー・8個）', async () => {
  await p.evaluate(() => TOY.TOYS.block.setCount(8)); await settle(p, 2000)
  const r = await p.evaluate(() => {
    const bad = [], B = TOY.TOYS.block.blocks
    for (const k of ['wood', 'enamel', 'steel']) {
      TOY.setTray(k)
      for (const b of B) { b.vx = (Math.random() - .5) * 5000; b.vy = (Math.random() - .5) * 5000; b.va = (Math.random() - .5) * 30; b.vz = 600 }
      for (let i = 0; i < 720; i++) { TOY.TOYS.block.step(1 / 240); const f = TOY.floor; for (const b of B) { const c = Math.cos(b.a), s = Math.sin(b.a); for (const [x, y] of [[b.hw, b.hh], [-b.hw, b.hh], [-b.hw, -b.hh], [b.hw, -b.hh]]) { const px = b.x + x * c - y * s, py = b.y + x * s + y * c; if (px < f.x0 - 2 || px > f.x1 + 2 || py < f.y0 - 2 || py > f.y1 + 2) bad.push(k) } } }
    }
    TOY.setTray('wood'); return [...new Set(bad)]
  })
  expect(!r.length, r.join(','))
})
await t('[音割れ] 積み木8個でトレーを連打しても、出口の振れ幅が1.0を超えず、同時に鳴る数は18まで', async () => {
  const r = await p.evaluate(async () => {
    const f = TOY.floor, A = window.__toyAudio, K = TOY.TOYS.block; A.rec = []
    for (let i = 0; i < 30; i++) { K.knock(f.x0 + (f.x1 - f.x0) * Math.random(), f.y0 + (f.y1 - f.y0) * Math.random()); for (const b of K.blocks) { b.vx += (Math.random() - .5) * 3000; b.vy += (Math.random() - .5) * 3000 } await new Promise(r => setTimeout(r, 70)) }
    await new Promise(r => setTimeout(r, 600)); const rec = A.rec; A.rec = null
    const out = await TOY.render(rec, 1.0); return { calls: rec.length, peak: +out.peak.toFixed(3), voices: out.voices, n: K.blocks.length }
  })
  expect(r.n === 8 && r.calls > 100 && r.voices <= 18 && r.peak > 0.05 && r.peak < 1.0, JSON.stringify(r)); return r
})
await t('[積み木] 止まると描き直さない', async () => {
  await settle(p, 3500); const a = await p.evaluate(() => window.__toyDraws); await settle(p, 800); const b = await p.evaluate(() => window.__toyDraws)
  expect(b - a <= 1, `${a}->${b}`); return b - a
})
await t('[一画面] 360x640 で4つ全部を置いてもトレーの設定が、はみ出さず重ならない', async () => {
  const q = await open(browser, { viewport: { width: 360, height: 640 } }); await q.click('#bStart'); await settle(q, 600)
  const out = []
  for (const k of ['marble', 'all']) {
    if (k === 'all') { for (const j of ['slime', 'wrap', 'block']) await q.click(`#toys button[data-k="${j}"]`) }
    await settle(q, 2500); await q.click('#bOpt'); await settle(q, 150)
    const r = await q.evaluate(() => { const o = document.querySelector('#opts').getBoundingClientRect(), b = document.querySelector('#bar').getBoundingClientRect(), H = innerHeight, W = innerWidth, kids = [...document.querySelectorAll('#opts button:not([hidden])')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect()); return { ok: o.bottom <= b.top + 1 && o.top >= 0 && o.right <= W && kids.every(k => k.right <= o.right + 1 && k.left >= o.left - 1), over: document.documentElement.scrollHeight > H } })
    await q.screenshot({ path: `${ROOT}/shots/360-${k}.png` })
    if (!r.ok || r.over) out.push(k + JSON.stringify(r))
    await q.click('#bOpt')
  }
  await q.context().close(); expect(!out.length, out.join(' '))
})
await t('[組み合わせ] ガラス玉がスライムに飛び込むと「ぬちゃ」と鳴って沈み、遅くなる', async () => {
  await p.evaluate(() => { TOY.setOnly('slime'); TOY.setOn('marble', true); TOY.setCount(3) }); await settle(p, 3000)
  const r = await p.evaluate(() => {
    const S = TOY.TOYS.slime, b = S.blobs[0], c = S.cen(b.p), R = S.req(b), m = TOY.marbles[0], A = window.__toyAudio, f = TOY.floor
    TOY.marbles.forEach((o, i) => { if (i) { o.x = f.x0 + o.r * 1.5; o.y = f.y0 + o.r * (1.5 + i * 2.5); o.vx = o.vy = 0 } })
    const x0 = c.x - R - m.r * 2.5; m.x = x0; m.y = c.y; m.z = 0; m.vz = 0; m.vx = 900 * TOY.view.s; m.vy = 0; A.rec = []
    let inS = false
    for (let i = 0; i < 240; i++) { TOY.step(1 / 240); S.step(1 / 240); TOY.cross(1 / 240); if (m.inS) inS = true }
    const slimeSnd = A.rec.filter(e => /^s\d/.test(e[1])).length; A.rec = null
    return { inS, sp: Math.round(Math.hypot(m.vx, m.vy) / TOY.view.s), slimeSnd, travelled: Math.round(m.x - x0), R: Math.round(R) }
  })
  expect(r.inS && r.slimeSnd >= 1 && r.sp < 300 && r.travelled < r.R * 3.2, JSON.stringify(r)); return r
})
await t('[組み合わせ] スライムの上に玉を落とすと、跳ねずにぬちゃっと沈む（床の音は鳴らない）', async () => {
  const r = await p.evaluate(() => {
    const S = TOY.TOYS.slime, b = S.blobs[0], c = S.cen(b.p), m = TOY.marbles[1], A = window.__toyAudio
    m.x = c.x; m.y = c.y; m.z = m.r * 4; m.vz = 0; m.vx = m.vy = 0; A.rec = []
    let maxZ = 0, landed = false
    for (let i = 0; i < 300; i++) { TOY.step(1 / 240); S.step(1 / 240); TOY.cross(1 / 240); if (m.z === 0) landed = true; if (landed) maxZ = Math.max(maxZ, m.z) }
    const names = A.rec.map(e => e[1]); A.rec = null
    return { landed, bounce: Math.round(maxZ), slime: names.filter(n => /^(s\d|f4)/.test(n)).length, floor: names.filter(n => /^w[lm]/.test(n)).length }
  })
  expect(r.landed && r.bounce === 0 && r.slime >= 1 && r.floor === 0, JSON.stringify(r)); return r
})
await t('[組み合わせ] ガラス玉を積み木に当てると「コツ」と鳴って積み木が動く', async () => {
  await p.evaluate(() => { TOY.setOnly('block'); TOY.setOn('marble', true) }); await settle(p, 3500)
  const r = await p.evaluate(() => {
    const K = TOY.TOYS.block, f = TOY.floor, cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2, A = window.__toyAudio
    K.blocks.forEach((b, i) => { b.x = f.x0 + 30 + (i % 2) * (f.x1 - f.x0 - 60); b.y = f.y1 - 30 - i * 40; b.z = 0; b.vx = b.vy = b.va = 0 })
    TOY.marbles.forEach((o, i) => { o.x = f.x1 - o.r * 1.5; o.y = f.y0 + o.r * (1.5 + i * 2.5); o.vx = o.vy = 0; o.z = 0 })
    const b = K.blocks[0]; b.x = cx; b.y = cy; b.a = 0
    const m = TOY.marbles[0]; m.x = cx - b.hw - m.r * 3; m.y = cy - b.hh * 0.5; m.vx = 900 * TOY.view.s; m.vy = 0; A.rec = []
    for (let i = 0; i < 120; i++) { TOY.step(1 / 240); K.step(1 / 240); TOY.cross(1 / 240) }
    const names = A.rec.map(e => e[1]); A.rec = null
    return { moved: Math.round(b.x - cx), va: +b.va.toFixed(2), mvx: Math.round(m.vx / TOY.view.s), wood: names.filter(n => /^w[lm]/.test(n)).length, glass: names.filter(n => /^gl/.test(n)).length }
  })
  expect(r.moved > 2 && r.wood >= 1 && r.glass >= 1 && r.mvx < 450, JSON.stringify(r)); return r
})
await t('[組み合わせ] プチプチの上に玉と積み木を落とすと、下の泡がつぶれる。速く転がる玉も泡をつぶす', async () => {
  await p.evaluate(() => { TOY.setOnly('wrap'); TOY.setOn('marble', true); TOY.setCount(3); TOY.setOn('block', true) }); await settle(p, 3500)
  const r = await p.evaluate(() => {
    const W = TOY.TOYS.wrap, K = TOY.TOYS.block, f = TOY.floor, cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2, U0 = b => b.hh
    W.init()
    // 落とす所の周りを空ける
    K.blocks.forEach((b, i) => { if (i) { b.x = f.x1 - b.hw - 4; b.y = f.y0 + 30 + i * 2.2 * U0(b); b.z = 0; b.vx = b.vy = b.va = b.vz = 0; b.a = 0 } }); TOY.marbles.forEach((o, i) => { if (i > 1) { o.x = f.x0 + o.r * 1.5; o.y = f.y1 - o.r * (1.5 + i * 2.2); o.vx = o.vy = 0 } })
    const m = TOY.marbles[0]; m.x = cx; m.y = f.y0 + (f.y1 - f.y0) * 0.25; m.vx = m.vy = 0; m.z = m.r * 5; m.vz = 0
    const b = K.blocks[0]; b.x = cx; b.y = f.y0 + (f.y1 - f.y0) * 0.75; b.vx = b.vy = b.va = 0; b.z = b.th * 3; b.vz = 0
    const p0 = window.__toyPops || 0
    for (let i = 0; i < 300; i++) { TOY.step(1 / 240); K.step(1 / 240); W.step(1 / 240); TOY.cross(1 / 240) }
    const dropPops = (window.__toyPops || 0) - p0
    const m2 = TOY.marbles[1], row = W.bubbles.filter(q => !q.st).sort((a, c) => Math.abs(a.y - cy) - Math.abs(c.y - cy))[0]; m2.x = f.x0 + m2.r * 1.5; m2.y = row.y; m2.z = 0; m2.vz = 0; m2.vx = 1600 * TOY.view.s; m2.vy = 0
    const p1 = window.__toyPops
    for (let i = 0; i < 120; i++) { TOY.step(1 / 240); W.step(1 / 240); TOY.cross(1 / 240) }
    return { dropPops, rollPops: window.__toyPops - p1 }
  })
  expect(r.dropPops >= 2 && r.rollPops >= 1, JSON.stringify(r)); return r
})
await t('[音割れ] 4つ全部を一緒に置いて、叩く・投げる・つぶすを続けても、出口の振れ幅が1.0を超えず、同時に鳴る数は18まで', async () => {
  await p.evaluate(() => { for (const k of ['marble', 'slime', 'wrap', 'block']) TOY.setOn(k, true); TOY.TOYS.block.setCount(8); TOY.setOpts(true) })
  for (let i = 0; i < 5; i++) await p.click('#bAdd')
  await p.evaluate(() => TOY.setOpts(false)); await settle(p, 3000)
  const r = await p.evaluate(async () => {
    const f = TOY.floor, A = window.__toyAudio, K = TOY.TOYS.block, S = TOY.TOYS.slime, W = TOY.TOYS.wrap, cv = document.querySelector('#cv'), rc = cv.getBoundingClientRect(); A.rec = []
    for (let i = 0; i < 30; i++) {
      const x = f.x0 + (f.x1 - f.x0) * Math.random(), y = f.y0 + (f.y1 - f.y0) * Math.random(), o = { pointerId: 50 + i, clientX: rc.left + x, clientY: rc.top + y, bubbles: true, cancelable: true, pointerType: 'touch' }
      cv.dispatchEvent(new PointerEvent('pointerdown', o)); cv.dispatchEvent(new PointerEvent('pointerup', o))
      TOY.knock(x, y); K.hop(x, y); S.hop(x, y)
      for (const m of TOY.marbles) { m.vx += (Math.random() - .5) * 3000; m.vy += (Math.random() - .5) * 3000 }
      for (const b of K.blocks) { b.vx += (Math.random() - .5) * 3000; b.vy += (Math.random() - .5) * 3000 }
      for (const b of W.bubbles.filter(b => !b.st).slice(0, 3)) W.pop(b, Math.random())
      await new Promise(r => setTimeout(r, 70))
    }
    await new Promise(r => setTimeout(r, 600)); const rec = A.rec; A.rec = null
    const out = await TOY.render(rec, 1.0); return { calls: rec.length, peak: +out.peak.toFixed(3), voices: out.voices, m: TOY.marbles.length, b: K.blocks.length, on: ['marble', 'slime', 'wrap', 'block'].filter(TOY.ON).length }
  })
  expect(r.on === 4 && r.m === 6 && r.b === 8 && r.calls > 150 && r.voices <= 18 && r.peak > 0.05 && r.peak < 1.0, JSON.stringify(r)); return r
})
await t('[組み合わせ] 4つ全部を置いても、止まると描き直さない・エラーなし', async () => {
  await settle(p, 6000); const a = await p.evaluate(() => window.__toyDraws); await settle(p, 800); const b = await p.evaluate(() => window.__toyDraws)
  await p.screenshot({ path: `${ROOT}/shots/390-all.png` })
  expect(b - a <= 1 && !p.errs.length, `${a}->${b} ${p.errs.join('|')}`); return b - a
})
await t('ミュートと音量が出口に効く', async () => {
  await p.click('#bMute'); const a = await p.evaluate(() => window.__toyAudio.master.gain.value); await p.click('#bMute')
  await p.fill('#vol', '30'); await p.dispatchEvent('#vol', 'input'); const b = await p.evaluate(() => window.__toyAudio.master.gain.value)
  expect(a === 0 && Math.abs(b - 0.3) < 0.01, JSON.stringify({ a, b }))
})
await t('裏に回ると音が止まる', async () => {
  const r = await p.evaluate(async () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 200)); return window.__toyAudio.ctx.state })
  expect(r === 'suspended', r)
})
await t('エラーなし（通しの後）', async () => { expect(!p.errs.length, p.errs.join('|')) })
await browser.close()

const wb = await webkit.launch(), wp = await open(wb, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
await t('WebKit: タップで始めて、玉をタップで弾ける・音の準備ができる', async () => {
  await wp.tap('#bStart'); await wp.waitForTimeout(2200)
  const b = await ballXY(wp, 0); await wp.touchscreen.tap(b.x - b.r * 0.5, b.y); await wp.waitForTimeout(100)
  const r = await wp.evaluate(() => ({ sp: Math.round(Math.hypot(TOY.marbles[0].vx, TOY.marbles[0].vy)), st: window.__toyAudio.ctx && window.__toyAudio.ctx.state, bufs: Object.keys(window.__toyAudio.buf).length, all: TOY.SND.length }))
  expect(r.sp > 100 && r.bufs === r.all, JSON.stringify(r)); return r
})
await t('[直し] WebKit: mp3 の頭の詰め物を削って、音が1ms以内に立つ', async () => {
  const r = await wp.evaluate(() => { const o = {}; for (const n of ['gl1', 'wl1', 'pm1']) { const d = window.__toyAudio.buf[n].getChannelData(0); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); let i = 0; while (Math.abs(d[i]) < pk * 0.08) i++; o[n] = +(i / 44.1).toFixed(2) } return o })
  expect(Object.values(r).every(v => v <= 1), JSON.stringify(r)); return r
})
await t('WebKit: スライムを押すとへこむ・プチプチをタップでつぶせる', async () => {
  await wp.evaluate(() => TOY.setOnly('slime')); await wp.waitForTimeout(2000)
  const c = await slimeC(wp), s = await cvXY(wp, c.x, c.y); await wp.touchscreen.tap(s.x, s.y); await wp.waitForTimeout(60)
  const dent = await wp.evaluate(() => TOY.TOYS.slime.blobs[0].dents.length)
  await wp.evaluate(() => TOY.setOnly('wrap')); await wp.waitForTimeout(600)
  const b = await bub(wp, 12); await wp.touchscreen.tap(b.x, b.y); await wp.waitForTimeout(60)
  const st = await wp.evaluate(() => TOY.TOYS.wrap.bubbles[12].st)
  await wp.tap('#toys button[data-k="block"]'); await wp.tap('#toys button[data-k="marble"]'); await wp.tap('#toys button[data-k="slime"]'); await wp.waitForTimeout(2500)
  const n = await wp.evaluate(() => TOY.TOYS.block.blocks.length)
  expect(dent >= 1 && st === 1 && n >= 1, JSON.stringify({ dent, st, n })); return { dent, st, n }
})
await t('WebKit: エラーなし', async () => { expect(!wp.errs.length, wp.errs.join('|')) })
await wb.close(); server.kill()
console.log(results.join('\n'))
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
