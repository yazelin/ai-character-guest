// 一頁一次配音（30～74 字），語氣才連得起來；短句分開配會沒有前後文，聽起來怪。
// 每頁配幾次，聽寫最準的留下。用法：node voice.mjs 集數 [最多幾次]
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
const V = '/home/ct/wt/discord-voice/', D = '/home/ct/ai-character-guest/video/';
const { synthesizeChecked, loadConfig } = await import(V + 'meet-voice/meet-reply.mjs'), { transcribe } = await import(V + 'meet-voice/whisper-backup.mjs'), { holdVoice } = await import(V + 'discord-voice/voice-holder.mjs');
const EP = process.argv[2], TAKES = Number(process.argv[3] || 6), B = `${D}build/${EP}/page/`, lines = JSON.parse(fs.readFileSync(`${D}ep/${EP}.json`, 'utf8')); fs.mkdirSync(B, { recursive: true });
const F = B + 'scores.json', best = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {}, t0 = Date.now();
const say = (t) => t.replace(/[「」]/g, '').replace(/ChatGPT/g, 'Chat G P T').replace(/\bAI\b/g, 'A I').replace(/OBS/g, 'O B S');
// 同一段文字每次配出來都一模一樣，所以重配要換斷句：字不變，只換標點（第 0 次用原稿）
const vary = (t, k) => { if (!k) return t; let x = k * 7919 + t.length; const r = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  return [...t].map((c, i) => i === t.length - 1 || !'，。：！？、'.includes(c) || r() < 0.5 ? c : '，、：'.includes(c) ? (r() < 0.6 ? '' : '。') : c === '？' ? '？' : '，').join(''); };
const h = await holdVoice('教學影片配音', { engine: 'standard' });
outer: for (let take = 0; take < TAKES; take++) for (const [id, ls] of lines) {
  const text = ls.join(''); if (best[id]?.text !== text) delete best[id]; if (best[id] && (best[id].score >= 0.97 || best[id].takes > take)) continue; if (Date.now() - t0 > 95000) break outer;
  try {
    const r = await synthesizeChecked(vary(say(text), take), { ttsUrl: loadConfig().voiceUrl }), a = await transcribe(r.buf, { prompt: '以下是台灣中文的教學旁白。', timeoutMs: 15000 }), old = best[id] || { score: -1 };
    const score = Number(spawnSync('python3', [D + 'score.py'], { input: JSON.stringify([text, a.text]) + '\n', encoding: 'utf8' }).stdout) || 0;
    if (score > old.score) { fs.writeFileSync(`${B}${id}.wav`, r.buf); best[id] = { text, heard: a.text, score, takes: take + 1 }; } else old.takes = take + 1;
  } catch (e) { console.log(id, e.message); }
  fs.writeFileSync(F, JSON.stringify(best, null, 1));
}
h.release(); for (const [id, ls] of lines) { const b = best[id]; console.log(b ? b.score : '缺', id, !b || b.score < 0.97 ? `稿 ${ls.join('')}｜聽 ${b?.heard}` : ''); } process.exit(0);
