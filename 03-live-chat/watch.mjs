#!/usr/bin/env node
// 讓你的 AI 角色坐在別人的直播聊天室。只用 Node.js 22 以上內建功能，不用安裝套件。
// 第一次先在上一層執行 node chrome.mjs login，登入角色自己的帳號。
//   node watch.mjs <直播網址>          該講話時把句子打進輸入框，由你按 Enter 送出
//   node watch.mjs <直播網址> --auto   使用者答應過，才用這個：自己送出
// 有 groq-key.txt 就會自己聽、自己看。直播結束會自己離開。
// 預設用已登入的 Codex（codex exec）想句子。要用別家：設 AI_BASE_URL、AI_API_KEY、AI_MODEL。
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { connect, open } from '../chrome.mjs';
import { think } from '../think.mjs';
import { attend, groqKey } from '../04-hear-and-see/ears.mjs';
import { buildPrompt, check, nameOf, plain, shouldAsk } from './chat.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function videoId(url) { const id = url.match(/(?:v=|youtu\.be\/|\/live\/)([\w-]{11})/)?.[1]; if (!id) throw Error('看不懂這個直播網址'); return id; }

const BOX = 'yt-live-chat-text-input-field-renderer #input';
export const room = (page) => ({
  read: () => page.run(() => [...document.querySelectorAll('yt-live-chat-text-message-renderer')].map((e) => ({
    id: e.data?.id || e.id, name: e.querySelector('#author-name')?.innerText.trim() || '', text: e.querySelector('#message')?.innerText.trim() || '',
    at: Math.floor(Number(e.data?.timestampUsec) / 1000) || 0, owner: e.getAttribute('author-type') === 'owner' })).filter((m) => m.id && m.text)),
  box: () => page.run((s) => document.querySelector(s)?.innerText.trim() ?? null, BOX),
  send: async () => { for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) }); },
  // 只打字，不按送出
  async type(text) { if (await page.run((s) => { const b = document.querySelector(s); if (!b || b.innerText.trim()) return false; b.focus(); return true; }, BOX)) await page.send('Input.insertText', { text }); return (await this.box()) === text; },
});

export const MAX_SENDS = 20; // 自己送出時，一場最多講這麼多句
/** 這場還在播嗎。看不出來就回 null */
export async function isLive(id) { try { const t = await (await fetch(`https://www.youtube.com/watch?v=${id}`, { signal: AbortSignal.timeout(20000) })).text(); return /"isLiveNow":true/.test(t) ? true : /"isLiveNow":false/.test(t) ? false : null; } catch { return null; } }

/** 主迴圈。ask、clock、stop 可以換掉，測試時就不用真的等。extra 是聽到和看到的。 */
export async function sit({ chat, title, character, rules, ask, auto = false, notes = () => '', extra = () => [], log = console.log, now = Date.now, pause = () => wait(3000), stop = () => false }) {
  const name = nameOf(character), seen = new Map(), mine = new Set(); let askedAt = 0, draft = '', looks = 0, asks = 0, sent = 0, first = true, mute = false;
  while (!(await stop())) {
    for (const m of [...await chat.read(), ...extra()]) if (!seen.has(m.id)) { m.at ||= now(); if (!m.heard && !m.seen && mine.delete(plain(m.text))) { m.mine = true; draft = ''; sent++; log('送出了：' + m.text); } seen.set(m.id, m); }
    looks++; const list = [...seen.values()].sort((a, b) => a.at - b.at); for (const m of list.slice(0, -400)) seen.delete(m.id);
    if (first) { first = false; log(`坐好了，看到 ${list.length} 則留言。`); }
    const box = await chat.box(); if (draft && !box) draft = ''; // 你把草稿刪掉了，就當作不講
    if ((box === null) !== mute) { mute = !mute; if (mute) log('現在不能打字（還沒登入、聊天室限會員，或直播結束了）。先只看，不問 AI。'); }
    const why = !draft && !mute && !(auto && sent >= MAX_SENDS) && shouldAsk({ room: list, name, askedAt, now: now() });
    if (why) {
      askedAt = now(); asks++; const recent = list.slice(-80);
      try {
        const { say, problems } = check({ answer: await ask(buildPrompt({ character, rules, title, room: recent, notes: notes(), name })), room: recent });
        if (problems.length) log(`${why}，但這句不能用：${problems.join('、')}`); else if (!say) log(`${why}，它選擇安靜。`);
        else if (!(await chat.type(say))) log(`想說「${say}」，但輸入框不能打字。`);
        else { draft = say; mine.add(plain(say)); if (auto) { await chat.send(); log(`${why}，自己說了：${say}`); } else log(`${why}，打好了：${say}　← 看過沒問題就按 Enter`); }
      } catch (e) { log('這次沒想成：' + e.message); }
      log(`看了聊天室 ${looks} 次，問了 AI ${asks} 次。`);
    }
    await pause();
  }
  return { looks, asks, sent };
}

/** 去一場直播坐著，直到直播結束或 stop 說要走 */
export async function visitLive(id, { auto = false, log = console.log, stop = () => false } = {}) {
  const video = await connect((await open(`https://www.youtube.com/watch?v=${id}`)).id), page = await connect((await open(`https://www.youtube.com/live_chat?is_popout=1&v=${id}`)).id); let quiet = () => {};
  const tidy = async () => { quiet(); for (const p of [video, page]) { await p.send('Page.close').catch(() => {}); p.close(); } }, leave = () => void tidy().then(() => process.exit()); process.once('SIGINT', leave);
  try {
    await wait(4000); const file = (f) => fs.readFileSync(path.join(HERE, f), 'utf8').trim(), memo = path.join(HERE, '現場筆記.txt'), character = file('../character.md'), key = groqKey(); let live = [], n = 0, looked = Date.now(), ended = 0;
    const title = (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`).then((r) => r.json()).catch(() => ({}))).title || '（不知道標題）';
    if (key) quiet = attend({ page: video, key, names: `${nameOf(character)}、${title}`.slice(0, 200), log, onNote: ({ kind, text, at }) => { live.push({ id: `${kind}${n++}`, name: '', text, at, [kind]: true }); log(`${kind === 'heard' ? '聽到' : '看到'}：${text}`); } }); else log('沒有 groq-key.txt，這場只看聊天室的字。');
    return await sit({ chat: room(page), title, character, rules: file('rules.md'), ask: think, auto, log, extra: () => live.splice(0), notes: () => (fs.existsSync(memo) ? fs.readFileSync(memo, 'utf8').slice(-4000) : ''),
      stop: async () => { if (await stop()) return true; if (Date.now() - looked < 120000) return false; looked = Date.now(); ended = (await isLive(id)) === false ? ended + 1 : 0; if (ended > 1) log('直播結束了，回家。'); return ended > 1; } });
  } finally { process.off('SIGINT', leave); await tidy(); }
}

async function main([what, mode]) {
  if (!what) return console.log('用法：node watch.mjs <直播網址> [--auto]');
  await visitLive(videoId(what), { auto: mode === '--auto' }); process.exit();
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
