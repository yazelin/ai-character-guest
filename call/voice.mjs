#!/usr/bin/env node
// 角色的聲音。預設用離線語音（免費、不用顯卡、不用金鑰），第一次會下載約 130 MB。
//   node call/voice.mjs setup          下載預設的女聲
//   node call/voice.mjs setup 男聲      下載男聲（裡面有 174 個人的聲音，用編號 id 換人）
//   node call/voice.mjs try "你好"      念一句，存成 試聽.wav
// 設定寫在 voice.json，格式看 call/voice.example.json。
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; import { wav } from '../room.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), DIR = path.join(HERE, 'models'), HF = 'https://huggingface.co/csukuangfj/';
const rules = ['date', 'phone', 'number'];
export const PACKS = {
  女聲: { dir: 'matcha', files: { 'model-steps-3.onnx': HF + 'matcha-icefall-zh-en/resolve/main/model-steps-3.onnx', 'lexicon.txt': HF + 'matcha-icefall-zh-en/resolve/main/lexicon.txt', 'tokens.txt': HF + 'matcha-icefall-zh-en/resolve/main/tokens.txt', ...Object.fromEntries(rules.map((r) => [`${r}.fst`, `${HF}matcha-icefall-zh-en/resolve/main/${r}-zh.fst`])), 'vocos.onnx': 'https://github.com/k2-fsa/sherpa-onnx/releases/download/vocoder-models/vocos-16khz-univ.onnx' },
    model: (d) => ({ matcha: { acousticModel: d + 'model-steps-3.onnx', vocoder: d + 'vocos.onnx', lexicon: d + 'lexicon.txt', tokens: d + 'tokens.txt' } }) },
  男聲: { dir: 'aishell3', id: 40, files: { 'model.onnx': HF + 'vits-zh-aishell3/resolve/main/vits-aishell3.onnx', ...Object.fromEntries(['lexicon.txt', 'tokens.txt', ...rules.map((r) => r + '.fst')].map((f) => [f, `${HF}vits-zh-aishell3/resolve/main/${f}`])) },
    model: (d) => ({ vits: { model: d + 'model.onnx', lexicon: d + 'lexicon.txt', tokens: d + 'tokens.txt' } }) },
};
export const readConfig = () => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'voice.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw Error('voice.json 格式不對：' + e.message); } };

async function download(url, file) {
  if (fs.existsSync(file)) return; console.log('下載 ' + path.basename(file)); const r = await fetch(url); if (!r.ok) throw Error(`下載失敗（${r.status}）：${url}`);
  const part = file + '.part'; await fs.promises.writeFile(part, r.body); if (fs.statSync(part).size < 100) throw Error('下載不完整，請再試一次'); fs.renameSync(part, file);
}
export async function setup(name = '女聲') { const p = PACKS[name]; if (!p) throw Error('可以選：' + Object.keys(PACKS).join('、')); const d = path.join(DIR, p.dir); fs.mkdirSync(d, { recursive: true }); for (const [f, url] of Object.entries(p.files)) await download(url, path.join(d, f)); }

// 台灣唸法和念不出來的英文。voice.json 的 say 可以蓋過或增加
export const SAY = { 角色: '腳色', Larch: '拉曲', Discord: '迪斯扣', YouTube: '優兔', Meet: '密特', AI: '欸哀', OK: '歐給' };

/** 念之前先整理：換掉念不出來的字，拿掉括號裡的動作和符號 */
export function speakable(text, say = {}) {
  let t = text.replace(/[（(][^）)]{0,20}[）)]/g, '').replace(/https?:\S+/g, ''); for (const [from, to] of Object.entries({ ...SAY, ...say }).sort((a, b) => b[0].length - a[0].length)) t = t.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), to);
  return t.replace(/[~～…—]+/g, '，').replace(/[「」『』*_#`"]/g, '').replace(/，+(?=[。！？]|$)/g, '').trim();
}
export function readWav(b) {
  if (b.toString('latin1', 0, 4) !== 'RIFF') throw Error('聲音服務要回 wav 檔'); let i = 12, fmt, data; while (i + 8 <= b.length) { const id = b.toString('latin1', i, i + 4), n = b.readUInt32LE(i + 4); if (id === 'fmt ') fmt = { kind: b.readUInt16LE(i + 8), ch: b.readUInt16LE(i + 10), rate: b.readUInt32LE(i + 12), bits: b.readUInt16LE(i + 22) }; if (id === 'data') { data = b.subarray(i + 8, Math.min(b.length, i + 8 + n)); break; } i += 8 + n + (n % 2); }
  if (!fmt || !data || !((fmt.bits === 16) || (fmt.bits === 32 && fmt.kind === 3))) throw Error('看不懂這個 wav，請用 16-bit'); const w = fmt.bits / 8, n = Math.floor(data.length / w / fmt.ch), out = new Float32Array(n);
  for (let k = 0; k < n; k++) out[k] = w === 2 ? data.readInt16LE(k * 2 * fmt.ch) / 32768 : data.readFloatLE(k * 4 * fmt.ch); return { samples: out, rate: fmt.rate };
}
/** 回傳 (文字) => { samples, rate } */
export async function createVoice(cfg = readConfig()) {
  if (cfg.url) return async (text) => { // 角色自己的聲音：丟文字過去，拿 wav 回來
    const t = speakable(text, cfg.say); if (!t) return null; const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cfg.body, [cfg.field || 'text']: t }), signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error('聲音服務回報錯誤 ' + r.status); return readWav(Buffer.from(await r.arrayBuffer())); };
  const pack = PACKS[cfg.voice || '女聲']; if (!pack) throw Error('voice.json 的 voice 可以填：' + Object.keys(PACKS).join('、')); const d = path.join(DIR, pack.dir) + path.sep;
  if (Object.keys(pack.files).some((f) => !fs.existsSync(d + f))) throw Error(`聲音還沒下載，請先執行 node call/voice.mjs setup ${cfg.voice || ''}`.trim());
  let sherpa; try { sherpa = createRequire(import.meta.url)('sherpa-onnx-node'); } catch { throw Error('請先執行 npm install'); }
  const tts = new sherpa.OfflineTts({ model: { ...pack.model(d), numThreads: 2, provider: 'cpu', debug: 0 }, maxNumSentences: 1, ruleFsts: rules.map((r) => `${d}${r}.fst`).join(',') }); let last = Promise.resolve();
  return (text) => { const t = speakable(text, cfg.say); if (!t) return null; const job = last.then(async () => { const a = await tts.generateAsync({ text: t, sid: cfg.id ?? pack.id ?? 0, speed: cfg.speed || 1, enableExternalBuffer: false }); return { samples: a.samples, rate: a.sampleRate }; }); last = job.catch(() => {}); return job; };
}
/** 換取樣率（線性內插，講話夠用） */
export function resample(x, from, to) { if (from === to) return x; const n = Math.floor(x.length * to / from), o = new Float32Array(n), k = from / to; for (let i = 0; i < n; i++) { const p = i * k, a = Math.floor(p); o[i] = x[a] + ((x[a + 1] ?? x[a]) - x[a]) * (p - a); } return o; }
/** 每 0.05 秒的音量（0～1），拿來動嘴巴 */
export function mouth({ samples, rate }) { const n = Math.floor(rate / 20), o = []; for (let i = 0; i < samples.length; i += n) { let s = 0; const c = samples.subarray(i, i + n); for (const x of c) s += x * x; o.push(Math.min(1, Math.round(Math.sqrt(s / c.length) * 60) / 10)); } return o; }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) (async ([what, arg]) => {
  if (what === 'setup') { await setup(arg); console.log('聲音準備好了。'); }
  else if (what === 'try') { const s = await (await createVoice())(arg || '你好，很高興認識你。'); fs.writeFileSync(path.join(ROOT, '試聽.wav'), Buffer.from(await wav(s.samples, s.rate).arrayBuffer())); console.log('存好了：試聽.wav'); }
  else console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 6).join('\n').replace(/^\/\/ ?/gm, ''));
})(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 1; });
