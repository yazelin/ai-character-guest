// 讀自己這場 YouTube 直播的聊天室。只讀，不發言。
import { connect, open } from '../chrome.mjs'; import { room, videoId } from '../03-live-chat/watch.mjs';
export async function follow(url, { on, log = console.log, every = 2000 }) {
  const page = await connect((await open(`https://www.youtube.com/live_chat?is_popout=1&v=${videoId(url)}`)).id), chat = room(page), seen = new Set(); let first = true, off = false, sick = false;
  const look = async () => { if (off) return; try { for (const m of await chat.read()) if (!seen.has(m.id)) { seen.add(m.id); if (!first) on(m); } if (first) log('接上直播聊天室了。'); first = sick = false; } catch (e) { if (/關掉/.test(e.message)) { off = true; return log('聊天室分頁關掉了，之後看不到留言。'); } if (!sick) log('聊天室暫時讀不到：' + e.message); sick = true; } setTimeout(look, every); };
  setTimeout(look, 3000); return () => { off = true; page.send('Page.close').catch(() => {}); };
}
