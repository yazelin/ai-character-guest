#!/usr/bin/env node
// 開第 3、4 集的網頁，只有這台電腦連得到。用法：node serve.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const R = path.dirname(fileURLToPath(import.meta.url)), PORT = Number(process.env.PORT || 8123);
const FILES = { '/': 'home', '/room.js': 'text/javascript', '/room.css': 'text/css', '/03-hear-and-see/': 'text/html', '/04-speak/': 'text/html', '/04-speak/talk.js': 'text/javascript' }; // 只給這幾個檔案
http.createServer((q, r) => {
  const p = q.url.split('?')[0], type = FILES[p]; if (!type) return r.writeHead(404).end();
  if (type === 'home') return r.writeHead(302, { location: '/03-hear-and-see/' }).end();
  r.writeHead(200, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store' }).end(fs.readFileSync(path.join(R, p.endsWith('/') ? p + 'index.html' : p)));
}).listen(PORT, '127.0.0.1', () => console.log(`第 3 集：http://localhost:${PORT}/03-hear-and-see/\n第 4 集：http://localhost:${PORT}/04-speak/\n用完按 Ctrl+C 關掉。`)).on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? '已經開著了，或換一個：PORT=8124 node serve.mjs' : e.message); process.exit(1); });
