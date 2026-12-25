#!/usr/bin/env node
// 讓角色自己出門逛。照 plan.json 的時間，去看有沒有新內容，有才問 AI，留言先放進待確認清單。
//   node daily.mjs start         一直開著，時間到就去逛
//   node daily.mjs once          現在就去逛一圈
//   node daily.mjs list          列出等你看的留言
//   node daily.mjs send <編號>    你同意以後才執行。YouTube 會幫你送出
//   node daily.mjs drop <編號>    不要這則
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { connect, open } from '../chrome.mjs'; import { think } from '../think.mjs';
import { buildPrompt, check, checkPlan, due, left, pickNew, siteOf, today } from './rounds.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), file = (f) => path.join(HERE, f), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (f) => fs.readFileSync(file(f), 'utf8').trim(), stamp = () => new Date().toTimeString().slice(0, 5), log = (t) => console.log(`${stamp()} ${t}`);
const load = () => (fs.existsSync(file('state.json')) ? JSON.parse(text('state.json')) : { seen: {}, drafts: [], last: '', next: 1 });
function save(s) {
  fs.writeFileSync(file('state.json.tmp'), JSON.stringify(s, null, 1)); fs.renameSync(file('state.json.tmp'), file('state.json'));
  const w = s.drafts.filter((d) => d.status === 'waiting');
  fs.writeFileSync(file('待確認.md'), `# 等你看的留言\n\n${w.map((d) => `## ${d.id}. ${d.title}\n\n${d.url}\n\n> ${d.comment}\n`).join('\n') || '現在沒有。\n'}`);
}
function plan() {
  if (!fs.existsSync(file('plan.json'))) throw Error('還沒有 plan.json。請你的 AI 助手照 AGENTS.md 的「讓角色自己過日子」問你幾個問題，幫你寫好');
  const p = JSON.parse(text('plan.json')), bad = checkPlan(p); if (bad.length) throw Error('plan.json 要改：' + bad.join('、')); return p;
}
async function visit(url, work) { const tab = await open(url), page = await connect(tab.id); try { await wait(3000); return await work(page); } finally { await page.send('Page.close').catch(() => {}); page.close(); } }

const until = async (get, ok, tries = 15) => { let v; for (let i = 0; i < tries; i++) { v = await get(); if (ok(v)) break; await wait(1000); } return v; };
const links = (url) => visit(url, (page) => until(() => page.run((site) => {
  const want = site === 'youtube' ? /youtube\.com\/(watch\?v=[\w-]{11}|shorts\/[\w-]{11})/ : /larch\.ink\/(@[^/]+\/posts\/[^/?#]+|play\/market\/[^/]+\/[^/?#]+)/, m = new Map();
  for (const a of document.querySelectorAll('main a[href], ytd-app a[href], a[href]')) { const u = a.href.match(want)?.[0]; if (!u) continue; const t = (a.title || a.innerText || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim(), k = 'https://' + (site === 'youtube' ? 'www.' : '') + u; if (!m.has(k) || t.length > m.get(k).length) m.set(k, t); }
  return [...m].map(([url, title]) => ({ url, title })).slice(0, 60);
}, siteOf(url)), (l) => l.length));

/** 讀一個作品。YouTube 要有逐字稿才算看過 */
const read = (url) => visit(url, async (page) => {
  if (siteOf(url) !== 'youtube') return until(() => page.run(() => ({ title: document.title, text: (document.querySelector('main') || document.body).innerText.slice(0, 20000) })), (p) => p.text.length > 200, 8);
  await until(() => page.run(() => !!document.querySelector('ytd-watch-metadata #expand, #description-inline-expander #expand')), Boolean);
  await page.run(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)); document.querySelector('video')?.pause(); document.querySelector('ytd-watch-metadata #expand, #description-inline-expander #expand')?.click(); await wait(1200);
    document.querySelector('ytd-video-description-transcript-section-renderer button')?.click();
    for (let i = 0; i < 16 && !document.querySelector('ytd-transcript-segment-renderer, transcript-segment-view-model'); i++) await wait(500);
  });
  return page.run(() => {
    const lines = [...document.querySelectorAll('ytd-transcript-segment-renderer .segment-text, transcript-segment-view-model')].map((e) => e.innerText.replace(/\s+/g, ' ').trim());
    const about = document.querySelector('#description-inline-expander, ytd-watch-metadata #description')?.innerText.slice(0, 2000) || '';
    return { title: document.title.replace(/ - YouTube$/, ''), text: lines.length ? `說明：${about}\n逐字稿：\n${lines.join('\n').slice(0, 20000)}` : '' };
  });
});

/** 在 YouTube 影片底下留言。送出後真的看到自己的留言才算成功 */
export async function postYouTube(page, comment) {
  const box = await page.run(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)); document.querySelector('video')?.pause();
    for (let i = 0; i < 20 && !document.querySelector('ytd-comment-simplebox-renderer #simplebox-placeholder'); i++) { (document.querySelector('ytd-comments') || document.documentElement).scrollIntoView({ block: 'start' }); scrollBy(0, 300); await wait(700); }
    const p = document.querySelector('ytd-comment-simplebox-renderer #simplebox-placeholder'); if (!p) return '找不到留言框，可能還沒登入或關閉留言'; p.click(); await wait(900);
    const e = document.querySelector('ytd-comment-simplebox-renderer #contenteditable-root'); if (!e) return '留言框打不開'; if (e.innerText.trim()) return '留言框裡已經有字'; e.focus(); return '';
  });
  if (box) throw Error(box);
  await page.send('Input.insertText', { text: comment }); await wait(700);
  const sent = await page.run((c) => { const e = document.querySelector('ytd-comment-simplebox-renderer #contenteditable-root'), b = document.querySelector('ytd-comment-simplebox-renderer #submit-button button'); if (e?.innerText.trim() !== c || !b || b.disabled) return false; b.click(); return true; }, comment);
  if (!sent) throw Error('字沒打好，沒有送出');
  for (let i = 0; i < 12; i++) { await wait(1000); if (await page.run((c) => [...document.querySelectorAll('ytd-comment-thread-renderer #content-text')].some((e) => e.innerText.trim() === c), comment)) return; }
  throw Error('按了送出，但沒看到留言，請你去影片底下確認，不要重送');
}
async function send(s, d) {
  if (siteOf(d.url) !== 'youtube') throw Error('Larch 請用 chrome.mjs 打開那一頁，把留言打進去，給使用者看過再送出');
  d.status = 'sending'; save(s); // 先記下來，中途斷掉也不會重送
  try { await visit(d.url, (page) => postYouTube(page, d.comment)); d.status = 'sent'; log(`送出了：${d.title}`); } catch (e) { d.status = /不要重送/.test(e.message) ? 'unsure' : 'waiting'; save(s); throw e; } save(s);
}

async function round() {
  const p = plan(), s = load(), character = fs.readFileSync(file('../character.md'), 'utf8').trim(), rules = fs.readFileSync(file('../01-watch-then-comment/rules.md'), 'utf8').trim(); let asked = 0;
  for (const place of p.places) {
    try {
      const found = await links(place.url), first = !s.seen[place.url], seen = s.seen[place.url] || [], fresh = pickNew({ links: found, seen, first });
      if (!found.length) { log(`${place.name}：沒找到作品連結，下次再看`); continue; }
      if (first) s.seen[place.url] = found.map((l) => l.url).filter((u) => !fresh.some((f) => f.url === u)); save(s);
      if (!fresh.length) { log(`${place.name}：沒有新的`); continue; }
      for (const item of fresh) {
        if (!left(s, p, Date.now())) { log(`今天寫滿 ${p.max_per_day} 則了，剩下的明天再看`); return { asked }; }
        const page = await read(item.url); s.seen[place.url].push(item.url); save(s);
        if (page.text.length < 40) { log(`${place.name}：〈${page.title || item.title}〉沒有逐字稿或文字，不假裝看過`); continue; }
        const visited = s.drafts.filter((d) => d.status === 'sent').slice(-15); const prompt = buildPrompt({ character, rules, page, visited }); let r;
        for (let i = 0; i < 2; i++) { asked++; r = check({ answer: await think(r ? `${prompt}\n\n上一次寫的不能用：${r.problems.join('、')}。請重寫。` : prompt), page, visited }); if (!r.problems.length) break; }
        if (r.problems.length) { log(`〈${page.title}〉的留言不能用：${r.problems.join('、')}`); continue; } if (!r.comment) { log(`看完〈${page.title}〉，沒有想說的`); continue; }
        const d = { id: s.next++, day: today(Date.now()), url: item.url, title: page.title, comment: r.comment, status: 'waiting' }; s.drafts.push(d); save(s); log(`看完〈${page.title}〉，想說：${r.comment}`);
        if (p.auto_send.includes(siteOf(d.url))) await send(s, d).catch((e) => log(`沒送出：${e.message}`));
      }
    } catch (e) { log(`${place.name}：這次沒看成（${e.message}）`); }
  }
  const n = s.drafts.filter((d) => d.status === 'waiting').length; log(`逛完了，問了 AI ${asked} 次，${n} 則等你看。`); return { asked };
}

async function main([what, id]) {
  if (what === 'once') return void (await round());
  if (what === 'start') { const p = plan(); log(`開始過日子：每天 ${p.times.join('、')} 出門，去 ${p.places.map((x) => x.name).join('、')}。要停按 Ctrl+C。`); for (;;) { const s = load(), slot = due({ times: plan().times, last: s.last, now: Date.now() }); if (slot) { s.last = slot; save(s); await round(); } await wait(30000); } }
  const s = load();
  if (what === 'list') { const w = s.drafts.filter((d) => d.status === 'waiting' || d.status === 'unsure'); return console.log(w.map((d) => `${d.id}. ${d.title}${d.status === 'unsure' ? '（不確定有沒有送出）' : ''}\n   ${d.url}\n   ${d.comment}`).join('\n') || '沒有等你看的留言。'); }
  if (what === 'send' || what === 'drop') { const d = s.drafts.find((x) => x.id === Number(id) && x.status === 'waiting'); if (!d) throw Error('找不到這個編號，先用 list 看'); if (what === 'send') return send(s, d); d.status = 'dropped'; save(s); return console.log('拿掉了。'); }
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 7).join('\n').replace(/^\/\/ ?/gm, ''));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then(() => process.exit(process.exitCode || 0), (e) => { console.error(e.message); process.exit(1); });
