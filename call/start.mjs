// Discord 和網頁通話共用的開場：讀角色、準備聲音、腦、直播畫面和通話紀錄。
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { hear } from '../room.js'; import { groqKey } from '../04-hear-and-see/ears.mjs'; import { nameOf } from '../03-live-chat/chat.mjs';
import { createSession } from './session.mjs'; import { createBrain } from './brain.mjs'; import { createVoice } from './voice.mjs'; import { openStage } from './stage.mjs';
const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const character = () => { const text = fs.readFileSync(path.join(ROOT, 'character.md'), 'utf8').trim(), name = nameOf(text); return { text, name, aliases: (text.match(/^也叫[：:]\s*(.+)$/m)?.[1] || '').split(/[、,，]/).map((s) => s.trim()).filter(Boolean) }; };
/** 開始前先檢查缺什麼，用白話講 */
export async function ready() { const key = groqKey(); if (!key) throw Error('還沒有 groq-key.txt，角色聽不到聲音。照第 4 集申請一把免費金鑰。'); return { key, voice: await createVoice(), who: character() }; }
export async function startCall({ key, voice, who, scene, people, play, chat = '', log = (t) => console.log(`${new Date().toTimeString().slice(0, 8)} ${t}`) }) {
  const [brain, stage] = await Promise.all([createBrain({ character: who.text, scene, key, log }), openStage({ log })]), dir = path.join(ROOT, '通話紀錄'), d = new Date(), pad = (n) => String(n).padStart(2, '0'), file = path.join(dir, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.txt`); fs.mkdirSync(dir, { recursive: true });
  const session = createSession({ ...who, people, log, voice, brain, record: (l) => fs.appendFile(file, l + '\n', () => {}), hear: (w) => hear(key, w, [who.name, ...(people() || []).map((p) => p.name)].join('、')),
    play: async (s, { text, signal }) => { const quiet = () => stage.hush(); signal.addEventListener('abort', quiet, { once: true }); void stage.say(text, s); try { await play(s, { text, signal }); } finally { signal.removeEventListener('abort', quiet); } } });
  const quietChat = chat ? await (await import('./comments.mjs')).follow(chat, { log, on: (c) => session.comment(c.name, c.text) }) : () => {};
  let ended = false; return { ...session, file, stop() { if (ended) return; ended = true; session.stop(); brain.stop(); stage.close(); quietChat(); if (fs.existsSync(file)) log('這場的紀錄：' + path.relative(ROOT, file)); } };
}
