import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
const V = '/home/ct/wt/discord-voice/', D = '/home/ct/ai-character-guest/video/';
const { synthesizeChecked, loadConfig } = await import(V + 'meet-voice/meet-reply.mjs'), { transcribe } = await import(V + 'meet-voice/whisper-backup.mjs'), { holdVoice } = await import(V + 'discord-voice/voice-holder.mjs');
const EP = process.argv[2], B = `${D}build/${EP}/`, lines = JSON.parse(fs.readFileSync(`${D}ep/${EP}.json`, 'utf8')), F = B + 'scores.json', best = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {}, t0 = Date.now();
const say = (t) => t.replace(/[「」]/g, '').replace(/ChatGPT/g, 'Chat G P T').replace(/\bAI\b/g, 'A I');
const h = await holdVoice('教學影片配音', { engine: 'standard' });
outer: for (let take = 0; take < 10; take++) for (const [id, ls] of lines) for (const [i, t] of ls.entries()) {
  const f = `${id}-${i}`; if ((best[f]?.text !== t && delete best[f], best[f]) && (best[f].score >= 0.95 || best[f].takes > take)) continue; if (Date.now() - t0 > 60000) break outer;
  try { const r = await synthesizeChecked(say(t), { ttsUrl: loadConfig().voiceUrl }), a = await transcribe(r.buf, { prompt: '以下是台灣中文的教學旁白。', timeoutMs: 9000 }); const score = Number(spawnSync('python3', [D + 'score.py'], { input: JSON.stringify([t, a.text]) + '\n', encoding: 'utf8' }).stdout) || 0, old = best[f]?.text === t ? best[f] : { score: -1, takes: 0 };
    if (score > old.score) { fs.writeFileSync(`${B}wav/${f}.wav`, r.buf); best[f] = { text: t, heard: a.text, score, takes: take + 1 }; } else old.takes = take + 1; } catch (e) { console.log(f, e.message); }
  fs.writeFileSync(F, JSON.stringify(best, null, 1));
}
h.release(); for (const [id, ls] of lines) for (const [i, t] of ls.entries()) { const b = best[`${id}-${i}`]; console.log(b?.text === t ? b.score : '缺', `${id}-${i}`, !b || b.score < 0.95 ? `稿 ${t}｜聽 ${b?.heard}` : ''); } process.exit(0);
