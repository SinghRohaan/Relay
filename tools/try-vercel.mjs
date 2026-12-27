// Runs what `npm run build:vercel` made the way Vercel would: the page from static files, /api from the function, following config.json. PORT=5321 node tools/try-vercel.mjs
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
const out = resolve('.vercel/output'), fn = out + '/functions/api.func', { routes } = JSON.parse(readFileSync(out + '/config.json', 'utf8')), set = JSON.parse(readFileSync(fn + '/.vc-config.json', 'utf8'))
try { process.loadEnvFile('.env') } catch { /* no .env is fine */ }
Object.assign(process.env, set.environment); process.chdir(fn)
const { default: api } = await import('file://' + fn + '/' + set.handler)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.json': 'application/json' }
createServer((q, r) => {
  let path = decodeURIComponent(new URL(q.url, 'http://x').pathname)
  const file = () => { const f = join(out, 'static', path === '/' ? 'index.html' : path); if (!f.startsWith(join(out, 'static')) || !existsSync(f) || !statSync(f).isFile()) return false; r.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream'); r.end(readFileSync(f)); return true }
  for (const x of routes) {
    if (x.handle === 'hit') break
    if (x.handle) { if (file()) return; continue }
    if (!new RegExp('^' + x.src + '$').test(path)) continue
    for (const [k, v] of Object.entries(x.headers ?? {})) r.setHeader(k, v)
    if (x.continue) continue
    if (x.dest === '/api') { q.headers['x-real-ip'] = q.socket.remoteAddress; q.rawHeaders.push('x-real-ip', q.socket.remoteAddress); return api(q, r) }
    if (x.status) { r.statusCode = x.status; return r.end() }
    path = x.dest; if (file()) return
  }
  r.statusCode = 404; r.end()
}).listen(Number(process.env.PORT ?? 5321), () => console.log('ready'))
