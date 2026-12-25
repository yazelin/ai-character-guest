import test from 'node:test'; import assert from 'node:assert/strict';
import { createCutter, wav } from './room.js'; import { createTalk } from './05-speak/talk.js';
const tone = (s, v = 0.1) => new Float32Array(1600 * s * 10).fill(v), feed = (c, x) => { for (let i = 0; i < x.length; i += 1600) c.push(x.slice(i, i + 1600)); };
test('安靜 0.8 秒切一句，太短的雜音不送', () => {
  const cuts = []; const c = createCutter({ rate: 16000, onCut: (s) => cuts.push(s.length / 16000) });
  feed(c, tone(1, 0)); feed(c, tone(2)); feed(c, tone(1, 0)); feed(c, tone(0.2)); feed(c, tone(1, 0)); feed(c, tone(1)); feed(c, tone(0.5, 0)); feed(c, tone(1)); feed(c, tone(1, 0));
  assert.equal(cuts.length, 2); assert.ok(cuts[0] > 2.8 && cuts[0] < 3); assert.ok(cuts[1] > 3.2);
});
test('一直講不停也會切', () => { let n = 0; const c = createCutter({ rate: 16000, max: 5, onCut: () => n++ }); feed(c, tone(11)); assert.equal(n, 2); });
test('wav 檔頭', async () => { const b = Buffer.from(await wav(new Float32Array(16000), 16000).arrayBuffer()); assert.equal(b.length, 32044); assert.equal(b.toString('latin1', 0, 4), 'RIFF'); });
const make = (o = {}) => { const log = [], hushed = []; const t = createTalk({ who: '小霧', hear: async (b) => b, think: async (m) => '回' + m.at(-1).content, speak: async () => {}, hush: () => hushed.push(1), say: (w, x) => log.push(w + x), state() {}, ...o }); return { t, log, hushed }; };
test('一來一往', async () => { const { t, log } = make(); await t.turn('嗨'); await t.turn('再見'); assert.deepEqual(log, ['你嗨', '角色回嗨', '你再見', '角色回再見']); });
test('對方插話，舊回答丟掉並停嘴', async () => { let go; const { t, log, hushed } = make({ think: () => new Promise((r) => { go = r; }) }); const p = t.turn('第一句'); await new Promise((r) => setTimeout(r)); t.interrupt(); go('太晚了'); await p; assert.deepEqual(log, ['你第一句']); assert.equal(hushed.length, 1); });
test('沒聽到話就不回', async () => { const { t, log } = make({ hear: async () => '' }); await t.turn('x'); assert.deepEqual(log, []); });
