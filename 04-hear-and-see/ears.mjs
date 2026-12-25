// 自己聽、自己看：直接從角色專用 Chrome 裡的直播影片拿聲音和畫面，不用人分享分頁。喇叭不會出聲。
import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
import { createCutter, wav, hear, see } from '../room.js';

const KEY = fileURLToPath(new URL('../groq-key.txt', import.meta.url)), RATE = 16000;
export const groqKey = () => (process.env.GROQ_API_KEY || (fs.existsSync(KEY) ? fs.readFileSync(KEY, 'utf8') : '')).trim();

// 在網頁裡執行。每次來拿走累積的聲音；播放器換了聲音來源（例如播完廣告）就重新接上。
async function tap() {
  const v = document.querySelector('video.html5-main-video, video'); if (!v) return { sound: '', ad: false }; if (v.paused) await Promise.race([v.play().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]); v.volume = 0;
  const s = (window.__ear ||= { parts: [], size: 0 }); if (s.video !== v) { s.video = v; s.stream = v.captureStream(); s.track = null; }
  const t = s.stream.getAudioTracks().find((x) => x.readyState === 'live');
  if (t && t !== s.track) {
    s.ctx ||= new AudioContext({ sampleRate: 16000 }); await s.ctx.resume(); s.from?.disconnect();
    if (!s.node) { s.node = s.ctx.createScriptProcessor(4096, 1, 1); s.node.onaudioprocess = (e) => { const f = e.inputBuffer.getChannelData(0), o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(-1, Math.min(1, f[i])) * 32767; s.parts.push(o); s.size += o.length; while (s.size > 16000 * 30) s.size -= s.parts.shift().length; }; s.node.connect(s.ctx.destination); }
    s.from = s.ctx.createMediaStreamSource(new MediaStream([t])); s.from.connect(s.node); s.track = t;
  }
  const ad = !!document.querySelector('.ad-showing'), list = s.parts.splice(0); s.size = 0; if (ad) return { sound: '', ad };
  const all = new Uint8Array(list.reduce((n, p) => n + p.byteLength, 0)); let i = 0; for (const p of list) { all.set(new Uint8Array(p.buffer), i); i += p.byteLength; }
  let b = ''; for (let k = 0; k < all.length; k += 8192) b += String.fromCharCode(...all.subarray(k, k + 8192)); return { sound: btoa(b), ad };
}
function frame() { const v = document.querySelector('video.html5-main-video, video'); if (!v?.videoWidth || document.querySelector('.ad-showing')) return ''; const c = document.createElement('canvas'), k = Math.min(1, 960 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); }

/** 開始聽和看。onNote 收到 { kind: 'heard' | 'seen', text, at }。回傳停止函式。 */
export function attend({ page, key, names = '', onNote, log = console.log, every = 20000, api = { hear, see } }) {
  let on = true, looked = 0, busy = false, told = ''; const oops = (e) => { if (e.message !== told) log('聽或看出了點問題：' + (told = e.message)); };
  const cut = createCutter({ rate: RATE, onCut: (s) => { const at = Date.now(); api.hear(key, wav(s, RATE), names).then((text) => { if (on && text) onNote({ kind: 'heard', text, at }); }, oops); } });
  (async () => {
    while (on) {
      try {
        const { sound, ad } = await page.run(tap); const b = Buffer.from(sound, 'base64'), all = new Float32Array(b.length / 2); for (let i = 0; i < all.length; i++) all[i] = b.readInt16LE(i * 2) / 32767;
        for (let i = 0; i < all.length; i += 1600) cut.push(all.subarray(i, i + 1600));
        if (!ad && !busy && Date.now() - looked >= every) { looked = Date.now(); const j = await page.run(frame); if (j) { busy = true; api.see(key, j).then((text) => { if (on && text) onNote({ kind: 'seen', text, at: Date.now() }); }, oops).finally(() => { busy = false; }); } }
      } catch (e) { oops(e); if (/關掉/.test(e.message)) return; }
      await new Promise((r) => setTimeout(r, 1000));
    }
  })();
  return () => { on = false; };
}
