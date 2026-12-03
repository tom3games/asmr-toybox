import './mute-auto.mjs'
// SNS 用の画像 og.png（1200x630）。node og.mjs
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
const PORT = +(process.env.OGPORT || 6419), D = import.meta.dirname
const srv = spawn(process.execPath, ['server.mjs'], { cwd: D, env: { ...process.env, PORT: String(PORT) } }); await new Promise(r => setTimeout(r, 500))
mkdirSync(D + '/shots', { recursive: true })
const ball = (x, y, s, c) => `<i style="left:${x}px;top:${y}px;width:${s}px;height:${s}px;background:radial-gradient(circle at 32% 30%,#fff 0 5%,${c[0]} 12%,${c[1]} 60%,${c[2]})"></i><b style="left:${x + s * 0.32}px;top:${y + s * 0.34}px;width:${s}px;height:${s * 0.85}px"></b>`
writeFileSync(D + '/_og.html', `<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@700;900&display=block" rel="stylesheet">
<style>*{margin:0}body{width:1200px;height:630px;overflow:hidden;position:relative;background:radial-gradient(ellipse at 30% 40%,#3a312a,#1e1a17 70%);font-family:'Zen Kaku Gothic New'}
.tray{position:absolute;left:70px;top:-60px;width:470px;height:780px;background:url(/img/wood.webp) center/cover;border-radius:18px;transform:rotate(-8deg);box-shadow:0 30px 60px rgba(0,0,0,.6)}
i,b{position:absolute;border-radius:50%}b{background:radial-gradient(rgba(0,0,0,.4),rgba(0,0,0,0) 70%);z-index:0}i{z-index:1;box-shadow:inset -6px -8px 14px rgba(0,0,0,.25)}
.t{position:absolute;left:620px;top:150px;color:#f4ece2}.t small{display:block;font-size:22px;letter-spacing:.35em;color:#a8998a;margin-bottom:14px}
.t h1{font-weight:900;font-size:92px;letter-spacing:.12em;line-height:1.05}.t p{font-weight:700;font-size:30px;color:#cbbfb1;margin-top:22px;letter-spacing:.06em}
</style><div class="tray"></div><div style="position:absolute;inset:0">${ball(250, 150, 92, ['#bfe8ff', '#2a86c8', '#0d3c66'])}${ball(330, 280, 92, ['#ffd59a', '#e08a1e', '#6b3507'])}${ball(220, 360, 92, ['#c9f5c9', '#3aa65a', '#0f4a24'])}${ball(360, 420, 60, ['#e7d0ff', '#8a54d6', '#3a1670'])}</div>
<div class="t"><small>SOUND TOY</small><h1>ASMR<br>TOY BOX</h1><p>触って鳴らす、音のおもちゃ箱</p></div>`)
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } })
await p.goto(`http://localhost:${PORT}/_og.html`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500)
await p.screenshot({ path: D + '/og.png' }); await b.close(); srv.kill(); console.log('og.png')
