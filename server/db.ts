import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, createHash } from 'node:crypto'
import type { Today } from '../shared/api.ts'

const dir = process.env.RELAY_DATA ?? 'data'
mkdirSync(dir, { recursive: true })
export const db = new DatabaseSync(join(dir, 'relay.db'))
db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, name TEXT NOT NULL, pass TEXT NOT NULL, tz TEXT NOT NULL, created INTEGER NOT NULL, profile TEXT, look TEXT, settings TEXT);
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
CREATE INDEX IF NOT EXISTS workouts_user ON workouts(user, day); CREATE INDEX IF NOT EXISTS meets_day ON meets(day);`)

try { db.exec("ALTER TABLE nudges ADD COLUMN kind TEXT NOT NULL DEFAULT 'asking'") } catch { /* already there */ }

type Val = string | number | null
export const all = <T>(sql: string, ...v: Val[]) => db.prepare(sql).all(...v) as T[]
export const one = <T>(sql: string, ...v: Val[]) => db.prepare(sql).get(...v) as T | undefined
export const run = (sql: string, ...v: Val[]) => db.prepare(sql).run(...v)
export const id = (n = 12) => randomBytes(n).toString('base64url')
export const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex')
/** 'YYYY-MM-DD' for this moment where the user lives. */
export const dayIn = (tz: string, at = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
export type UserRow = { id: string; username: string; name: string; pass: string; tz: string; created: number; profile: string | null; look: string | null; settings: string | null }
export const user = (uid: string) => one<UserRow>('SELECT * FROM users WHERE id = ?', uid)
/** What someone said about training today. Yesterday's answer never counts. */
export function todayOf(u: UserRow, at = Date.now()): Today { const t = one<{ day: string; said: Today['said']; short: number }>('SELECT day, said, short FROM today WHERE user = ?', u.id); return t?.day === dayIn(u.tz, at) ? { said: t.said, short: !!t.short } : { said: null, short: false } }
export const setToday = (u: UserRow, t: Partial<Today>, at = Date.now()) => { const x = { ...todayOf(u, at), ...t }; run('INSERT INTO today VALUES (?,?,?,?) ON CONFLICT(user) DO UPDATE SET day = excluded.day, said = excluded.said, short = excluded.short', u.id, dayIn(u.tz, at), x.said, +x.short) }
