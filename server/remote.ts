// The same SQLite, kept by Turso instead of a file on this computer. For hosts such as Vercel, where files don't last.
//
// Relay's rules read, decide and write without waiting in between, which is what keeps them simple. So a query here waits too:
// a worker thread talks to Turso, and this thread sleeps until the answer is back.
import { MessageChannel, receiveMessageOnPort, Worker } from 'node:worker_threads'
import type { Store, Val } from './db.ts'

type Cell = { type: 'null' | 'integer' | 'float' | 'text' | 'blob'; value?: string | number }
type Result = { cols: { name: string }[]; rows: Cell[][]; affected_row_count: number }
type Reply = { baton: string | null; base_url: string | null; results: ({ type: 'ok'; response: { result?: Result } } | { type: 'error'; error: { message: string; code?: string } })[] }
type Step = { type: 'execute'; stmt: { sql: string; args?: Cell[] } } | { type: 'sequence'; sql: string } | { type: 'close' }

const WAIT = 10_000
/** Runs in the worker: one request at a time, and the answer is on the port before the other thread wakes. */
const POST = `const { workerData: { port, flag } } = require('node:worker_threads')
port.on('message', async ({ id, url, token, body }) => {
  let out
  try { const r = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(${WAIT}) }); out = { id, status: r.status, text: await r.text() } }
  catch (e) { out = { id, status: 0, text: String(e?.cause?.code ?? e?.name ?? e) } }
  port.postMessage(out); Atomics.add(flag, 0, 1); Atomics.notify(flag, 0)
})`

const cell = (v: Val): Cell => v === null ? { type: 'null' } : typeof v === 'string' ? { type: 'text', value: v } : Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v }
const plain = (c: Cell) => c.type === 'null' ? null : c.type === 'integer' ? Number(c.value) : c.value
const FK: Step = { type: 'execute', stmt: { sql: 'PRAGMA foreign_keys = ON' } } // every connection starts without them, and deleting an account relies on them
const CLOSE: Step = { type: 'close' }
export class RemoteError extends Error { code: string; constructor(message: string, code: string) { super(message); this.code = code } }

export function remote(address: string, token: string): Store {
  const home = address.replace(/^(?:libsql|turso|wss):/, 'https:').replace(/\/+$/, '')
  const flag = new Int32Array(new SharedArrayBuffer(4)), { port1, port2 } = new MessageChannel()
  const worker = new Worker(POST, { eval: true, workerData: { port: port2, flag }, transferList: [port2] }); worker.unref(); port1.unref()
  let asked = 0, spoke = 0, inside: { baton: string; at: string } | null = null
  /** What was read since the last write. It is dropped as soon as this thread does anything else, so nobody sees old news. */
  let seen = new Map<string, Result>(), resting = false
  const forget = () => { seen = new Map() }

  function post(steps: Step[], baton: string | null, at: string): Reply {
    const id = ++asked, till = Date.now() + WAIT + 1000
    port1.postMessage({ id, url: at + '/v2/pipeline', token, body: JSON.stringify({ baton, requests: steps }) })
    for (;;) {
      const was = Atomics.load(flag, 0), got = receiveMessageOnPort(port1)?.message as { id: number; status: number; text: string } | undefined
      if (got?.id === id) {
        if (got.status !== 200) throw new RemoteError(`The database answered ${got.status || 'nothing'}: ${got.text.slice(0, 200)}`, got.status ? 'HTTP' : 'NETWORK')
        spoke = Date.now(); return JSON.parse(got.text) as Reply
      }
      if (got) continue // an answer nobody is waiting for anymore
      if (Date.now() > till) throw new RemoteError('The database took too long.', 'NETWORK')
      Atomics.wait(flag, 0, was, till - Date.now())
    }
  }
  const last = (r: Reply, n: number) => { for (const x of r.results) if (x.type === 'error') throw new RemoteError(x.error.message, x.error.code ?? ''); return (r.results[n] as { response: { result: Result } }).response.result }
  /** A server that was asleep often finds its old connection closed. Reading, or starting a change, is then simply tried once more. */
  const send = (steps: Step[]) => { try { return post(steps, null, home) } catch (e) { if (e instanceof RemoteError && e.code === 'NETWORK' && !/Timeout|too long/.test(e.message)) return post(steps, null, home); throw e } }

  function ask(sql: string, v: Val[]): Result {
    const step: Step = { type: 'execute', stmt: { sql, args: v.map(cell) } }
    if (!inside) {
      if (/^\s*SELECT/i.test(sql)) return last(send([FK, step, CLOSE]), 1)
      if (Date.now() - spoke > 3000) send([{ type: 'execute', stmt: { sql: 'SELECT 1' } }, CLOSE]) // makes sure of the connection first, because a write is never sent twice: the first one may have arrived
      return last(post([FK, step, CLOSE], null, home), 1)
    }
    const r = post([step], inside.baton, inside.at)
    if (r.baton) inside = { baton: r.baton, at: r.base_url ?? inside.at }
    return last(r, 0)
  }
  function read(sql: string, v: Val[]) {
    const k = JSON.stringify([sql, v]), had = seen.get(k); if (had) return had
    const r = ask(sql, v); seen.set(k, r)
    if (!resting) { resting = true; queueMicrotask(() => { resting = false; forget() }) }
    return r
  }
  const rows = (r: Result) => r.rows.map(row => Object.fromEntries(row.map((c, i) => [r.cols[i].name, plain(c)])))

  return {
    all: (sql, ...v) => { if (/^\s*SELECT/i.test(sql)) return rows(read(sql, v)); forget(); try { return rows(ask(sql, v)) } finally { forget() } }, // INSERT ... RETURNING writes too
    run: (sql, ...v) => { forget(); try { return { changes: ask(sql, v).affected_row_count } } finally { forget() } },
    script: sql => { forget(); last(send([{ type: 'sequence', sql }, CLOSE]), 0) },
    begin: () => {
      forget(); const r = send([FK, { type: 'execute', stmt: { sql: 'BEGIN IMMEDIATE' } }])
      const bad = r.results.find(x => x.type === 'error'); if (bad?.type === 'error') { if (r.baton) try { post([CLOSE], r.baton, r.base_url ?? home) } catch { /* it closes by itself */ } throw new RemoteError(bad.error.message, bad.error.code ?? '') }
      if (!r.baton) throw new RemoteError('The database did not keep the connection.', 'HTTP')
      inside = { baton: r.baton, at: r.base_url ?? home }
    },
    end: keep => {
      const was = inside; inside = null; forget(); if (!was) return
      if (keep) last(post([{ type: 'execute', stmt: { sql: 'COMMIT' } }, CLOSE], was.baton, was.at), 0)
      else try { post([{ type: 'execute', stmt: { sql: 'ROLLBACK' } }, CLOSE], was.baton, was.at) } catch { /* closing it undoes it as well */ }
    },
  }
}
