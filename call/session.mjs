// 通話的規矩：誰在講話、什麼時候接、什麼時候閉嘴。純邏輯，不碰網路和聲音，所以能測。
import { createCutter, wav } from '../room.js';

const RATE = 16000, STEP = 1600; // 每 0.1 秒看一次
export const TIMING = {
  quiet: 0.6,    // 停這麼多秒，算一句講完
  must: 300,     // 叫到角色：全場安靜這麼久就開口（毫秒）
  maybe: 900,    // 沒叫到、角色自己想接話：多等一下，讓別人先講
  gap: 10000,    // 主動接話最短間隔
  keep: 20000,   // 角色回過某人後，這段時間他接著說，算還在跟角色聊
  barge: 800,    // 角色說話時，別人連講這麼久才算插話（「嗯嗯」不算）
  stale: 12000,  // 等不到空檔，超過就不講了
  bots: 6,       // 兩個 AI 互相聊這麼多次就停，等真人開口
};

/** 把一段一段冒出來的文字切成句子，講完一句就先送出去念 */
export function createSplitter(onSentence) {
  let left = '';
  return {
    push(t) { left += t; for (let m; (m = left.match(/^[\s\S]*?[。！？!?\n]+[」』）)]*/)) && m[0].length < left.length;) { left = left.slice(m[0].length); if (m[0].trim()) onSentence(m[0].trim()); } },
    end() { const t = left.trim(); left = ''; if (t) onSentence(t); },
  };
}

/**
 * name 角色名字；aliases 常被聽錯的寫法；people() 在場的其他人 [{ id, name, ai }]，不知道有誰就回 null
 * hear(wav) 聽寫；brain.note(一行) 記下來、brain.reply({ must, signal, onSentence }) 想一句
 * voice(文字) 回 { samples, rate }；play(聲音, { text, signal }) 播完才結束
 */
export function createSession({ name, aliases = [], people, hear, brain, voice, play, record = () => {}, log = console.log, now = Date.now, timing = {} }) {
  const T = { ...TIMING, ...timing }, ears = new Map(), told = new Map(), muted = new Set(); let job = null, want = null, lastMaybe = -Infinity, hushed = false, stopped = false, rounds = 0, lastComment = -Infinity;
  const called = (t) => [name, ...aliases].some((n) => n && t.toLowerCase().includes(n.toLowerCase()));
  const who = (id) => { const all = people() || []; return all.find((p) => p.id === id) || (all.length === 1 ? all[0] : { id, name: '有人' }); };
  const quietFor = () => { let t = -Infinity; for (const e of ears.values()) t = Math.max(t, e.loudAt); return now() - t; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function ear(id) {
    if (ears.has(id)) return ears.get(id);
    const e = { rest: new Float32Array(0), at: now(), from: 0, loudAt: -Infinity, cut: createCutter({ rate: RATE, quiet: T.quiet, min: 0.3, onCut: (s) => void heard(id, s, now()) }) }; ears.set(id, e); return e;
  }
  function chunk(e, c) {
    let sum = 0; for (const x of c) sum += x * x;
    if (Math.sqrt(sum / c.length) > 0.012) { if (now() - e.loudAt > 400) e.from = now(); e.loudAt = now(); }
    e.cut.push(c);
  }
  /** 收到某人的聲音（16k 單聲道） */
  function feed(id, samples) {
    if (stopped || muted.has(id)) return; const e = ear(id), all = new Float32Array(e.rest.length + samples.length); all.set(e.rest); all.set(samples, e.rest.length); e.at = now(); let i = 0;
    for (; i + STEP <= all.length; i += STEP) chunk(e, all.slice(i, i + STEP)); e.rest = all.slice(i);
  }
  // 沒人講話時多半收不到聲音，要自己補安靜，才知道一句話講完了
  const timer = setInterval(() => {
    for (const e of ears.values()) if (now() - e.at >= 200 && now() - e.loudAt < 3000) { chunk(e, new Float32Array(STEP)); }
    if (job?.playing) for (const [id, e] of ears) if (now() - e.loudAt <= 200 && e.loudAt - Math.max(e.from, job.playing) >= T.barge) { log(`${who(id).name}插話，停下來聽`); job.stop.abort(); break; }
  }, 100); timer.unref?.();

  async function heard(id, samples, at) {
    let text = ''; try { text = await hear(wav(samples, RATE)); } catch (e) { return log('這句沒聽到：' + e.message); }
    if (text && !stopped && !muted.has(id)) take(id, text, at);
  }
  function take(id, text, at = now()) {
    const p = who(id), line = `${p.name}${p.ai ? '（也是 AI）' : ''}：${text}`; log(line); record(line); brain.note(line); if (!p.ai) rounds = 0;
    if (called(text) && /安靜|閉嘴|先不要(說|講)話/.test(text)) { hushed = true; job?.stop.abort(); want = null; return log('好，先安靜。叫名字說「可以說話了」就回來。'); }
    if (hushed) { if (called(text) && /可以(說|講)話|回來/.test(text)) hushed = false; else return; }
    if (p.ai && rounds >= T.bots) return; const n = people()?.length;
    if (called(text) || n === 1) poke('must', id, at);
    else if (now() - (told.get(id) ?? -Infinity) <= T.keep || now() - lastMaybe >= T.gap) poke('maybe', id, at);
  }
  function poke(kind, id, at) { want = { kind: want?.kind === 'must' ? 'must' : kind, id, at }; if (job?.playing) return; job?.stop.abort(); job = null; void go(); }

  async function go() {
    const me = want, mine = job = { stop: new AbortController(), playing: 0 }; want = null; const { signal } = mine.stop, line = [], said = []; let done = false, cut = false, wake = () => {};
    const next = () => { wake(); wake = () => {}; }; signal.addEventListener('abort', next, { once: true });
    const thinking = brain.reply({ must: me.kind === 'must', signal, onSentence: (t) => { if (!signal.aborted) { line.push({ text: t, sound: Promise.resolve(voice(t)).catch((e) => { log('這句念不出來：' + e.message); return null; }) }); next(); } } })
      .catch((e) => { if (!signal.aborted) log('這次沒想成：' + e.message); }).finally(() => { done = true; next(); });
    try {
      while (!signal.aborted) {
        if (!line.length) { if (done) break; await new Promise((r) => { wake = r; if (done || line.length || signal.aborted) r(); }); continue; }
        const { text, sound } = line.shift(), s = await sound; if (!s || signal.aborted) continue;
        if (!mine.playing) { // 等大家都停了才開口
          const need = me.kind === 'must' ? T.must : T.maybe, t0 = now(); while (!signal.aborted && quietFor() < need && now() - t0 < T.stale) await wait(30);
          if (signal.aborted) break; if (quietFor() < need) { mine.stop.abort(); break; }
          mine.playing = now(); log(`（講完到開口 ${((now() - me.at) / 1000).toFixed(1)} 秒）`); if (me.kind === 'maybe') lastMaybe = now(); told.set(me.id, now()); if (who(me.id).ai) rounds++;
        }
        said.push(text); log(`${name}：${text}`); await play(s, { text, signal }); if (signal.aborted) cut = true;
      }
      await thinking;
    } catch (e) { log('說話時出了點問題：' + e.message); }
    if (said.length) { record(`${name}：${said.join('')}${cut ? '（被打斷）' : ''}`); told.set(me.id, now()); if (cut) brain.note(`（你剛才說到「${said.at(-1)}」就被打斷，後面的話沒有人聽到）`); }
    if (job === mine) { job = null; if (want && !stopped) void go(); }
  }
  return {
    feed, take, quietFor,
    /** 直播留言：都記下來，叫到角色、又沒人在講話時才開口回 */
    comment(author, text) { const line = `觀眾${author}（直播留言）：${text}`; record(line); brain.note(line); if (hushed || stopped || job || !called(text) || now() - lastComment < 20000 || quietFor() < T.maybe) return false; lastComment = now(); log(line); poke('must', 'chat', now()); return true; },
    /** 固定的一句話，例如進場時說自己是 AI */
    async announce(text) { while (!stopped && (job || quietFor() < T.maybe)) await wait(200); if (stopped) return; const mine = job = { stop: new AbortController(), playing: now() }; try { for (const t of text.match(/[^。！？]+[。！？]?/g)) { const s = await voice(t); if (s && !mine.stop.signal.aborted) await play(s, { text: t, signal: mine.stop.signal }); } } catch (e) { log('開場沒說成：' + e.message); } log(`${name}：${text}`); record(`${name}：${text}`); brain.note(`（你進來時已經說過：${text}）`); if (job === mine) { job = null; if (want) void go(); } },
    ignore(id, on = true) { on ? muted.add(id) : muted.delete(id); ears.delete(id); },
    hush(on = true) { hushed = on; if (on) { want = null; job?.stop.abort(); } },
    leave(id) { ears.delete(id); },
    stop() { stopped = true; want = null; clearInterval(timer); job?.stop.abort(); },
  };
}
