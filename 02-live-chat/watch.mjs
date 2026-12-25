#!/usr/bin/env node
// 讓你的 AI 角色坐在別人的直播聊天室。只用 Node.js 22 以上內建功能，不用安裝套件。
// 第一次先在上一層執行 node chrome.mjs login，登入角色自己的帳號。
//   node watch.mjs <直播網址>       讀聊天室，該講話時把句子打進輸入框，由你按 Enter 送出
// 預設用已登入的 Codex（codex exec）想句子。要用別家：設 AI_BASE_URL、AI_API_KEY、AI_MODEL。
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { connect, open } from '../chrome.mjs';
import { buildPrompt, check, nameOf, shouldAsk } from './chat.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function videoId(url) { const id = url.match(/(?:v=|youtu\.be\/|\/live\/)([\w-]{11})/)?.[1]; if (!id) throw Error('看不懂這個直播網址'); return id; }

const BOX = 'yt-live-chat-text-input-field-renderer #input';
export const room = (page) => ({
  read: () => page.run(() => [...document.querySelectorAll('yt-live-chat-text-message-renderer')].map((e) => ({
    id: e.data?.id || e.id, name: e.querySelector('#author-name')?.innerText.trim() || '', text: e.querySelector('#message')?.innerText.trim() || '',
    at: Math.floor(Number(e.data?.timestampUsec) / 1000) || 0, owner: e.getAttribute('author-type') === 'owner' })).filter((m) => m.id && m.text)),
  box: () => page.run((s) => document.querySelector(s)?.innerText.trim() ?? null, BOX),
  // 只打字，不按送出
  async type(text) { if (await page.run((s) => { const b = document.querySelector(s); if (!b || b.innerText.trim()) return false; b.focus(); return true; }, BOX)) await page.send('Input.insertText', { text }); return (await this.box()) === text; },
});

function codex(prompt) {
  return new Promise((ok, no) => {
    const out = path.join(os.tmpdir(), `answer-${process.pid}.txt`), p = spawn('codex', ['exec', '-s', 'read-only', '--skip-git-repo-check', '--color', 'never', '-o', out, '-'], { cwd: os.tmpdir(), stdio: ['pipe', 'ignore', 'ignore'], shell: process.platform === 'win32', timeout: 120000 });
    p.on('error', () => no(Error('找不到 codex，請先安裝並登入，或改用 API 金鑰'))); p.stdin.on('error', () => {}); p.stdin.end(prompt);
    p.on('close', (code) => { try { const t = fs.readFileSync(out, 'utf8'); fs.rmSync(out, { force: true }); ok(t); } catch { no(Error(`codex 沒有回答（代碼 ${code}）`)); } });
  });
}
async function api(prompt) {
  const { AI_BASE_URL: base, AI_API_KEY: key, AI_MODEL: model } = process.env;
  const r = await fetch(base.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw Error('AI 服務回報錯誤 ' + r.status); return (await r.json()).choices[0].message.content;
}

/** 主迴圈。ask、clock、stop 可以換掉，測試時就不用真的等。 */
export async function sit({ chat, title, character, rules, ask, notes = () => '', log = console.log, now = Date.now, pause = () => wait(3000), stop = () => false }) {
  const name = nameOf(character), seen = new Map(); let askedAt = 0, draft = '', looks = 0, asks = 0, first = true, mute = false;
  while (!stop()) {
    for (const m of await chat.read()) if (!seen.has(m.id)) { m.at ||= now(); if (draft && m.text === draft) { m.mine = true; draft = ''; log('送出了：' + m.text); } seen.set(m.id, m); }
    looks++; const list = [...seen.values()].sort((a, b) => a.at - b.at); for (const m of list.slice(0, -300)) seen.delete(m.id);
    if (first) { first = false; log(`坐好了，看到 ${list.length} 則留言。`); }
    if (draft && !(await chat.box())) draft = ''; // 你把草稿刪掉了，就當作不講
    const locked = (await chat.box()) === null; if (locked !== mute) { mute = locked; if (mute) log('現在不能打字（還沒登入、聊天室限會員，或直播結束了）。先只看，不問 AI。'); }
    const why = !draft && !mute && shouldAsk({ room: list, name, askedAt, now: now() });
    if (why) {
      askedAt = now(); asks++; const recent = list.slice(-60);
      try {
        const { say, problems } = check({ answer: await ask(buildPrompt({ character, rules, title, room: recent, notes: notes(), name })), room: recent });
        if (problems.length) log(`${why}，但這句不能用：${problems.join('、')}`); else if (!say) log(`${why}，它選擇安靜。`);
        else if (await chat.type(say)) { draft = say; log(`${why}，打好了：${say}　← 看過沒問題就按 Enter`); } else log(`想說「${say}」，但輸入框不能打字。`);
      } catch (e) { log('這次沒想成：' + e.message); }
      log(`看了聊天室 ${looks} 次，問了 AI ${asks} 次。`);
    }
    await pause();
  }
  return { looks, asks };
}

async function main([what]) {
  if (!what) return console.log('用法：node watch.mjs <直播網址>');
  const id = videoId(what); await open(`https://www.youtube.com/watch?v=${id}`); const page = await connect((await open(`https://www.youtube.com/live_chat?is_popout=1&v=${id}`)).id);
  await wait(4000); const file = (f) => fs.readFileSync(path.join(HERE, f), 'utf8').trim(), memo = path.join(HERE, '現場筆記.txt');
  await sit({ chat: room(page), title: (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`).then((r) => r.json()).catch(() => ({}))).title || '（不知道標題）',
    character: file('../character.md'), rules: file('rules.md'), ask: process.env.AI_API_KEY ? api : codex, notes: () => (fs.existsSync(memo) ? fs.readFileSync(memo, 'utf8').slice(-4000) : '') });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
