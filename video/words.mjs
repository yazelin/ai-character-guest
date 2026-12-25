// 聽寫出每個字的時間，給 timeline.py 對字幕。用法：node words.mjs 音檔
import fs from 'node:fs';
const k = fs.readFileSync(process.env.HOME + '/.config/groq/key', 'utf8').trim();
for (let i = 0; ; i++) {
  const f = new FormData(); f.append('file', new Blob([fs.readFileSync(process.argv[2])]), 'a.wav'); f.append('model', 'whisper-large-v3-turbo'); f.append('language', 'zh'); f.append('response_format', 'verbose_json'); f.append('timestamp_granularities[]', 'word');
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + k }, body: f });
  if (r.ok) { console.log(JSON.stringify((await r.json()).words)); break; }
  if (i > 5) throw new Error('聽寫失敗 ' + r.status); await new Promise((ok) => setTimeout(ok, 5000));
}
