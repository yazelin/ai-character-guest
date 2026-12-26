// 在通話網頁載入前先放進去：把角色的聲音當麥克風、角色圖當鏡頭，再把別人的聲音交給程式。不用安裝虛擬音效卡。
// 由 call.mjs 組好後執行；makeFace 來自 call/face.js。
function setupCall({ closed, open, background, meet }) {
  if (window.__call) return; const c = (window.__call = { heard: 0, tracks: 0 }), media = navigator.mediaDevices; if (!media) return;
  c.all = new Set(); const Ctx = window.AudioContext; window.AudioContext = class extends Ctx { constructor(...a) { super(...a); c.all.add(this); this.addEventListener('statechange', () => { if (this.state === 'closed') c.all.delete(this); }); } };
  function ready() {
    if (c.ctx) return; c.ctx = new AudioContext(); c.out = c.ctx.createMediaStreamDestination(); const hum = c.ctx.createConstantSource(); hum.offset.value = 0; hum.connect(c.out); hum.start(); // 一直有訊號，網站才不會說麥克風壞了
    c.canvas = document.createElement('canvas'); c.canvas.width = 1280; c.canvas.height = 720; c.face = makeFace(c.canvas, { closed, open, background, caption: false }); c.cam = c.canvas.captureStream(20); c.ctx.resume();
  }
  const mic = { deviceId: 'character-mic', groupId: 'character', kind: 'audioinput', label: '角色的聲音' }, cam = { deviceId: 'character-cam', groupId: 'character', kind: 'videoinput', label: '角色的畫面' }, box = (d) => ({ ...d, toJSON: () => d });
  const copy = (t, d) => { const k = t.clone(), get = k.getSettings.bind(k); Object.defineProperty(k, 'label', { value: d.label }); k.getSettings = () => ({ ...get(), deviceId: d.deviceId, groupId: d.groupId }); return k; };
  media.getUserMedia = async (want = {}) => { ready(); const s = new MediaStream(); if (want.audio) s.addTrack(copy(c.out.stream.getAudioTracks()[0], mic)); if (want.video) s.addTrack(copy(c.cam.getVideoTracks()[0], cam)); return s; };
  const list = media.enumerateDevices.bind(media); media.enumerateDevices = async () => [box(mic), box(cam), ...(await list()).filter((d) => d.kind === 'audiooutput')];
  const ask = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = async (d) => { const r = await ask(d); if (/^(microphone|camera)$/.test(d?.name)) Object.defineProperty(r, 'state', { get: () => 'granted' }); return r; };
  // 角色的 Chrome 不從喇叭出聲，不然你會聽到兩次
  const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
  const link = AudioNode.prototype.connect;
  // 把一路聲音降到 16k，有聲音才交給程式
  function send(ctx, from) {
    const id = 'v' + c.tracks++, node = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain(); mute.gain.value = 0; let tail = 0;
    node.onaudioprocess = (e) => { const f = e.inputBuffer.getChannelData(0); let top = 0; for (const x of f) top = Math.max(top, Math.abs(x)); if (top >= 0.004) tail = 5; else if (!tail) return; else tail--; c.heard++;
      const k = ctx.sampleRate / 16000, n = Math.floor(f.length / k), o = new Uint8Array(n * 2), v = new DataView(o.buffer); for (let i = 0; i < n; i++) { let sum = 0, m = 0; for (let j = Math.floor(i * k); j < (i + 1) * k && j < f.length; j++) { sum += f[j]; m++; } v.setInt16(i * 2, Math.max(-1, Math.min(1, sum / m)) * 32767, true); }
      window.characterHeard?.(id + ',' + btoa(String.fromCharCode(...o))); };
    link.call(from, node); link.call(node, mute); link.call(mute, ctx.destination); return () => { from.disconnect(node); node.disconnect(); mute.disconnect(); };
  }
  if (meet) { // Meet 自己解碼聲音，標準的遠端音軌是空的，所以改接它要送去喇叭的那幾路
    const known = new WeakSet(); AudioNode.prototype.connect = function (to, ...rest) { if (!(to instanceof AudioDestinationNode) || this.context === c.ctx || this.context instanceof OfflineAudioContext) return link.call(this, to, ...rest); if (!known.has(this)) { known.add(this); send(this.context, this); } return to; };
  } else {
    const tap = (track) => { const stream = new MediaStream([track]), el = new Audio(); el.srcObject = stream; el.muted = true; el.play().catch(() => {}); c.keep = (c.keep || []).concat(el); // Chrome 要有人播放，才會把遠端聲音交出來
      const ctx = (c.ear ||= new AudioContext({ sampleRate: 16000 })), off = send(ctx, ctx.createMediaStreamSource(stream)); track.addEventListener('ended', () => { off(); el.srcObject = null; }); };
    const Peer = window.RTCPeerConnection; window.RTCPeerConnection = class extends Peer { constructor(...a) { super(...a); this.addEventListener('track', (e) => { if (e.track.kind === 'audio') tap(e.track); }); } };
  }
  // Chrome 規定網頁被人碰過才能出聲，網站自己的聲音通道也會被擋，所以全部記下來，call.mjs 每次巡視都叫醒一次
  c.wake = () => { for (const x of c.all) if (x.state === 'suspended') x.resume(); };
  let now = null;
  c.play = (b64, rate, mouth) => new Promise((ok) => { ready(); c.wake(); c.hush(); const raw = atob(b64), n = raw.length / 2, b = c.ctx.createBuffer(1, n, rate), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const x = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8); d[i] = (x > 32767 ? x - 65536 : x) / 32768; }
    const s = c.ctx.createBufferSource(); s.buffer = b; s.connect(c.out); s.onended = () => { if (now === s) now = null; ok(true); }; now = s; s.start(); c.face.say('', mouth); });
  c.hush = () => { try { now?.stop(); } catch {} c.face?.hush(); };
}
