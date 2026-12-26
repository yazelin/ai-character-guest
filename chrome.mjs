#!/usr/bin/env node
// 角色專用的 Chrome：人只負責登入，之後讀網頁、打字、按按鈕都用這支程式。只用 Node.js 22 以上內建功能。
//   node chrome.mjs login              開專用 Chrome，讓人登入角色自己的帳號，登好把視窗關掉
//   node chrome.mjs open <網址>         用專用 Chrome 開網頁，印出看得到的文字和可以按的地方
//   node chrome.mjs read               再讀一次現在這頁
//   node chrome.mjs type <編號> <文字>   在輸入框打字，不送出
//   node chrome.mjs click <編號>        按下去。會公開或花錢的按鈕要先問過人，再加 --yes
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PROFILE = process.env.CHROME_PROFILE || path.join(os.homedir(), '.ai-character-chrome'), PORT = Number(process.env.CDP_PORT || 9223), NOW = fileURLToPath(new URL('.current-tab', import.meta.url));

export function findChrome() {
  const list = process.platform === 'win32' ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Google/Chrome/Application/chrome.exe'))
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = process.env.CHROME || list.find((f) => fs.existsSync(f)); if (!found) throw Error('找不到 Chrome，請用環境變數 CHROME 指定位置'); return found;
}

const http = async (p, method = 'GET') => (await fetch(`http://127.0.0.1:${PORT}/json/${p}`, { method, signal: AbortSignal.timeout(5000) })).json();
const alive = () => http('version').then(() => true, () => false);
async function start() {
  if (await alive()) return;
  spawn(findChrome(), [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore', detached: true }).unref();
  for (let i = 0; i < 40; i++) { await wait(500); if (await alive()) return; }
  throw Error('接不上角色專用的 Chrome。請把那個 Chrome 視窗全部關掉再試一次');
}
export function webUrl(url) { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw Error('只能開 http 或 https 網址'); return u.href; }
export async function open(url) { const u = webUrl(url); await start(); const tab = await http('new?' + encodeURIComponent(u), 'PUT'); fs.writeFileSync(NOW, tab.id); return tab; }

/** 開一個空白分頁，可以在網頁載入前先做準備 */
export async function blank() { await start(); return http('new?about:blank', 'PUT'); }

/** 接上一個分頁。CDP 就是 Chrome 開給程式用的控制口，只開在這台電腦上。 */
export async function connect(id) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/devtools/page/${id}`), jobs = new Map(), ears = new Map(); let n = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(Error('接不上 Chrome')); });
  const drop = () => { for (const j of jobs.values()) j.no(Error('分頁關掉了')); jobs.clear(); }; ws.onclose = drop;
  ws.onmessage = (e) => { const m = JSON.parse(e.data), j = jobs.get(m.id); if (!j) return void ears.get(m.method)?.(m.params); jobs.delete(m.id); m.error ? j.no(Error(m.error.message)) : j.ok(m.result); };
  const send = (method, params = {}) => new Promise((ok, no) => { if (ws.readyState !== 1) return no(Error('分頁關掉了')); jobs.set(++n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (fn, ...args) => { const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw Error('頁面讀取失敗'); return r.result.value; };
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }); // 視窗被蓋住時 Chrome 會停止更新畫面，YouTube 就一片空白；這行讓它當作有人在看
  return { send, run, on: (method, fn) => ears.set(method, fn), close: () => ws.close() };
}


// 下面兩支在網頁裡面執行。編號記在頁面上，重新讀才會換。
function scan() {
  const list = window.__spots = [], shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const word = (e) => (e.getAttribute('aria-label') || e.placeholder || e.getAttribute('aria-placeholder') || e.innerText || e.title || e.querySelector?.('img[alt]')?.alt || '').replace(/\s+/g, ' ').trim().slice(0, 80), roots = [document];
  for (let i = 0; i < roots.length; i++) for (const e of roots[i].querySelectorAll('*')) {
    if (e.shadowRoot) roots.push(e.shadowRoot);
    const box = e.matches('textarea,input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),[contenteditable=""],[contenteditable=true]');
    if (!box && !e.matches('button,a[href],[role=button],[role=tab],[role=menuitem],input[type=button],input[type=submit],summary')) continue;
    if (!shown(e) || e.disabled) continue; const text = word(e) || e.value || ''; if (!box && !text) continue; list.push({ e, box, text });
  }
  return { title: document.title, url: location.href, text: document.body.innerText.replace(/\n{3,}/g, '\n\n').slice(0, 12000), spots: list.slice(0, 250).map((s, i) => `${i} ${s.box ? (s.e.type === 'password' ? '密碼框' : '輸入框') : s.e.tagName === 'A' ? '連結' : '按鈕'} ${s.text}`) };
}
function pick(i, forType) {
  const s = window.__spots?.[i]; if (!s || !s.e.isConnected) return { error: '這個編號已經不在，請重新 read' };
  if (forType && !s.box) return { error: '這個編號不是輸入框' }; if (forType && s.e.type === 'password') return { error: '密碼要由人自己輸入' };
  s.e.scrollIntoView({ block: 'center' }); if (forType) { s.e.focus(); return { text: s.text }; }
  const r = s.e.getBoundingClientRect(), b = s.e.closest('form'); return { text: s.text, x: r.x + r.width / 2, y: r.y + r.height / 2, submit: !!b && (s.e.type === 'submit') };
}
export const RISKY = /送出|傳送|發送|發佈|發布|發文|張貼|公開|留言|回覆|投稿|上架|訂閱|追蹤|按讚|喜歡|邀請|刪除|移除|購買|付款|結帳|儲值|贊助|打賞|兌換|send|post|publish|submit|comment|reply|subscribe|follow|like|delete|remove|buy|pay|checkout|donate|purchase/i;

const show = (p) => console.log(`${p.title}\n${p.url}\n\n${p.text}\n\n----- 可以操作的地方 -----\n${p.spots.join('\n')}`);
async function main([what, a, ...rest]) {
  if (what === 'login') {
    if (await alive()) throw Error('角色專用的 Chrome 已經開著，直接在那個視窗登入就好');
    console.log('專用 Chrome 打開了。請人自己登入角色的帳號，登好把整個視窗關掉。');
    return void spawn(findChrome(), [`--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', 'https://www.youtube.com', 'https://larch.ink'], { stdio: 'ignore', detached: true }).unref();
  }
  if (!['open', 'read', 'type', 'click'].includes(what)) return console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 7).join('\n').replace(/^\/\/ ?/gm, ''));
  if (what === 'open') { await open(a); await wait(5000); }
  if (!fs.existsSync(NOW)) throw Error('還沒開過網頁，先用 open'); const page = await connect(fs.readFileSync(NOW, 'utf8')).catch(() => { throw Error('那個分頁關掉了，請重新 open'); });
  try {
    if (what === 'open' || what === 'read') return show(await page.run(scan));
    const spot = await page.run(pick, Number(a), what === 'type'); if (spot.error) throw Error(spot.error);
    if (what === 'type') { await page.send('Input.insertText', { text: rest.join(' ') }); return console.log(`打好了，還沒送出：${rest.join(' ')}`); }
    if ((spot.submit || RISKY.test(spot.text)) && !rest.includes('--yes')) { console.log(`「${spot.text}」可能會公開、送出或花錢，還沒按。請先問過使用者，同意後再加 --yes。`); return void (process.exitCode = 2); }
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: spot.x, y: spot.y, button: 'left', clickCount: 1 });
    await wait(2500); show(await page.run(scan));
  } finally { page.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 1; });
