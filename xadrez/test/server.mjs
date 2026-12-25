// Servidor local: arquivos + a mesma lógica de salas, em memória.
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { handle } from '../src/rooms.js'
import { memoryStore } from './store.mjs'
const dist = new URL('../dist', import.meta.url).pathname
const store = memoryStore()
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' }
let skew = 0
const port = process.env.PORT || 5173
http.createServer(async (req, res) => {
  if (req.url === '/room') {
    let s = ''
    for await (const c of req) s += c
    const r = await handle(JSON.parse(s), store, () => Date.now() + skew)
    return res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.body))
  }
  if (req.url.startsWith('/avancar?ms=')) { skew += Number(req.url.split('=')[1]); return res.end() } // só para testes
  const p = path.normalize(new URL(req.url, 'http://x').pathname)
  try {
    const file = p === '/' ? '/index.html' : p
    res.writeHead(200, { 'content-type': types[file.split('.').pop()] || 'text/plain' }).end(await readFile(dist + file))
  } catch { res.writeHead(404).end() }
}).listen(port, () => console.log(`http://localhost:${port}`))
