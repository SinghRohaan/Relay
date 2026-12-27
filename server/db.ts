import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Today } from '../shared/api.ts'
import { remote } from './remote.ts'

export type Val = string | number | null
/** Where everything is kept: a file here, or the same thing at Turso when TURSO_DATABASE_URL is set. */
export type Store = { all(sql: string, ...v: Val[]): Record<string, unknown>[]; run(sql: string, ...v: Val[]): { changes: number }; script(sql: string): void; begin(): void; end(keep: boolean): void }
const TABLES = `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, name TEXT NOT NULL, pass TEXT NOT NULL, tz TEXT NOT NULL, created INTEGER NOT NULL, profile TEXT, look TEXT, settings TEXT);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, label TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, secret TEXT NOT NULL, label TEXT NOT NULL, user TEXT REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (a, b));
CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS workouts (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL, shared INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS nudges (id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'asking');
CREATE TABLE IF NOT EXISTS meets (id TEXT PRIMARY KEY, host TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS calls (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, meet TEXT, at INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS today (user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, said TEXT, short INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS spent (at INTEGER NOT NULL, who TEXT NOT NULL, call TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wrote (at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS spent_at ON spent(at);
CREATE INDEX IF NOT EXISTS workouts_user ON workouts(user, day); CREATE INDEX IF NOT EXISTS meets_day ON meets(day);
CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, n INTEGER NOT NULL, till INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS held (id TEXT PRIMARY KEY, till INTEGER NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS read (hash TEXT PRIMARY KEY, json TEXT NOT NULL);`

function file(): Store {
  const { DatabaseSync: Open } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: typeof DatabaseSync } // only loaded when it is used
  const dir = process.env.RELAY_DATA ?? 'data'; mkdirSync(dir, { recursive: true })
  const db = new Open(join(dir, 'relay.db')); db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000')
  return { all: (sql, ...v) => db.prepare(sql).all(...v) as Record<string, unknown>[], run: (sql, ...v) => ({ changes: Number(db.prepare(sql).run(...v).changes) }), script: sql => db.exec(sql), begin: () => db.exec('BEGIN IMMEDIATE'), end: keep => db.exec(keep ? 'COMMIT' : 'ROLLBACK') }
}
const away = process.env.TURSO_DATABASE_URL, store = away ? remote(away, process.env.TURSO_AUTH_TOKEN ?? '') : file()


let deep = 0
const nap = (ms: number) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) }
/** Only one Relay can write at a time. When another one is at it, this waits its turn, for about five seconds at most. */
function patient<T>(f: () => T): T {
  if (deep) return f() // it's our turn already
  for (let n = 0; ; n++) try { return f() } catch (e) { if (n >= 40 || !/locked|busy/i.test((e as Error).message + (e as { code?: string }).code)) throw e; nap(25 + n * 5) }
}
export const all = <T>(sql: string, ...v: Val[]) => patient(() => store.all(sql, ...v)) as T[]
export const one = <T>(sql: string, ...v: Val[]) => all<T>(sql, ...v)[0] as T | undefined
export const run = (sql: string, ...v: Val[]) => patient(() => store.run(sql, ...v))
patient(() => store.script(TABLES))
if (!away) try { store.script("ALTER TABLE nudges ADD COLUMN kind TEXT NOT NULL DEFAULT 'asking'") } catch { /* already there. Only files from before 27 December need it */ }
/** Everything in `f` happens, or none of it does, and nobody else changes anything meanwhile. Use it to read something and write it back: there may be more than one Relay on the same database. One inside another is part of the outer one. */
export function atomic<T>(f: () => T): T {
  if (deep) return f()
  patient(() => store.begin())
  deep++
  try { const x = f(); store.end(true); return x } catch (e) { try { store.end(false) } catch { /* it never got that far */ } throw e } finally { deep-- }
}
/** Holds a name so only one request works on it, wherever it runs. Gives what `letGo` needs, or null when someone else has it. It lets go by itself after `ms`, in case a server stops halfway. */
export function hold(name: string, ms = 90_000, now = Date.now()): string | null {
  const who = id()
  try { return run('INSERT INTO held VALUES (?1,?2,?3) ON CONFLICT(id) DO UPDATE SET till = excluded.till, who = excluded.who WHERE held.till < ?4', name, now + ms, who, now).changes ? who : null }
  catch (e) { if (one('SELECT 1 FROM held WHERE id = ? AND who = ?', name, who)) return who; throw e } // the answer got lost, but it did arrive
}
export const letGo = (name: string, who: string) => { run('DELETE FROM held WHERE id = ? AND who = ?', name, who) }
/** Gives many rows of a table their new `json` at once, so it is one trip however many there are. */
export const rewrite = (table: 'meets' | 'calls', rows: { id: string; json: string }[]) => { if (rows.length) run(`UPDATE ${table} SET json = (SELECT json_extract(value, '$.json') FROM json_each(?1) WHERE json_extract(value, '$.id') = ${table}.id) WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(?1))`, JSON.stringify(rows)) }
export const id = (n = 12) => randomBytes(n).toString('base64url')
export const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex')
/** 'YYYY-MM-DD' for this moment where the user lives. */
export const dayIn = (tz: string, at = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
export type UserRow = { id: string; username: string; name: string; pass: string; tz: string; created: number; profile: string | null; look: string | null; settings: string | null }
export const user = (uid: string) => one<UserRow>('SELECT * FROM users WHERE id = ?', uid)
/** What someone said about training today. Yesterday's answer never counts. */
export function todayOf(u: UserRow, at = Date.now()): Today { const t = one<{ day: string; said: Today['said']; short: number }>('SELECT day, said, short FROM today WHERE user = ?', u.id); return t?.day === dayIn(u.tz, at) ? { said: t.said, short: !!t.short } : { said: null, short: false } }
export const setToday = (u: UserRow, t: Partial<Today>, at = Date.now()) => atomic(() => { const x = { ...todayOf(u, at), ...t }; run('INSERT INTO today VALUES (?,?,?,?) ON CONFLICT(user) DO UPDATE SET day = excluded.day, said = excluded.said, short = excluded.short', u.id, dayIn(u.tz, at), x.said, +x.short) })
