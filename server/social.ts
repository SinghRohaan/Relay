// State, friends, workouts, nudges. Routes are mounted under /api by app.ts.
import { Hono, type Context } from 'hono'
import { etag } from 'hono/etag'
import type { Friend, Look, Nudge, Profile, Settings, State, Workout } from '../shared/api.ts'
import { SETTINGS } from '../shared/api.ts'
import { signedIn, zone, type Env } from './auth.ts'
import { all, atomic, dayIn, id, one, run, todayOf, user, type UserRow } from './db.ts'
import { ringFor, todaysMeet } from './meets.ts'

const DAY = 86400000, MINUTE = 60000
const MAX = { friends: 100, feed: 30, mine: 400, lifts: 30, sets: 20, comments: 200 }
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
    demo: me.username.startsWith('demo:'), tz: me.username.startsWith('demo:') && me.tz.startsWith('Etc/GMT') ? me.tz : null,
    devices: all<{ id: string; label: string; seen: number }>("SELECT id, label, seen FROM sessions WHERE user = ? AND kind = 'device' ORDER BY created", me.id).map(d => ({ ...d, seen: minute(d.seen) })),
  }
}
/** Today's nudges you haven't dismissed, newest first, from people who are still your friends. None once you said not today. */
export const nudgesFor = (me: UserRow, now = Date.now()): Nudge[] => todayOf(me, now).said === 'out' ? [] :
  all<Nudge>('SELECT n.id, u.name "from", n.sender fromId, n.text, n.at FROM nudges n JOIN friends f ON f.a = n.target AND f.b = n.sender JOIN users u ON u.id = n.sender WHERE n.target = ? AND n.seen = 0 AND n.at > ? ORDER BY n.at DESC', me.id, now - 2 * DAY)
    .filter(n => dayIn(me.tz, n.at) === dayIn(me.tz, now))

/** Once per sender, friend and day. Having trained is news, so it still goes out after a question, and replaces it. */
function nudge(from: UserRow, to: string, kind: 'asking' | 'trained', text: string) { atomic(() => {
  const now = Date.now(), sent = all<{ id: string; at: number; kind: string }>('SELECT id, at, kind FROM nudges WHERE sender = ? AND target = ? AND at > ?', from.id, to, now - 2 * DAY).filter(n => dayIn(from.tz, n.at) === dayIn(from.tz, now))
  if (sent.some(n => n.kind === 'trained' || n.kind === kind)) return
  for (const n of sent) run('UPDATE nudges SET seen = 1 WHERE id = ?', n.id)
  run('INSERT INTO nudges VALUES (?,?,?,?,?,?,?)', id(), from.id, to, text, now, 0, kind)
}) }

/** The same news for every friend who wasn't there, by the rules of `nudge`. It doesn't show for someone who already trained without sharing. Done in a handful of queries however many friends there are. */
function tell(from: UserRow, there: string[], text: string, now: number) {
  const people = all<{ id: string; tz: string }>('SELECT u.id, u.tz FROM friends f JOIN users u ON u.id = f.b WHERE f.a = ?', from.id).filter(p => !there.includes(p.id))
  const sent = all<{ id: string; target: string; at: number; kind: string }>('SELECT id, target, at, kind FROM nudges WHERE sender = ? AND at > ?', from.id, now - 2 * DAY).filter(n => dayIn(from.tz, n.at) === dayIn(from.tz, now))
  const done = new Set(all<{ user: string; day: string }>('SELECT DISTINCT w.user, w.day FROM friends f JOIN workouts w ON w.user = f.b AND w.day >= ? WHERE f.a = ?', dayIn('Etc/GMT', now - 2 * DAY), from.id).map(w => w.user + w.day))
  const told = new Set(sent.filter(n => n.kind === 'trained').map(n => n.target)), news = people.filter(p => !told.has(p.id)); if (!news.length) return
  const to = new Set(news.map(p => p.id)), asked = sent.filter(n => to.has(n.target)).map(n => n.id)
  if (asked.length) run('UPDATE nudges SET seen = 1 WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(asked))
  run("INSERT INTO nudges SELECT json_extract(value, '$.id'), ?, json_extract(value, '$.to'), ?, ?, json_extract(value, '$.quiet'), 'trained' FROM json_each(?)", from.id, text, now, JSON.stringify(news.map(p => ({ id: id(), to: p.id, quiet: done.has(p.id + dayIn(p.tz, now)) ? 1 : 0 }))))
}

type Body = Record<string, unknown>
const body = async (c: Context): Promise<Body> => { const b = await c.req.json().catch(() => null); return b && typeof b === 'object' && !Array.isArray(b) ? b as Body : {} }
const text = (v: unknown) => typeof v === 'string' ? v.trim() : ''
/** Checks a finished workout. Returns a sentence when something is wrong with it. */
function read(b: Body, me: UserRow): string | Omit<Kept, 'likes' | 'comments'> {
  const title = text(b.title) || 'Workout', note = text(b.note), mins = b.mins
  if (title.length > 80) return 'Keep the title under 80 characters.'
  if (note.length > 500) return 'Keep the note under 500 characters.'
  if (typeof mins !== 'number' || !Number.isInteger(mins) || mins < 1 || mins > 600) return 'Enter how long it took, from 1 to 600 minutes.'
  if (!Array.isArray(b.lifts) || !b.lifts.length) return 'Log at least one set first.'
  if (b.lifts.length > MAX.lifts) return `That is more than ${MAX.lifts} exercises.`
  const lifts: Workout['lifts'] = []
  for (const l of b.lifts as Body[]) {
    const name = text(l?.name), sets = l?.sets
    if (!name || name.length > 60) return 'Every exercise needs a name of up to 60 characters.'
    if (!Array.isArray(sets) || !sets.length || sets.length > MAX.sets) return `Log 1 to ${MAX.sets} sets for ${name}.`
    if (!sets.every((s: Body) => typeof s?.kg === 'number' && s.kg >= 0 && s.kg <= 1000 && typeof s.reps === 'number' && Number.isInteger(s.reps) && s.reps >= 1 && s.reps <= 1000)) return `Check the weight and reps for ${name}.`
    lifts.push({ name, sets: sets.map((s: { kg: number; reps: number }) => ({ kg: Math.round(s.kg * 100) / 100, reps: s.reps })) })
  }
  const mates = new Set(friendIds(me.id))
  return { title, note: note || undefined, mins, lifts, with: Array.isArray(b.with) ? [...new Set(b.with as string[])].filter(x => mates.has(x)) : [] }
}
/** A workout you may see: your own, or one a friend shared. */
const visible = (wid: string, me: string) => { const w = one<Row>('SELECT * FROM workouts WHERE id = ?', wid); return w && (w.user === me || (w.shared && areFriends(me, w.user))) ? w : undefined }
const keep = (w: Row, k: Kept) => run('UPDATE workouts SET json = ? WHERE id = ?', JSON.stringify(k), w.id)
const pid = (c: Context) => c.req.param('id') ?? ''
const gone = (c: Context) => c.json({ error: "That isn't here anymore." }, 404)

export const social = new Hono<Env>()
social.get('/state', signedIn, etag(), c => {
  const me = c.get('user'), tz = zone(c.req.header('x-tz')); if (tz && tz !== me.tz && !me.username.startsWith('demo:')) { run('UPDATE users SET tz = ? WHERE id = ?', tz, me.id); me.tz = tz } // days follow the person when they travel
  c.header('Cache-Control', 'private, no-cache'); return c.json(stateFor(me))
})

/** The page picks the id, so sending the same workout again (double tap, lost connection) updates it instead of adding another. */
social.post('/workouts', signedIn, async c => {
  const b = await body(c), me = c.get('user'), k = read(b, me), now = Date.now()
  if (typeof k === 'string') return c.json({ error: k }, 400)
  if (typeof b.shared !== 'boolean') return c.json({ error: 'Choose whether to share it.' }, 400)
  if (b.id !== undefined && !/^[\w-]{16,40}$/.test(String(b.id))) return c.json({ error: 'That workout id is not valid.' }, 400)
  const wid = b.id === undefined ? id() : String(b.id), shared = b.shared
  return atomic(() => {
  const was = one<Row>('SELECT * FROM workouts WHERE id = ?', wid)
  if (was && was.user !== me.id) return c.json({ error: 'That workout id is taken.' }, 409)
  const at = was?.at ?? (typeof b.at === 'number' && b.at <= now && b.at > now - 7 * DAY ? Math.floor(b.at) : now), day = was?.day ?? dayIn(me.tz, at) // `at` is when it was finished, for one sent late
  const old = was && JSON.parse(was.json) as Kept, json = JSON.stringify({ ...k, likes: old?.likes ?? [], comments: old?.comments ?? [] } satisfies Kept)
  if (was) run('UPDATE workouts SET json = ?, shared = ? WHERE id = ?', json, +shared, wid)
  else run('INSERT INTO workouts VALUES (?,?,?,?,?,?)', wid, me.id, day, at, json, +shared)
  if (shared && settingsOf(me).tellFriends && day === dayIn(me.tz, now)) tell(me, k.with, `${me.name} just trained. It's your turn.`, now)
  return c.json({ ok: true, id: wid })
  })
})
social.delete('/workouts/:id', signedIn, c => run('DELETE FROM workouts WHERE id = ? AND user = ?', pid(c), c.get('user').id).changes ? c.json({ ok: true }) : gone(c))
social.post('/workouts/:id/like', signedIn, async c => {
  const me = c.get('user').id, { on } = await body(c)
  return atomic(() => {
    const w = visible(pid(c), me); if (!w) return gone(c)
    const k = JSON.parse(w.json) as Kept, rest = k.likes.filter(x => x !== me)
    keep(w, { ...k, likes: (typeof on === 'boolean' ? on : rest.length === k.likes.length) ? [...rest, me] : rest }); return c.json({ ok: true })
  })
})
social.post('/workouts/:id/comments', signedIn, async c => {
  const me = c.get('user').id, t = text((await body(c)).text)
  return atomic(() => {
  const w = visible(pid(c), me); if (!w) return gone(c)
  if (!t || t.length > 300) return c.json({ error: t ? 'Keep comments under 300 characters.' : 'Write something first.' }, 400)
  const k = JSON.parse(w.json) as Kept, last = k.comments.at(-1)
  if (last?.by === me && last.text === t) return c.json({ ok: true }) // the same comment sent twice
  if (k.comments.length >= MAX.comments) return c.json({ error: 'This post has too many comments.' }, 400)
  keep(w, { ...k, comments: [...k.comments, { by: me, text: t }] }); return c.json({ ok: true })
  })
})

/** A link lasts 14 days. Asking again within a week gives the same one, so a link you just sent has at least a week left. */
const invite = (code: string) => { const u = one<{ user: string }>('SELECT user FROM invites WHERE code = ? AND created > ?', code, Date.now() - 14 * DAY); return u && user(u.user) }
/** A demo guest is gone in a day, so nobody real should count on one. */
const guest = (c: Context<Env>) => c.get('user').username.startsWith('demo:') ? c.json({ error: 'Leave the demo and make an account to add real friends.' }, 403) : null
social.post('/invites', signedIn, c => guest(c) ?? atomic(() => {
  const me = c.get('user').id, now = Date.now(), was = one<{ code: string }>('SELECT code FROM invites WHERE user = ? AND created > ?', me, now - 7 * DAY)
  if (was) return c.json({ code: was.code })
  run('DELETE FROM invites WHERE created < ?', now - 14 * DAY)
  const code = id(9); run('INSERT INTO invites VALUES (?,?,?)', code, me, now); return c.json({ code })
}))
const stale = (c: Context) => c.json({ error: "This link doesn't work anymore. Ask your friend for a new one." }, 404)
social.get('/invites/:code', c => { const u = invite(c.req.param('code')); return u ? c.json({ name: u.name }) : stale(c) }) // open, so a new person sees who asked them before signing up
social.post('/friends', signedIn, async c => {
  const no = guest(c); if (no) return no
  const me = c.get('user').id, code = text((await body(c)).code)
  return atomic(() => {
  const u = invite(code)
  if (!u) return stale(c)
  if (u.id === me) return c.json({ error: 'This is your own link. Send it to a friend.' }, 400)
  if (!areFriends(me, u.id) && [me, u.id].some(x => friendIds(x).length >= MAX.friends)) return c.json({ error: `You can have up to ${MAX.friends} friends.` }, 400)
  befriend(me, u.id); return c.json({ ok: true })
  })
})
social.delete('/friends/:id', signedIn, c => atomic(() => {
  const me = c.get('user').id, f = pid(c)
  if (!run('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', me, f, f, me).changes) return gone(c)
  run('DELETE FROM invites WHERE user = ?', me); return c.json({ ok: true }) // or they could come back with an old link
}))

social.post('/nudges', signedIn, async c => {
  const me = c.get('user'), to = text((await body(c)).to)
  if (!areFriends(me.id, to)) return c.json({ error: "You aren't friends with them." }, 404)
  const f = friendsOf(me).find(x => x.id === to)!
  if (f.trainedToday) return c.json({ error: `${f.name} already trained today.` }, 409)
  const done = one('SELECT 1 FROM workouts WHERE user = ? AND day = ? AND shared = 1', me.id, dayIn(me.tz))
  nudge(me, to, done ? 'trained' : 'asking', done ? `${me.name} already trained today. It's your turn.` : `${me.name} is asking if you're training today.`); return c.json({ ok: true })
})
social.post('/nudges/:id/seen', signedIn, c => run('UPDATE nudges SET seen = 1 WHERE id = ? AND target = ?', pid(c), c.get('user').id).changes ? c.json({ ok: true }) : gone(c))
