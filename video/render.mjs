// 一格一格算出影片（不是邊播邊錄，所以電腦忙也不會卡格）。用法：node render.mjs 輸出.mp4 集數 [從第幾秒] [到第幾秒]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import { once } from 'node:events';
const { chromium } = createRequire('/home/ct/glitch-2d/')('playwright');
const [, , OUT, EP, FROM = '0', TO = '9999'] = process.argv, D = '/home/ct/ai-character-guest/video/', SITE = os.homedir() + '/ai-brain-site-xmas';
const T = { '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.wav': 'audio/wav', '.html': 'text/html; charset=utf-8' };
const s = http.createServer((q, r) => { const p = path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  const f = p === '/' ? D + 'page.html' : /^\/ep\/\d\.(json|html)$/.test(p) ? D + p.slice(1) : /^\/timeline\/\d\.json$/.test(p) ? `${D}build/${p[10]}/timeline.json` : p.startsWith('/shot/') ? D + 'build' + p : p.startsWith('/live/') ? SITE + p : ''; if (!f || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
// 無視窗模式用不到顯示卡，所以開在自己的虛擬螢幕
const X = spawn('Xvfb', [`:${100 + +EP}`, '-screen', '0', '1400x900x24', '-nolisten', 'tcp'], { stdio: 'ignore' }), env = { ...process.env, DISPLAY: `:${100 + +EP}` }; delete env.WAYLAND_DISPLAY; await new Promise((r) => setTimeout(r, 900));
const b = await chromium.launch({ channel: 'chrome', headless: false, env, args: ['--ozone-platform=x11', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan', '--hide-scrollbars'] });
try {
  const page = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 }); page.on('pageerror', (e) => console.error('頁面錯誤', e.message));
  await page.clock.install({ time: new Date('2026-12-26T10:00:00') }); await page.goto(`http://127.0.0.1:${s.address().port}/?ep=${EP}`); await page.waitForFunction(() => window.ready, null, { timeout: 60000 }); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1500);
  await page.clock.pauseAt(new Date('2026-12-26T10:05:00')); const total = await page.evaluate(() => window.total), a = Math.round(+FROM * 30), z = Math.min(Math.floor(total * 30), Math.round(+TO * 30));
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-', '-ss', String(a / 30), '-i', `${D}build/${EP}/voice.wav`, '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-t', String((z - a) / 30), '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] }), end = once(ff, 'exit');
  const c = await page.context().newCDPSession(page), t0 = Date.now(); let ms = 0;
  // 瀏覽器偶爾截圖會沒回應：一格等超過 15 秒就放棄，render-all.sh 會重來
  let last = Date.now(); setInterval(() => { if (Date.now() - last > 15000) { console.error('瀏覽器沒回應，放棄這次'); ff.kill('SIGKILL'); X.kill(); b.close().catch(() => {}); setTimeout(() => process.exit(2), 1500); } }, 2000).unref();
  for (let n = 0; n < z; n++) {
    last = Date.now();
    await page.evaluate((k) => window.step(k), n); const to = Math.round((n + 1) * 1000 / 30); await page.clock.runFor(to - ms); ms = to; if (n < a) continue;
    const { data } = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1.5 } }); if (!ff.stdin.write(Buffer.from(data, 'base64'))) await once(ff.stdin, 'drain');
  }
  last = Infinity; ff.stdin.end(); const [code] = await end; if (code) throw new Error('壓影片失敗'); console.log(`第 ${EP} 集 ${z - a} 格，每秒算 ${((z - a) / (Date.now() - t0) * 1000).toFixed(1)} 格`);
} finally { await b.close(); X.kill(); s.close(); }
