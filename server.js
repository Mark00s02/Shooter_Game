// Local static server: browsers refuse to load 3D models from file:// pages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { exec } from 'node:child_process';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url)), port = Number(process.env.PORT) || 8049, url = `http://localhost:${port}/`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.gltf': 'model/gltf+json', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
const open = () => { if (!process.env.NO_OPEN) exec(process.platform === 'win32' ? `start "" ${url}` : `open ${url}`); };
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, url).pathname), file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) throw 0;
    const body = await readFile(file); res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).on('error', e => { if (e.code === 'EADDRINUSE') { console.log('Already running, opening the browser.'); open(); } else throw e; })
  .listen(port, '127.0.0.1', () => { console.log(`The game is running at ${url}\nKeep this window open while you play.`); open(); });
