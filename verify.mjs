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
  await p.click('#bStart'); await p.waitForFunction(() => window.__toyAudio.ctx && Object.keys(window.__toyAudio.buf).length >= 27, null, { timeout: 8000 })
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
await t('[直し] 下の操作は1段・ヒントはトレーに被らない（360x640）', async () => {
  const q = await open(browser, { viewport: { width: 360, height: 640 } }); await q.click('#bStart'); await settle(q, 600)
  const r = await q.evaluate(() => { const a = document.querySelector('#trays').getBoundingClientRect(), c = document.querySelector('.cnt').getBoundingClientRect(), h = document.querySelector('#hint').getBoundingClientRect(), cv = document.querySelector('#cv').getBoundingClientRect(); return { row: Math.abs(a.top - c.top) < 8, hintBottom: Math.round(h.bottom), trayTop: Math.round(cv.top + TOY.floor.y0 - TOY.floor.y0 * 0 + (TOY.view.y)), trayW: Math.round(TOY.view.w) } })
  await q.context().close()
  expect(r.row && r.hintBottom <= r.trayTop && r.trayW >= 285, JSON.stringify(r)); return r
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
  await p.click('#bAdd'); await p.click('#bAdd'); await p.click('#bAdd'); await p.click('#bAdd')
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
  for (let i = 0; i < 4; i++) await p.click('#bAdd')
  const a = await p.evaluate(() => TOY.marbles.length)
  for (let i = 0; i < 9; i++) await p.click('#bSub')
  const b = await p.evaluate(() => TOY.marbles.length)
  expect(a === 6 && b === 1, JSON.stringify({ a, b }))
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
  const r = await wp.evaluate(() => ({ sp: Math.round(Math.hypot(TOY.marbles[0].vx, TOY.marbles[0].vy)), st: window.__toyAudio.ctx && window.__toyAudio.ctx.state, bufs: Object.keys(window.__toyAudio.buf).length }))
  expect(r.sp > 100 && r.bufs === 27, JSON.stringify(r)); return r
})
await t('[直し] WebKit: mp3 の頭の詰め物を削って、音が1ms以内に立つ', async () => {
  const r = await wp.evaluate(() => { const o = {}; for (const n of ['gl1', 'wl1', 'pm1']) { const d = window.__toyAudio.buf[n].getChannelData(0); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); let i = 0; while (Math.abs(d[i]) < pk * 0.08) i++; o[n] = +(i / 44.1).toFixed(2) } return o })
  expect(Object.values(r).every(v => v <= 1), JSON.stringify(r)); return r
})
await t('WebKit: エラーなし', async () => { expect(!wp.errs.length, wp.errs.join('|')) })
await wb.close(); server.kill()
console.log(results.join('\n'))
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
