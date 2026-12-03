import './mute-auto.mjs'
// 公開版の確認。node live.mjs
import { chromium, webkit } from 'playwright'
import { muteContext } from './mute.mjs'
for (const [name, eng] of [['chromium', chromium], ['webkit', webkit]]) {
  const b = await eng.launch(), ctx = await b.newContext({ locale: 'ja-JP', viewport: { width: 390, height: 844 }, hasTouch: true }); await muteContext(ctx)
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.goto('https://tom3games.github.io/asmr-toybox/?t=' + Date.now()); await p.waitForFunction(() => window.__toyReady, null, { timeout: 30000 })
  await p.click('#bStart'); await p.waitForTimeout(2500)
  const r = await p.evaluate(() => { const m = TOY.marbles[0], c = document.querySelector('#cv').getBoundingClientRect(); return { x: c.left + m.x, y: c.top + m.y, r: m.r } })
  await p.mouse.click(r.x - r.r * 0.6, r.y); await p.waitForTimeout(150)
  const s = await p.evaluate(() => ({ sp: Math.round(Math.hypot(TOY.marbles[0].vx, TOY.marbles[0].vy)), bufs: Object.keys(window.__toyAudio.buf).length, hits: window.__toyHits || 0 }))
  console.log(name, JSON.stringify({ ...s, errs })); await b.close()
}
