import test from 'node:test'; import assert from 'node:assert/strict'; import { called, check, shouldAsk, GAP } from './03-live-chat/chat.mjs'; import { sit, videoId } from './03-live-chat/watch.mjs';
const T = new Date('2026-12-25T21:00:00').getTime(), m = (min, name, text, x = {}) => ({ id: `${min}${name}${text}`, at: T + min * 60000, name, text, ...x });
const room = [m(0, '我', '晚安，我來看修收音機', { mine: true }), m(6, '小滿', '這顆旋鈕是原本的嗎'), m(7, '阿杉', '有一點歪，我捨不得丟', { owner: true }), m(8, '小滿', '小霧你覺得要留歪的嗎')];
const a = (say, to = '小霧你覺得要留歪的嗎') => JSON.stringify({ reply_to: to, say }), bad = (say, word, to) => assert.match(check({ answer: a(say, to), room }).problems.join(), new RegExp(word));
test('好的一句會過，安靜也會過', () => { assert.deepEqual(check({ answer: a('留著吧，歪的那邊剛好好轉'), room }).problems, []); assert.deepEqual(check({ answer: a('', ''), room }), { say: '', problems: [] }); });
test('回覆對象可以帶名字', () => assert.deepEqual(check({ answer: a('留著吧', '阿杉（主播）：有一點歪，我捨不得丟'), room }).problems, []));
test('該擋的都擋', () => { bad('好厲害', '找不到', '阿杉說他是木匠'); bad('長'.repeat(31), '最多'); bad('看 https://a.b', '網址'); bad('@阿杉 好看', '@'); bad('記得訂閱我', '宣傳'); bad('晚安，我來看修收音機！', '說過'); bad('這顆旋鈕是原本的嗎？', '照抄'); assert.ok(check({ answer: '好喔', room }).problems.length); });
test('什麼時候才問 AI', () => {
  const now = T + 9 * 60000; assert.equal(shouldAsk({ room, name: '小霧', now }), '有人叫我'); assert.equal(shouldAsk({ room, name: '小霧', askedAt: now, now: now + GAP * 2 }), '', '沒有新留言就不問');
  const quiet = [...room.slice(0, 3), m(9, '我', '好耶', { mine: true }), m(10, '胖丁', '哈哈')]; assert.equal(shouldAsk({ room: quiet, name: '小霧', now: T + 10 * 60000 }), ''); assert.equal(shouldAsk({ room: quiet, name: '小霧', now: T + 14 * 60000 }), '有新話題'); assert.equal(called(quiet, '小霧'), false);
});
test('坐著看：有人叫才問，草稿等人按送出，送出後記成自己說的', async () => {
  let t = T, i = 0, box = '', log = []; const all = [m(-5, '胖丁', '開台了')]; const steps = { 5: () => all.push(m(1, '小滿', '小霧在嗎')), 9: () => { all.push({ ...m(2, '霧', box) }); box = ''; }, 12: () => all.push(m(3, '胖丁', '哈哈')) };
  const chat = { read: async () => structuredClone(all), box: async () => box, type: async (s) => { box = s; return true; } };
  const r = await sit({ chat, title: '修收音機', character: '名字：小霧', rules: '', ask: async (p) => (p.includes('小霧在嗎') ? a('在，我在看旋鈕', '小霧在嗎') : a('', '')), log: (x) => log.push(x), now: () => t, pause: async () => { t += 15000; steps[++i]?.(); }, stop: () => i >= 20 });
  assert.deepEqual(r, { looks: 20, asks: 2, sent: 1 }); assert.ok(log.some((x) => x.startsWith('有人叫我，打好了'))); assert.ok(log.includes('送出了：在，我在看旋鈕'));
});
test('網址', () => { assert.equal(videoId('https://www.youtube.com/live/abcdefghijk?si=1'), 'abcdefghijk'); assert.throws(() => videoId('https://example.com')); });
test('自己運作：聽到主播叫名字就回，自己送出，不會把自己的話當成別人的', async () => {
  let t = T, i = 0, box = '', sends = 0, heard = []; const all = [m(-5, '胖丁', '開台了')], log = []; const steps = { 4: () => heard.push({ ...m(1, '', '小霧你覺得這顆旋鈕要換嗎'), heard: true }, { ...m(1, '', '桌上有一台收音機'), seen: true }), 8: () => { all.push(m(2.5, '霧', '留著吧，歪的那邊剛好好轉')); } };
  const chat = { read: async () => structuredClone(all), box: async () => box, type: async (s) => { box = s; return true; }, send: async () => { sends++; box = ''; } };
  const r = await sit({ chat, auto: true, extra: () => heard.splice(0), title: '修收音機', character: '名字：小霧', rules: '', ask: async (p) => (p.includes('（直播裡有人說，可能聽錯字）：小霧') ? a('留著吧，歪的那邊剛好好轉', '小霧你覺得這顆旋鈕要換嗎') : a('', '')), log: (x) => log.push(x), now: () => t, pause: async () => { t += 15000; steps[++i]?.(); }, stop: () => i >= 14 });
  assert.equal(sends, 1); assert.equal(r.sent, 1); assert.equal(r.asks, 2, log.join());
});
