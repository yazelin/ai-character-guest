#!/usr/bin/env node
// 讓角色進 Discord 語音頻道聊天。先在最上層執行 npm install 和 node call/voice.mjs setup。
//   node bot.mjs check                 檢查 discord-token.txt，印出邀請連結
//   node bot.mjs start                 上線等人叫。在語音頻道裡打 /來 它就進來
//   node bot.mjs start --chat <網址>    開自己的直播時用：順便讀直播聊天室
//   最後加 --groq                       改用 Groq 想，回得更快，但比較容易答錯
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { PassThrough } from 'node:stream'; import { createRequire } from 'node:module';
import { ready, startCall } from '../call/start.mjs'; import { resample } from '../call/voice.mjs';
const TOKEN = fileURLToPath(new URL('../discord-token.txt', import.meta.url)), log = (t) => console.log(`${new Date().toTimeString().slice(0, 8)} ${t}`);
const token = () => { const t = (process.env.DISCORD_TOKEN || (fs.existsSync(TOKEN) ? fs.readFileSync(TOKEN, 'utf8') : '')).trim(); if (!t) throw Error('還沒有 discord-token.txt，照 06-discord-voice/README.md 建一個機器人。'); return t; };

/** Discord 給 48k 立體聲，聽寫要 16k 單聲道 */
export function down(pcm) { const n = Math.floor(pcm.length / 12), o = new Float32Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < 6; k++) v += pcm.readInt16LE(i * 12 + k * 2); o[i] = v / 6 / 32768; } return o; }
/** 角色的聲音轉成 Discord 要的 48k 立體聲 */
export function up({ samples, rate }) { const x = resample(samples, rate, 48000), b = Buffer.alloc(x.length * 4); x.forEach((v, i) => { const s = Math.round(Math.max(-1, Math.min(1, v)) * 32767); b.writeInt16LE(s, i * 4); b.writeInt16LE(s, i * 4 + 2); }); return b; }

const MAX_EARS = 8; // 解碼器開太多會壞，同時最多聽 8 個人
export function listen(connection, { V, Opus, me, accept, onAudio }) {
  const live = new Map();
  const start = (id) => {
    if (id === me || live.has(id) || !accept(id)) return;
    if (live.size >= MAX_EARS) live.get([...live.entries()].sort((a, b) => a[1].at - b[1].at)[0][0]).close(); // 讓最久沒講話的先出去
    const stream = connection.receiver.subscribe(id, { end: { behavior: V.EndBehaviorType.Manual } }), dec = new Opus(48000, 2), e = { at: Date.now(), close() { if (live.get(id) !== e) return; live.delete(id); stream.destroy(); dec.delete(); } }; live.set(id, e);
    stream.on('data', (p) => { if (p.length <= 3 || live.get(id) !== e) return; e.at = Date.now(); try { onAudio(id, down(Buffer.from(dec.decode(p)))); } catch {} }); // 壞掉的封包跳過
    for (const x of ['error', 'close', 'end']) stream.on(x, e.close);
  };
  connection.receiver.speaking.on('start', start); return { drop: (id) => live.get(id)?.close(), stop() { connection.receiver.speaking.off('start', start); for (const e of [...live.values()]) e.close(); } };
}
export function speaker(connection, V) {
  const player = V.createAudioPlayer({ behaviors: { noSubscriber: V.NoSubscriberBehavior.Play } }); player.on('error', (e) => log('播放出錯：' + e.message)); connection.subscribe(player);
  return async (sound, { signal }) => { if (signal.aborted) return; const pipe = new PassThrough(), halt = () => player.stop(true); player.play(V.createAudioResource(pipe, { inputType: V.StreamType.Raw, silencePaddingFrames: 3 })); pipe.end(up(sound)); signal.addEventListener('abort', halt, { once: true });
    try { await V.entersState(player, V.AudioPlayerStatus.Playing, 5000); await V.entersState(player, V.AudioPlayerStatus.Idle, 60000); } catch { halt(); } finally { signal.removeEventListener('abort', halt); } };
}
const COMMANDS = { 來: '請角色進你現在的語音頻道', 走: '請角色離開', 安靜: '請角色先不要說話', 說話: '請角色恢復說話', 別聽我: '角色不再聽你說話', 聽我: '讓角色重新聽你說話' };
const NOTICE = (name) => `大家好，我是${name}，我是 AI。我會聽這個頻道的聲音：語音會送到 Groq 轉成文字，再交給 AI 想怎麼回，文字會留在主人的電腦。不想被我聽，請打 /別聽我。要我安靜，打 /安靜。`;

async function main([what, ...rest]) {
  if (!['check', 'start'].includes(what)) return console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 6).join('\n').replace(/^\/\/ ?/gm, ''));
  const t = token();
  if (what === 'check') {
    const get = async (p) => { const r = await fetch('https://discord.com/api/v10' + p, { headers: { Authorization: 'Bot ' + t } }); if (!r.ok) throw Error(r.status === 401 ? '金鑰不對，請到 Discord 開發者網頁重設一次再貼上' : 'Discord 回報錯誤 ' + r.status); return r.json(); }, me = await get('/users/@me'), servers = await get('/users/@me/guilds');
    console.log(`金鑰有效，機器人叫「${me.username}」。\n把它邀進伺服器（只要看頻道、傳訊息、連線、說話四種權限）：\nhttps://discord.com/oauth2/authorize?client_id=${me.id}&scope=bot%20applications.commands&permissions=${1024n + 2048n + 1048576n + 2097152n}\n${servers.length ? '已經在：' + servers.map((s) => s.name).join('、') : '還沒進任何伺服器。'}`); return;
  }
  const kit = await ready(), { Client, GatewayIntentBits: G, MessageFlags } = await import('discord.js'), V = await import('@discordjs/voice'), Opus = createRequire(import.meta.url)('opusscript'); const chat = rest.includes('--chat') ? rest[rest.indexOf('--chat') + 1] || '' : '', skip = new Set(); let call = null;
  const client = new Client({ intents: [G.Guilds, G.GuildVoiceStates], allowedMentions: { parse: [] } }), shown = (m) => (m.displayName || m.user.username).replace(/\s+/g, ' ').slice(0, 20);
  const others = (ch) => [...ch.members.values()].filter((m) => m.id !== client.user.id).map((m) => ({ id: m.id, name: shown(m), ai: m.user.bot }));
  async function leave(why) { const c = call; if (!c) return; call = null; clearInterval(c.watch); c.talk?.stop(); c.ears?.stop(); try { c.connection.destroy(); } catch {} log('離開頻道：' + why); }
  async function enter(ch) {
    const connection = V.joinVoiceChannel({ channelId: ch.id, guildId: ch.guild.id, adapterCreator: ch.guild.voiceAdapterCreator, selfDeaf: false }), c = call = { connection, ch }; connection.on('error', (e) => log('連線出錯：' + e.message));
    try {
      await V.entersState(connection, V.VoiceConnectionStatus.Ready, 20000);
      c.talk = await startCall({ ...kit, chat, log, people: () => others(ch), play: speaker(connection, V), scene: `你在 Discord 語音頻道「${ch.name}」。每一行前面是說話的人。${chat ? '這是主人的直播，標「直播留言」的是觀眾打的字。' : ''}` });
    } catch (e) { await leave('沒有準備好'); throw e; }
    for (const id of skip) c.talk.ignore(id); c.ears = listen(connection, { V, Opus, me: client.user.id, accept: (id) => !skip.has(id), onAudio: c.talk.feed });
    let alone = 0; c.watch = setInterval(() => { alone = others(ch).some((p) => !p.ai) ? 0 : alone + 1; if (alone >= 6) void leave('沒有真人在了'); }, 10000);
    connection.on(V.VoiceConnectionStatus.Disconnected, async () => { try { await Promise.race([V.entersState(connection, V.VoiceConnectionStatus.Signalling, 5000), V.entersState(connection, V.VoiceConnectionStatus.Connecting, 5000)]); } catch { if (call === c) void leave('斷線了'); } });
    log(`進到「${ch.name}」，在場：${others(ch).map((p) => p.name).join('、')}`);
  }
  client.on('interactionCreate', async (i) => {
    if (!i.isChatInputCommand()) return; const only = (content) => i.reply({ content, flags: MessageFlags.Ephemeral });
    try {
      if (i.commandName === '來') {
        const app = await client.application.fetch(), boss = app.owner?.members ? app.owner.members.has(i.user.id) : app.owner?.id === i.user.id, ch = i.guild?.voiceStates.cache.get(i.user.id)?.channel;
        if (!boss) return void await only('只有我的主人可以叫我進來。'); if (!ch) return void await only('你先進語音頻道，再叫我一次。'); if (call) return void await only('我已經在語音頻道裡了。');
        await i.deferReply(); await enter(ch); return void await i.editReply(NOTICE(kit.who.name));
      }
      if (i.commandName === '別聽我') { skip.add(i.user.id); call?.talk?.ignore(i.user.id); call?.ears?.drop(i.user.id); return void await only('好，我不聽你說話了。想恢復就打 /聽我。'); }
      if (i.commandName === '聽我') { skip.delete(i.user.id); call?.talk?.ignore(i.user.id, false); return void await only('好，我會聽你說話。'); }
      if (!call?.talk) return void await only('我現在不在語音頻道。'); if (i.guildId !== call.ch.guild.id || !call.ch.members.has(i.user.id)) return void await only('要在同一個語音頻道裡才能叫我。');
      if (i.commandName === '走') { await i.reply('好，下次見。'); return void await leave(shown(i.member) + '請它離開'); }
      if (i.commandName === '安靜') { call.talk.hush(true); return void await i.reply('好，我先安靜。'); } if (i.commandName === '說話') { call.talk.hush(false); return void await i.reply('我回來了。'); }
    } catch (e) { log('指令出錯：' + e.message); await (i.deferred || i.replied ? i.editReply('這次沒成功：' + e.message) : only('這次沒成功。')).catch(() => {}); }
  });
  client.on('voiceStateUpdate', (a, b) => { if (!call || a.channelId === b.channelId) return; if (b.id === client.user.id && !b.channelId) return void leave('被請出頻道'); if (a.channelId === call.ch.id) { call.talk?.leave(a.id); call.ears?.drop(a.id); } });
  client.once('clientReady', async () => { await client.application.commands.set(Object.entries(COMMANDS).map(([name, description]) => ({ name, description }))); log(`「${client.user.username}」上線了。你先進語音頻道，再打 /來。要關掉按 Ctrl+C。`); });
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, async () => { await leave('程式關閉'); await client.destroy(); setTimeout(() => process.exit(), 700); }); await client.login(t);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
