// 用真的 Opus 編碼和播放器，配假的 Discord 連線。沒裝套件就跳過。
import test from 'node:test'; import assert from 'node:assert/strict'; import { EventEmitter } from 'node:events'; import { PassThrough } from 'node:stream'; import { createRequire } from 'node:module';
import { down, up, listen, speaker } from './06-discord-voice/bot.mjs';
let V, Opus; try { V = await import('@discordjs/voice'); Opus = createRequire(import.meta.url)('opusscript'); } catch {}
const opt = { skip: V ? false : '還沒 npm install' }, tone = (n, rate, hz = 440) => Float32Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * hz * i / rate) * 0.5), rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
test('48k 立體聲和 16k 單聲道互轉，音量不變', () => { const b = up({ samples: tone(16000, 16000), rate: 16000 }); assert.equal(b.length, 48000 * 4); const x = down(b); assert.equal(x.length, 16000); assert.ok(Math.abs(rms(x) - 0.354) < 0.01); });
test('分人聽、壞封包跳過、第九個人進來會讓最久沒講話的先出去、自己不聽', opt, async () => {
  const enc = new Opus(48000, 2), packet = Buffer.from(enc.encode(up({ samples: tone(960, 48000), rate: 48000 }), 960)), subs = new Map(), speaking = new EventEmitter(), got = {};
  const conn = { receiver: { speaking, subscribe: (id) => { const s = new PassThrough({ objectMode: true }); subs.set(id, s); return s; } } }, ears = listen(conn, { V, Opus, me: 'me', accept: (id) => id !== 'no', onAudio: (id, x) => { (got[id] ||= []).push(x); } });
  speaking.emit('start', 'me'); speaking.emit('start', 'no'); assert.equal(subs.size, 0);
  for (let i = 0; i < 9; i++) { speaking.emit('start', 'p' + i); for (let k = 0; k < 5; k++) subs.get('p' + i).write(packet); subs.get('p' + i).write(Buffer.from([1, 2, 3, 4, 5])); await new Promise((r) => setTimeout(r, 5)); }
  assert.equal(Object.keys(got).length, 9); assert.equal(got.p3[4].length, 320); assert.ok(rms(got.p3[4]) > 0.2); assert.ok(subs.get('p0').destroyed); assert.ok(!subs.get('p1').destroyed);
  for (let i = 0; i < 30; i++) { ears.drop('p1'); speaking.emit('start', 'p1'); subs.get('p1').write(packet); await new Promise((r) => setTimeout(r, 1)); } assert.ok(got.p1.length > 30, '重接很多次也不會壞'); ears.stop(); enc.delete();
});
test('播完才結束，喊停馬上停', opt, async () => { const play = speaker({ subscribe() {} }, V), s = { samples: tone(16000, 16000), rate: 16000 }, t = Date.now(); await play(s, { signal: new AbortController().signal }); const full = Date.now() - t; assert.ok(full > 900 && full < 1600, '一秒的聲音播了 ' + full); const c = new AbortController(), t2 = Date.now(); setTimeout(() => c.abort(), 200); await play(s, { signal: c.signal }); assert.ok(Date.now() - t2 < 450); });
