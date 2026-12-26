// 把角色畫在畫布上，說話時嘴巴會動。直播畫面和網頁通話的鏡頭共用。
export function makeFace(canvas, { closed, open, background = '', caption = true }) {
  const g = canvas.getContext('2d'), load = (src) => { if (!src) return null; const i = new Image(); i.src = src; return i; }, shut = load(closed), wide = load(open); let words = '', levels = [], t0 = 0, until = 0, isOpen = false, flip = 0;
  const lines = (t, w) => { const o = ['']; for (const c of t) { if (g.measureText(o.at(-1) + c).width > w && !/[，。！？、」]/.test(c)) o.push(''); o[o.length - 1] += c; } return o.slice(-3); };
  function draw() {
    const now = performance.now(), W = canvas.width, H = canvas.height, on = now < until, level = on ? levels[Math.floor((now - t0) / 50)] || 0 : 0, want = level > 0.25; if (want !== isOpen && now - flip > 70) { isOpen = want; flip = now; }
    if (background) { g.fillStyle = background; g.fillRect(0, 0, W, H); } else g.clearRect(0, 0, W, H);
    const pic = isOpen && wide?.naturalWidth ? wide : shut; // 只有一張圖時，用上下輕輕動代替嘴巴
    if (pic?.naturalWidth) { const k = Math.min(W / pic.naturalWidth, H / pic.naturalHeight) * 0.96, w = pic.naturalWidth * k, h = pic.naturalHeight * k, y = Math.sin(now / 900) * H * 0.004 - (wide ? 0 : level * H * 0.02); g.drawImage(pic, (W - w) / 2, H - h + H * 0.01 + y, w, h); }
    if (caption && words && now < until + 1200) { const s = Math.round(H * 0.06); g.font = `700 ${s}px "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; const all = lines(words, W * 0.88); all.forEach((l, i) => { const y = H - s * (0.7 + (all.length - 1 - i) * 1.35); g.lineWidth = s * 0.28; g.strokeStyle = '#1b1b24'; g.strokeText(l, W / 2, y); g.fillStyle = '#fff'; g.fillText(l, W / 2, y); }); }
  }
  const timer = setInterval(draw, 33); draw();
  return { say(text, mouth) { words = text; levels = mouth; t0 = performance.now(); until = t0 + mouth.length * 50; }, hush() { until = 0; words = ''; }, stop() { clearInterval(timer); } };
}
