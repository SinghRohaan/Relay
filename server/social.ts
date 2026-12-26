// State, invites and friends. Routes are mounted under /api by app.ts.
import { Hono, type Context } from 'hono'
import { etag } from 'hono/etag'
import type { Friend, Look, Nudge, Profile, Settings, State, Workout } from '../shared/api.ts'
import { SETTINGS } from '../shared/api.ts'
import { signedIn, zone, type Env } from './auth.ts'
import { all, dayIn, id, one, run, todayOf, user, type UserRow } from './db.ts'
import { ringFor, todaysMeet } from './meets.ts'

const DAY = 86400000, MINUTE = 60000
const MAX = { friends: 100, feed: 30, mine: 400 }
/** How a workout is kept: people as ids, so a new name shows everywhere and a deleted account leaves nothing behind. */
type Kept = { title: string; note?: string; mins: number; lifts: Workout['lifts']; likes: string[]; comments: { by: string; text: string }[]; with: string[] }
type Row = { id: string; user: string; day: string; at: number; json: string; shared: number }

/** Friendships are kept as two rows, one each way, so `WHERE a = me` finds everyone. */
export const friendIds = (uid: string) => all<{ b: string }>('SELECT b FROM friends WHERE a = ?', uid).map(x => x.b)
export const areFriends = (a: string, b: string) => !!one('SELECT 1 FROM friends WHERE a = ? AND b = ?', a, b)
export const befriend = (a: string, b: string) => { run('INSERT OR IGNORE INTO friends VALUES (?,?),(?,?)', a, b, b, a) }
export const settingsOf = (u: UserRow): Settings => ({ ...SETTINGS, ...(u.settings ? JSON.parse(u.settings) : {}) })
const lookOf = (u: { look: string | null }): Look | null => u.look ? JSON.parse(u.look) : null

/** Everyone you're friends with and when they trained, from what they shared. Days are counted where you live. */
export function friendsOf(me: UserRow, now = Date.now()): (Friend & { nudged: boolean })[] {
  const today = dayIn(me.tz, now), monday = mondayOf(today), from = new Date(Date.parse(monday) - DAY).toISOString().slice(0, 10)
  const people = all<{ id: string; name: string; look: string | null; last: number | null }>('SELECT u.id, u.name, u.look, (SELECT MAX(at) FROM workouts WHERE user = u.id AND shared = 1) last FROM friends f JOIN users u ON u.id = f.b WHERE f.a = ? ORDER BY u.name COLLATE NOCASE', me.id)
  const lately = all<{ user: string; at: number }>('SELECT w.user, w.at FROM friends f JOIN workouts w ON w.user = f.b AND w.day >= ? WHERE f.a = ? AND w.shared = 1', from, me.id)
  const told = new Set(all<{ target: string; at: number }>('SELECT target, at FROM nudges WHERE sender = ? AND at > ?', me.id, now - 2 * DAY).filter(n => dayIn(me.tz, n.at) === today).map(n => n.target))
  return people.map(p => {
    const lastDay = p.last === null ? null : dayIn(me.tz, p.last)
    const week = [...new Set(lately.filter(w => w.user === p.id).map(w => dayIn(me.tz, w.at)).filter(d => d >= monday && d <= today).map(d => (Date.parse(d) - Date.parse(monday)) / DAY))].sort()
    return { id: p.id, name: p.name, look: lookOf(p), week, trainedToday: lastDay === today, lastDay, nudged: told.has(p.id) }
  })
}
const mondayOf = (day: string) => new Date(Date.parse(day) - (new Date(day).getUTCDay() + 6) % 7 * DAY).toISOString().slice(0, 10)
/** Turns kept rows into what the app shows, looking every name up once. */
function open(rows: Row[]): Workout[] {
  const kept = rows.map(r => JSON.parse(r.json) as Kept), ids = [...new Set(rows.flatMap((r, i) => [r.user, ...kept[i].likes, ...kept[i].with, ...kept[i].comments.map(c => c.by)]))]
  const names = new Map(ids.length ? all<{ id: string; name: string }>('SELECT id, name FROM users WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids)).map(u => [u.id, u.name]) : [])
  return rows.map((r, i) => { const k = kept[i]; return {
    id: r.id, user: r.user, who: names.get(r.user) ?? '', day: r.day, at: r.at, title: k.title, note: k.note, mins: k.mins, lifts: k.lifts, shared: !!r.shared,
    likes: k.likes.filter(x => names.has(x)), comments: k.comments.flatMap(c => names.has(c.by) ? [{ who: names.get(c.by)!, text: c.text }] : []), with: k.with.flatMap(x => names.get(x) ?? []),
  } })
}

export function stateFor(me: UserRow, now = Date.now()): State {
  const day = dayIn(me.tz, now), from = dayIn(me.tz, now - 60 * DAY), minute = (t: number) => Math.floor(t / MINUTE) * MINUTE
  return {
    me: { id: me.id, username: me.username, name: me.name, profile: me.profile ? JSON.parse(me.profile) as Profile : null, look: lookOf(me), settings: settingsOf(me) },
    day, now: minute(now), today: todayOf(me, now), friends: friendsOf(me, now), // times are rounded so an unchanged state has the same ETag and costs one small 304
    feed: open(all<Row>('SELECT * FROM workouts WHERE shared = 1 AND day >= ? AND user IN (SELECT ? UNION SELECT b FROM friends WHERE a = ?) ORDER BY at DESC LIMIT ?', from, me.id, me.id, MAX.feed)),
    mine: open(all<Row>('SELECT * FROM workouts WHERE user = ? ORDER BY day DESC, at DESC LIMIT ?', me.id, MAX.mine)),
    nudges: nudgesFor(me, now), meet: todaysMeet(me.id, day), ring: ringFor(me.id), voice: !!process.env.SARVAM_API_KEY,
    devices: all<{ id: string; label: string; seen: number }>("SELECT id, label, seen FROM sessions WHERE user = ? AND kind = 'device' ORDER BY created", me.id).map(d => ({ ...d, seen: minute(d.seen) })),
  }
}
/** Today's nudges you haven't dismissed, newest first, from people who are still your friends. None once you said not today. */
export const nudgesFor = (me: UserRow, now = Date.now()): Nudge[] => todayOf(me, now).said === 'out' ? [] :
  all<Nudge>('SELECT n.id, u.name "from", n.sender fromId, n.text, n.at FROM nudges n JOIN friends f ON f.a = n.target AND f.b = n.sender JOIN users u ON u.id = n.sender WHERE n.target = ? AND n.seen = 0 AND n.at > ? ORDER BY n.at DESC', me.id, now - 2 * DAY)
    .filter(n => dayIn(me.tz, n.at) === dayIn(me.tz, now))

type Body = Record<string, unknown>
const body = async (c: Context): Promise<Body> => { const b = await c.req.json().catch(() => null); return b && typeof b === 'object' && !Array.isArray(b) ? b as Body : {} }
const text = (v: unknown) => typeof v === 'string' ? v.trim() : ''
const pid = (c: Context) => c.req.param('id') ?? ''
const gone = (c: Context) => c.json({ error: "That isn't here anymore." }, 404)

export const social = new Hono<Env>()
social.get('/state', signedIn, etag(), c => {
  const me = c.get('user'), tz = zone(c.req.header('x-tz')); if (tz && tz !== me.tz) { run('UPDATE users SET tz = ? WHERE id = ?', tz, me.id); me.tz = tz } // days follow the person when they travel
  c.header('Cache-Control', 'private, no-cache'); return c.json(stateFor(me))
})

/** A link lasts 14 days. Asking again within a week gives the same one, so a link you just sent has at least a week left. */
const invite = (code: string) => { const u = one<{ user: string }>('SELECT user FROM invites WHERE code = ? AND created > ?', code, Date.now() - 14 * DAY); return u && user(u.user) }
social.post('/invites', signedIn, c => {
  const me = c.get('user').id, now = Date.now(), was = one<{ code: string }>('SELECT code FROM invites WHERE user = ? AND created > ?', me, now - 7 * DAY)
  if (was) return c.json({ code: was.code })
  run('DELETE FROM invites WHERE created < ?', now - 14 * DAY)
  const code = id(9); run('INSERT INTO invites VALUES (?,?,?)', code, me, now); return c.json({ code })
})
const stale = (c: Context) => c.json({ error: "This link doesn't work anymore. Ask your friend for a new one." }, 404)
social.get('/invites/:code', c => { const u = invite(c.req.param('code')); return u ? c.json({ name: u.name }) : stale(c) }) // open, so a new person sees who asked them before signing up
social.post('/friends', signedIn, async c => {
  const me = c.get('user').id, u = invite(text((await body(c)).code))
  if (!u) return stale(c)
  if (u.id === me) return c.json({ error: 'This is your own link. Send it to a friend.' }, 400)
  if (!areFriends(me, u.id) && [me, u.id].some(x => friendIds(x).length >= MAX.friends)) return c.json({ error: `You can have up to ${MAX.friends} friends.` }, 400)
  befriend(me, u.id); return c.json({ ok: true })
})
social.delete('/friends/:id', signedIn, c => {
  const me = c.get('user').id, f = pid(c)
  if (!run('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', me, f, f, me).changes) return gone(c)
  run('DELETE FROM invites WHERE user = ?', me); return c.json({ ok: true }) // or they could come back with an old link
})
