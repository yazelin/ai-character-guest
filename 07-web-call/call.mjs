#!/usr/bin/env node
// 讓角色進網頁通話：Google Meet、VDO.Ninja。用的是角色專用的 Chrome。
//   node call.mjs <通話網址>                  進去聊天，結束或按 Ctrl+C 就離開
//   node call.mjs vdo                        幫你開一間 VDO.Ninja，印出要給對方的網址
//   node call.mjs <通話網址> --chat <直播網址>  順便讀自己的 YouTube 直播聊天室
//   最後加 --groq                             改用 Groq 想，回得更快，但比較容易答錯
import fs from 'node:fs'; import path from 'node:path'; import { randomBytes } from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { blank, connect, webUrl } from '../chrome.mjs'; import { ready, startCall } from '../call/start.mjs'; import { dataUrl, faces } from '../call/stage.mjs'; import { mouth } from '../call/voice.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = (t) => console.log(`${new Date().toTimeString().slice(0, 8)} ${t}`);

export function script(meet) {
  const read = (f) => fs.readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8'), f = faces();
  return `(() => { ${read('../call/face.js').replace('export function', 'function')}\n${read('./inject.js')}\nsetupCall(${JSON.stringify({ closed: dataUrl(f.closed), open: dataUrl(f.open), background: meet ? '#2b2a3d' : '#00ff00', meet })}); })()`;
}
/** 開一間 VDO.Ninja：角色自己當來賓，view 給 OBS 放畫面，join 給對方加入 */
export function vdoRoom(id = 'ai' + randomBytes(9).toString('hex')) { const pass = randomBytes(6).toString('hex'), r = `room=${id}&password=${pass}`; return { role: `https://vdo.ninja/?${r}&push=${id}c&webcam&autostart&vd=1&ad=1&broadcast=0`, guest: `https://vdo.ninja/?${r}&webcam`, view: `https://vdo.ninja/?view=${id}c&solo&${r}` }; }

// 在 Meet 裡執行：看現在在哪一步，回傳要按的位置
function look() {
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !e.disabled && e.getAttribute('aria-disabled') !== 'true'; }, all = [...document.querySelectorAll('button,[role=button]')].filter(shown), word = (e) => `${e.getAttribute('aria-label') || ''}|${(e.innerText || '').trim()}`;
  const at = (re) => { const e = all.find((x) => re.test(word(x))); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, text = document.body?.innerText || '';
  const ids = new Set([...document.querySelectorAll('[data-participant-id]')].map((e) => e.dataset.participantId));
  if (at(/退出通話|Leave call/)) return { step: /等待.*(允許|同意|邀請你加入)|會有人讓你加入|let you in/.test(text) ? 'wait' : 'in', off: at(/^(開啟|打開)(麥克風|攝影機)|^Turn on (microphone|camera)/), ok: at(/\|(知道了|我知道了|關閉|Got it|Dismiss)$/), others: Math.max(0, ids.size - 1) };
  if (/你已離開|已將你(從|移)|會議已結束|無法加入|遭到拒絕|You.ve left|removed from the meeting|You can.t join|denied your request/.test(text)) return { step: 'out', text: text.slice(0, 80).replace(/\s+/g, ' ') };
  if (all.some((e) => /以訪客身分|as a guest/i.test(word(e))) || [...document.querySelectorAll('input[type=text]')].some((e) => shown(e) && /你的名稱|您的名稱|你的姓名|Your name/i.test(`${e.placeholder}${e.getAttribute('aria-label')}`))) return { step: 'guest' }; // 訪客入口只給真人用，角色要用自己的帳號
  return { step: 'door', go: at(/立即加入|要求加入|加入會議|Join now|Ask to join/), off: at(/^(開啟|打開)(麥克風|攝影機)|^Turn on (microphone|camera)/), ok: at(/\|(暫時不要|知道了|我知道了|Got it|Not now)$/) };
}
export async function join(url, { onAudio, onPlaces = () => {}, note = log, patience = 600000 }) {
  const page = await connect((await blank()).id), meet = /^meet\.google\.com$/.test(new URL(url).hostname); let state = 'door', others = null, told = '', off = false;
  await page.send('Page.enable'); await page.send('Runtime.enable'); await page.send('Runtime.addBinding', { name: 'characterHeard' }); await page.send('Page.addScriptToEvaluateOnNewDocument', { source: script(meet) });
  page.on('Runtime.bindingCalled', ({ name: n, payload }) => { if (n !== 'characterHeard' || off) return; const i = payload.indexOf(','), b = Buffer.from(payload.slice(i + 1), 'base64'), x = new Float32Array(b.length / 2); for (let k = 0; k < x.length; k++) x[k] = b.readInt16LE(k * 2) / 32768; onAudio(payload.slice(0, i), x); });
  page.on('Page.javascriptDialogOpening', () => void page.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {})); await page.send('Page.navigate', { url });
  const click = async ({ x, y }) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); }, say = (t) => { if (t !== told) note((told = t)); };
  const over = (async () => {
    const t0 = Date.now(); let gone = 0;
    while (!off) {
      await wait(1500); let s; try { await page.run(() => window.__call?.wake()); s = meet ? await page.run(look) : await page.run(() => ({ step: window.__call?.tracks ? 'in' : 'door' })); } catch (e) { if (/關掉/.test(e.message)) return '通話分頁關掉了'; continue; }
      if (s.step === 'out') return s.text; if (state === 'in' && s.step === 'door' && meet) { if (++gone > 6) return '通話結束了'; } else gone = 0;
      if (s.step === 'guest') return '角色還沒登入 Google。先執行 node chrome.mjs login，登入角色自己的帳號再來。這次'
      if (s.ok) { await click(s.ok); continue; } if (s.off) { await click(s.off); continue; }
      if (s.step === 'door') { if (s.go) { say('按下加入了。'); await click(s.go); await wait(2500); } else say(meet ? '在通話門口，等頁面準備好。' : '進房了，等對方加入。'); if (meet && Date.now() - t0 > patience) return '等太久沒進去'; }
      if (s.step === 'wait') { say('請主持人按「允許」讓角色進去。'); if (Date.now() - t0 > patience) return '主持人一直沒有按允許'; }
      if (s.step === 'in') { if (state !== 'in') { state = 'in'; say('進到通話了。'); onPlaces(); } others = meet ? s.others : null; }
    } return '離開了';
  })();
  return { page, over, others: () => others,
    async play(s, { signal }) { if (signal.aborted) return; const b = Buffer.alloc(s.samples.length * 2); s.samples.forEach((x, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), i * 2)); const quiet = () => void page.run(() => window.__call?.hush()).catch(() => {}); signal.addEventListener('abort', quiet, { once: true }); try { await page.run((d, r, m) => window.__call.play(d, r, m), b.toString('base64'), s.rate, mouth(s)); } finally { signal.removeEventListener('abort', quiet); } },
    async leave() { off = true; try { if (meet) { const at = await page.run(() => { const e = document.querySelector('[aria-label*="退出通話"],[aria-label*="Leave call"]'), r = e?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }); if (at) { await click(at); await wait(800); } } await page.send('Page.close'); } catch {} page.close(); } };
}
async function main([what, ...rest]) {
  const live = rest.includes('--chat') ? rest[rest.indexOf('--chat') + 1] || '' : '';
  if (!what) return console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 6).join('\n').replace(/^\/\/ ?/gm, '')); let url = what; const kit = await ready();
  if (what === 'vdo') { const r = vdoRoom(); url = r.role; console.log(`給對方加入的網址（不要公開）：\n${r.guest}\n\n放進 OBS「瀏覽器」來源的角色畫面（綠底，加上色鍵濾鏡）：\n${r.view}\n`); }
  let talk = null, inside = () => {}; const entered = new Promise((r) => { inside = r; }), room = await join(webUrl(url), { onPlaces: inside, onAudio: (id, x) => talk?.feed(id, x) }), stop = async () => { talk?.stop(); await room.leave(); setTimeout(() => process.exit(), 700); }; for (const s of ['SIGINT', 'SIGTERM']) process.once(s, stop);
  talk = await startCall({ ...kit, chat: live, log, play: room.play, people: () => { const n = room.others(); return n === 1 ? [{ id: 'one', name: '對方' }] : null; }, scene: `你在網路語音通話裡，聽得到大家說話，但分不出是誰，所以每行都寫「有人」。${live ? '這是主人的直播，標「直播留言」的是觀眾打的字。' : ''}` });
  void entered.then(() => wait(2000)).then(() => talk.announce(`大家好，我是${kit.who.name}，我是 AI。我會把大家的聲音轉成文字來聊天，不方便的話跟我說「${kit.who.name}先安靜」。`));
  log((await room.over) + '，離開通話。'); await stop();
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
