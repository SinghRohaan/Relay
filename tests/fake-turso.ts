// Stands in for Turso: the same web protocol, on SQLite files in a temporary folder. Run any test with `--import ./tests/fake-turso.ts` and Relay keeps everything here.
// It runs in its own thread, because Relay's own thread sleeps while it waits for an answer.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

type Cell = { type: string; value?: string | number }
type Step = { type: string; sql?: string; stmt?: { sql: string; args?: Cell[] } }
/** The next write that contains `text` is carried out, but the answer to it gets lost. */
export const lose = (text: string) => fetch(process.env.TURSO_DATABASE_URL + '/lose', { method: 'POST', body: text }).then(r => r.text())
export const requests = () => fetch(process.env.TURSO_DATABASE_URL + '/count').then(r => r.json() as Promise<{ n: number }>).then(x => x.n)

if (!isMainThread && workerData?.fakeTurso) {
  const file = join(mkdtempSync(join(tmpdir(), 'relay-turso-')), 'db'), open = new Map<string, DatabaseSync>(); let n = 0, lost = ''
  const connect = () => { const d = new DatabaseSync(file); d.exec('PRAGMA foreign_keys = OFF; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 0'); return d }; connect().close()
  const out = (v: unknown): Cell => v === null ? { type: 'null' } : typeof v === 'number' ? Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v } : { type: 'text', value: String(v) }
  const into = (c: Cell) => c.type === 'null' ? null : c.type === 'integer' ? Number(c.value) : c.value as string | number
  const srv = createServer(async (q, r) => {
    if (q.url === '/count') return r.end(JSON.stringify({ n }))
    let body = ''; for await (const part of q) body += part
    if (q.url === '/lose') { lost = body; return r.end() }
    n++; const drop = !!lost && body.includes(lost)
    if (q.headers.authorization !== 'Bearer test-token') { r.statusCode = 401; return r.end('{"error":"no"}') }
    const { baton, requests: steps } = JSON.parse(body) as { baton: string | null; requests: Step[] }, had = baton ? open.get(baton) : connect(); if (baton) open.delete(baton)
    if (!had) { r.statusCode = 404; return r.end('{"error":"stream not found"}') }
    let closed = false
    const results = steps.map(s => {
      try {
        if (s.type === 'close') { closed = true; had.close(); return { type: 'ok', response: { type: 'close' } } }
        if (s.type === 'sequence') { had.exec(s.sql!); return { type: 'ok', response: { type: 'sequence' } } }
        const p = had.prepare(s.stmt!.sql), cols = p.columns().map(c => ({ name: c.name })), args = (s.stmt!.args ?? []).map(into)
        const rows = cols.length ? p.all(...args) as Record<string, unknown>[] : [], done = cols.length ? null : p.run(...args)
        return { type: 'ok', response: { type: 'execute', result: { cols, rows: rows.map(x => cols.map(c => out(x[c.name]))), affected_row_count: Number(done?.changes ?? 0), last_insert_rowid: null } } }
      } catch (e) { return { type: 'error', error: { message: (e as Error).message, code: /locked/.test((e as Error).message) ? 'SQLITE_BUSY' : 'SQLITE_ERROR' } } }
    })
    if (drop) { lost = ''; if (!closed) had.close(); return void r.destroy() } // Turso closes a connection nobody uses after a few seconds, which undoes an open change. Here it's at once
    let next: string | null = null; if (!closed) { next = randomBytes(8).toString('hex'); open.set(next, had) }
    r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ baton: next, base_url: null, results }))
  })
  srv.listen(0, '127.0.0.1', () => parentPort!.postMessage((srv.address() as { port: number }).port))
} else if (isMainThread && (process.env.NODE_TEST_CONTEXT || !process.argv.includes('--test')) && !process.execArgv.includes('--test')) { // one each for every test file, none for the runner that starts them
  const w = new Worker(new URL(import.meta.url), { workerData: { fakeTurso: true }, execArgv: ['--no-warnings'] })
  process.env.TURSO_DATABASE_URL = 'http://127.0.0.1:' + await new Promise<number>(k => w.once('message', k)); process.env.TURSO_AUTH_TOKEN = 'test-token'; w.unref()
}
