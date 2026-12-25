// 問 AI 一句話。預設用已登入的 Codex；設了 AI_BASE_URL、AI_API_KEY、AI_MODEL 就改用那一家。
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';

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
export const think = (prompt) => (process.env.AI_API_KEY ? api : codex)(prompt);
