// 直播畫面：角色圖、會動的嘴巴和字幕，做成一個網頁給 OBS 用。只有這台電腦連得到。
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { mouth } from './voice.mjs'; import { wav } from '../room.js';
const ROOT = fileURLToPath(new URL('../', import.meta.url)), TYPES = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };
/** 找角色圖。角色圖/閉嘴.png、角色圖/張嘴.png；沒放就用範例貓頭鷹 */
export function faces() {
  const find = (dir, name) => Object.keys(TYPES).map((x) => path.join(ROOT, dir, name + x)).find((f) => fs.existsSync(f)); const closed = find('角色圖', '閉嘴'), mine = !!closed;
  return { closed: closed || find('08-on-stream/example', '閉嘴'), open: mine ? find('角色圖', '張嘴') : find('08-on-stream/example', '張嘴') };
}
export const dataUrl = (f) => (f ? `data:${TYPES[path.extname(f).toLowerCase()]};base64,${fs.readFileSync(f).toString('base64')}` : '');
export function openStage({ port = Number(process.env.STAGE_PORT || 8124), log = console.log } = {}) {
  const views = new Set(), send = (m) => { for (const r of views) r.write(`data: ${JSON.stringify(m)}\n\n`); };
  const files = { '/': ['08-on-stream/index.html', 'text/html; charset=utf-8'], '/face.js': ['call/face.js', 'text/javascript; charset=utf-8'] };
  const server = http.createServer((q, r) => {
    const p = q.url.split('?')[0]; if (!/^(localhost|127\.0\.0\.1)(:|$)/.test(q.headers.host || '')) return r.writeHead(403).end();
    if (p === '/events') { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); r.write(':\n\n'); views.add(r); return q.on('close', () => views.delete(r)); }
    const f = p === '/closed' || p === '/open' ? faces()[p.slice(1)] : files[p] && path.join(ROOT, files[p][0]); if (!f) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': files[p]?.[1] || TYPES[path.extname(f).toLowerCase()], 'cache-control': 'no-store' }).end(fs.readFileSync(f));
  });
  return new Promise((ok) => { const none = { say() {}, hush() {}, close() {} };
    server.once('error', (e) => { log(e.code === 'EADDRINUSE' ? '直播畫面的位置被占用了，這次先不開畫面。' : '直播畫面開不了：' + e.message); ok(none); });
    server.listen(port, '127.0.0.1', () => { log(`直播畫面：http://localhost:${port}/`); ok({ port, async say(text, s) { send({ text, mouth: mouth(s), sound: views.size ? Buffer.from(await wav(s.samples, s.rate).arrayBuffer()).toString('base64') : '' }); }, hush: () => send({ hush: true }), close() { for (const r of views) r.end(); server.close(); } }); }); });
}
