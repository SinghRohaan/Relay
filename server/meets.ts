// Training together: who is asked, what they answered and which time wins. Plain rules, no model. Routes are mounted under /api by app.ts.
//
// POST /meets/:id/answer  { answer: 'yes' | 'counter' | 'out', time?: 'HH:MM' }                for someone who was invited
// POST /meets/:id/decide  { choice: 'accept' | 'keep' | 'alone' | 'cancel' | 'time', time? }   for the host. 'time' offers another one
// PUT  /today  { said: 'in' | 'no' | 'out' | null, short }   today's answer. 'out' also tells the people you had a plan with
// The first two answer with the Meet. `ask` on it is the time waiting for the host's okay.
import { Hono, type Context } from 'hono'
import type { Answer, Dodge, Meet, Ring, Today } from '../shared/api.ts'
import { signedIn, type Env } from './auth.ts'
import { mountCalls } from './calls.ts'
import { all, atomic, dayIn, id, one, rewrite, run, setToday, todayOf, user, type UserRow } from './db.ts'
import { line } from './lines.ts'
import { areFriends, friendIds, settingsOf } from './social.ts'
import { clock, hhmm, isTime, mins, nowIn } from './times.ts'

export const RING = 90_000 // how long a ring lasts
const REACH = 2 * 60_000 // how long someone whose app is closed can hold up everyone else
const GIVE_UP = 15 * 60_000 // after this, someone who was never reached counts as no answer
const HANG = 3 * 60_000 // a call that went quiet
const LATE = 60 // how many minutes after the others someone may still join

/** `ok` is every time they agreed to, `asked` every time put to them, `since` when they were last asked and `rung` when their app started ringing. */
export type Seat = { id: string; answer: Answer; time: string | null; ok: string[]; asked: string[]; counters: number; since: number; rung: number | null; note?: { text: string; said: string | null } /** Left on the call, for the host only. */; dodge?: Dodge /** Only ever set for the demo's made-up friend. */ }
type Bell = { rung: number | null; done: boolean }
export type Plan = {
  id: string; host: string; day: string; at: number; title: string; from: string; to: string; time: string; status: Meet['status']; short?: boolean; people: Seat[]
  yes: string[] /** Times outside the window the host accepted. */; no: string[] /** Times the host turned down. */
  ask: Bell & { time: string; who: string } | null /** Waiting for the host. */; tell: Bell | null /** Nobody can come and the host should hear it. */; closed: boolean /** The host chose to go alone, or the time has come. */
}
/** This moment, and the minute of the day where the host lives. */
export type Now = { at: number; min: number }

// ---- the rules ----
export function plan(x: { id: string; host: string; day: string; title: string; from: string; to: string; friends: string[]; short?: boolean }, now: Now): Plan {
  const seat = (f: string): Seat => ({ id: f, answer: 'asking', time: null, ok: [], asked: [x.from], counters: 0, since: now.at, rung: null })
  return { id: x.id, host: x.host, day: x.day, at: now.at, title: x.title, from: x.from, to: x.to, time: x.from, status: x.friends.length ? 'open' : 'alone', short: x.short || undefined, people: x.friends.map(seat), yes: [], no: [], ask: null, tell: null, closed: !x.friends.length }
}
const coming = (m: Plan) => m.people.filter(p => p.answer === 'yes' || p.answer === 'counter')
const waiting = (p: Seat) => p.answer === 'asking' || p.answer === 'ringing' || p.answer === 'talking'
const fits = (m: Plan, t: string) => !m.no.includes(t) && ((t >= m.from && t <= m.to) || m.yes.includes(t))
const askAgain = (p: Seat, t: string, now: Now) => { p.answer = 'asking'; p.since = now.at; p.rung = null; if (!p.asked.includes(t)) p.asked.push(t) }
function deal(m: Plan, t: string) { m.status = 'deal'; m.time = t; m.ask = m.tell = null; for (const p of coming(m)) if (p.ok.includes(t)) { p.answer = 'yes'; p.time = t } else { p.answer = 'out'; p.time = null } }
function alone(m: Plan) { m.status = 'alone'; m.ask = null; m.tell ??= { rung: null, done: false } }

/** Works out where things stand after any change. Ends with a deal, with going alone, or with exactly one next question. */
export function settle(m: Plan, now: Now): Plan {
  if (m.status !== 'open') return m
  if (m.people.some(p => waiting(p) && (p.answer !== 'asking' || now.at - p.since < REACH))) return m
  const was = m.ask, ins = coming(m); m.ask = null
  if (!ins.length) { if (!m.people.some(waiting)) alone(m); return m }
  const fans = (t: string) => ins.filter(p => p.ok.includes(t)).length
  const times = [...new Set([m.time, ...ins.flatMap(p => p.ok).sort((a, b) => fans(b) - fans(a) || a.localeCompare(b))])].filter(t => !m.no.includes(t))
  const put = (t: string) => { m.ask = was?.time === t ? was : { time: t, who: ins.find(p => p.ok.includes(t))!.id, rung: null, done: false }; return m }
  const all = times.filter(t => fans(t) === ins.length), best = all.find(t => fits(m, t))
  if (best) { deal(m, best); return m }
  if (all.length) return put(all[0])
  for (const t of times) if (fits(m, t)) { // the host is fine with this one, so ask the friends who haven't heard it yet
    const rest = ins.filter(p => !p.ok.includes(t))
    if (rest.every(p => !p.asked.includes(t))) { m.time = t; for (const p of rest) askAgain(p, t, now); return m }
  }
  const more = times.find(t => !fits(m, t)); if (more) return put(more)
  const most = times.filter(t => fits(m, t) && fans(t)).sort((a, b) => fans(b) - fans(a))[0]
  if (most) deal(m, most); else { for (const p of ins) { p.answer = 'out'; p.time = null } if (!m.people.some(waiting)) alone(m) }
  return m
}

/** What time alone changes: rings that stop, calls that went quiet, a plan whose hour has come. */
export function tick(m: Plan, now: Now, today = m.day): Plan {
  if (m.status === 'off') return m
  for (const p of m.people) {
    if ((p.answer === 'ringing' && now.at - p.rung! >= RING) || (p.answer === 'talking' && now.at - p.rung! >= HANG)) p.answer = 'noanswer'
    if (p.answer === 'asking' && now.at - p.since >= GIVE_UP) p.answer = 'noanswer'
  }
  for (const b of [m.ask, m.tell]) if (b?.rung && !b.done && now.at - b.rung >= RING) b.done = true
  if (!m.closed && (today > m.day || now.min >= mins(m.time))) {
    m.closed = true; for (const p of m.people) if (waiting(p)) p.answer = 'noanswer'
    if (m.status === 'open') { if (coming(m).some(p => p.ok.includes(m.time))) deal(m, m.time); else m.status = 'alone' }
    m.ask = m.tell = null
  }
  return settle(m, now)
}

/** Someone's answer. Returns a sentence when it can't be taken. */
export function reply(m: Plan, uid: string, a: 'yes' | 'counter' | 'out', time: string | null, now: Now): string | null {
  const p = m.people.find(x => x.id === uid)
  if (!p) return "That plan isn't here anymore."
  if (m.status === 'off') return 'This plan was called off.'
  if (m.closed) return m.status === 'deal' ? 'They have already started.' : "They're going alone today."
  if (a === 'counter' && time === m.time) a = 'yes'
  if (a === 'yes' && time && time !== m.time) return `It's ${clock(m.time)} now. Have another look.`
  if (a === 'counter' && (!isTime(time) || mins(time) <= now.min)) return 'Pick a time later today.'
  delete p.note // it went with the old answer
  if (a === 'out') { p.answer = 'out'; p.time = null; p.ok = [] } else if (m.status === 'deal') { // the time is set, so late answers join it
    const t = a === 'yes' ? m.time : time!
    if (t < m.time || mins(t) - mins(m.time) > LATE) return `They settled on ${clock(m.time)}. You can join up to an hour after that.`
    p.answer = 'yes'; p.time = t; p.ok = [t]
  } else {
    const t = a === 'yes' ? m.time : time!, asked = waiting(p)
    if (m.status === 'alone') { m.status = 'open'; m.tell = null }
    if (a === 'counter' && ++p.counters > 2) { p.answer = 'out'; p.time = null; p.ok = [] } // three tries is enough
    else { p.answer = a; p.time = t; p.ok = asked ? [...new Set([...p.ok, t])] : [t] }
  }
  if (m.status === 'deal' && !m.people.some(x => x.answer === 'yes')) alone(m)
  settle(m, now); return null
}

/** The host's decision. Returns a sentence when it can't be taken. */
export function decide(m: Plan, choice: string, time: string | null, now: Now): string | null {
  if (m.status === 'off') return 'This plan was called off.'
  if (choice === 'cancel') { m.status = 'off'; m.ask = m.tell = null; return null }
  if (choice === 'alone') { m.status = 'alone'; m.closed = true; m.ask = m.tell = null; return null }
  if (m.closed || m.status !== 'open') return m.status === 'deal' ? 'The time is already settled.' : 'There is nothing to decide right now.'
  if (choice === 'time') {
    if (!isTime(time) || mins(time) <= now.min) return 'Pick a time later today.'
    if (m.ask && m.ask.time !== time) m.no.push(m.ask.time)
    m.no = m.no.filter(t => t !== time); m.yes.push(time); m.time = time; m.ask = null
    for (const p of coming(m)) if (!p.ok.includes(time)) askAgain(p, time, now)
    settle(m, now); return null
  }
  if (!m.ask) return 'There is nothing to decide right now.'
  const t = m.ask.time
  if (choice === 'accept' && time && time !== t) return `It's ${clock(t)} now. Have another look.`
  if (choice === 'accept') { m.yes.push(t); m.ask = null; settle(m, now); return null }
  if (choice !== 'keep') return 'Choose one of the answers.'
  m.no.push(t); m.ask = null
  for (const p of coming(m)) if (!p.ok.includes(m.time)) askAgain(p, m.time, now)
  settle(m, now); return null
}

// ---- keeping them ----
type Row = { id: string; host: string; day: string; at: number; json: string }
const nowFor = (u: UserRow, at = Date.now()): Now => ({ at, min: nowIn(u.tz, at) })
const stored = new WeakMap<Plan, string>()
const save = (m: Plan) => { const json = JSON.stringify(m); run('INSERT INTO meets VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET json = excluded.json', m.id, m.host, m.day, m.at, json); stored.set(m, json) }
/** Saves only if nobody changed the plan since it was read. For small updates made while looking, outside `atomic`. */
const swap = (m: Plan) => { const json = JSON.stringify(m), ok = run('UPDATE meets SET json = ? WHERE id = ? AND json = ?', json, m.id, stored.get(m) ?? '').changes > 0; if (ok) stored.set(m, json); return ok }
/** Reads a plan and brings it up to date. People who left, or aren't friends anymore, are out. */
function open(r: Row, at = Date.now()): Plan | null {
  const host = user(r.host); if (!host) return null
  const m = JSON.parse(r.json) as Plan
  for (const p of m.people) if (p.answer !== 'out' && !areFriends(m.host, p.id)) { p.answer = 'out'; p.time = null; p.ok = [] }
  if (m.status === 'deal' && m.people.every(p => p.answer !== 'yes')) alone(m)
  tick(m, nowFor(host, at), dayIn(host.tz, at)); stored.set(m, r.json); if (JSON.stringify(m) === r.json || swap(m)) return m
  const newer = one<Row>('SELECT * FROM meets WHERE id = ?', r.id); return newer ? open(newer, at) : null // someone answered just now, so look again
}
export const load = (mid: string, at?: number) => { const r = one<Row>('SELECT * FROM meets WHERE id = ?', mid); return r ? open(r, at) : null }
/** Reads, changes and saves in one go, so nothing can slip in between. */
export function change(mid: string, f: (m: Plan, now: Now) => string | null, at = Date.now()): { meet: Plan } | { error: string } { return atomic(() => {
  const m = load(mid, at), host = m && user(m.host); if (!m || !host) return { error: "That plan isn't here anymore." }
  const error = f(m, nowFor(host, at)); if (error) return { error }
  save(m); return { meet: m }
}) }
const mineOn = (uid: string, day: string, at?: number) => all<Row>("SELECT * FROM meets m WHERE day = ? AND (host = ? OR EXISTS (SELECT 1 FROM json_each(m.json, '$.people') p WHERE json_extract(p.value, '$.id') = ?)) ORDER BY at DESC", day, uid, uid)
  .flatMap(r => open(r, at) ?? []).filter(m => m.host === uid || areFriends(m.host, uid))
/** What one person may see of a plan. Messages are for the host, so nobody else gets them. */
export function view(m: Plan, uid?: string): Meet {
  const people = m.people.flatMap(p => { const u = user(p.id); return u ? [{ id: p.id, name: u.name, answer: p.answer, time: p.time, ...(p.note && uid === m.host ? { note: p.note } : {}), ...(p.dodge && uid === m.host ? { dodge: p.dodge } : {}) }] : [] })
  return { id: m.id, host: m.host, hostName: user(m.host)?.name ?? '', title: m.title, day: m.day, time: m.time, status: m.status, people, short: m.short, at: m.at, closed: m.closed, ask: m.ask?.time ?? null }
}
/** Starts a plan for today. Returns a sentence when it can't. */
export function start(host: UserRow, x: { friends: string[]; from: string; to: string; title: string; short?: boolean }, at = Date.now()): Plan | string { return atomic(() => {
  const now = nowFor(host, at), day = dayIn(host.tz, at), had = mineOn(host.id, day, at).filter(m => m.host === host.id && m.status !== 'off')
  if (mins(x.to) <= now.min) return 'That time has already gone today.'
  if (had.some(m => (m.status === 'open' || m.status === 'deal') && !m.closed)) return 'You already have a plan for today. Call it off first.'
  for (const m of had) if (!m.closed || now.min < mins(m.time)) { m.status = 'off'; save(m) }
  const from = mins(x.from) > now.min ? x.from : [hhmm(Math.ceil((now.min + 1) / 5) * 5), x.to].sort()[0]
  const m = plan({ id: id(), host: host.id, day, title: x.title, from, to: x.to, friends: x.friends, short: x.short }, now)
  for (const p of m.people) if (todayOf(user(p.id)!, at).said === 'out') p.answer = 'out' // they already said not today, so nobody asks them again
  settle(m, now); setToday(host, { said: 'in', short: !!x.short }, at); save(m); return m
}) }
/** "Really not today", tapped, typed or said on a call: Relay goes quiet, you leave every plan of today, and your own is called off. Friends see it at once. */
export function notToday(u: UserRow, at = Date.now()) { atomic(() => {
  setToday(u, { said: 'out' }, at)
  for (const m of mineOn(u.id, dayIn(u.tz, at), at)) {
    if (m.status === 'off' || (m.closed && !(m.host === u.id && m.status === 'alone'))) continue // what has started stays as it was
    const now = nowFor(user(m.host)!, at); if (m.host === u.id) decide(m, 'cancel', null, now); else reply(m, u.id, 'out', null, now); save(m)
  }
}) }
/** Before an account goes: friends who had said yes keep the session as a plan of their own. */
export function handOver(u: UserRow, at = Date.now()) {
  for (const m of mineOn(u.id, dayIn(u.tz, at), at)) {
    if (m.host !== u.id || m.status === 'off' || m.closed) continue
    for (const p of coming(m)) { const f = user(p.id)!; if (!mineOn(f.id, m.day, at).some(x => x.host === f.id && x.status !== 'off')) save(plan({ id: id(), host: f.id, day: m.day, title: m.title, from: p.time ?? m.time, to: p.time ?? m.time, friends: [] }, nowFor(f, at))) }
  }
}

/** After an account is gone: takes them, and anything they said, out of their friends' plans and calls. */
export function forget(uid: string) {
  const left: { id: string; json: string }[] = []
  for (const r of all<Row>("SELECT * FROM meets m WHERE EXISTS (SELECT 1 FROM json_each(m.json, '$.people') p WHERE json_extract(p.value, '$.id') = ?)", uid)) {
    const m = JSON.parse(r.json) as Plan; m.people = m.people.filter(p => p.id !== uid); if (m.ask?.who === uid) m.ask = null; left.push({ id: m.id, json: JSON.stringify(m) })
  }
  rewrite('meets', left)
  const calls = all<{ id: string; json: string }>('SELECT id, json FROM calls WHERE meet IN (SELECT value FROM json_each(?)) OR (meet IS NOT NULL AND meet NOT IN (SELECT id FROM meets))', JSON.stringify(left.map(m => m.id)))
  rewrite('calls', calls.flatMap(c => { const x = JSON.parse(c.json); return x.last ? [{ id: c.id, json: JSON.stringify({ ...x, q: '', last: { ...x.last, text: '', en: null, meet: null } }) }] : [] })) // calls about plans that went with the account
}

/** The plan to show someone today, theirs or a friend's. */
export function todaysMeet(uid: string, day: string, at = Date.now()): Meet | null {
  const rank = (m: Plan) => { const out = m.people.find(p => p.id === uid)?.answer === 'out'; return m.status === 'off' ? (m.host === uid || out ? 9 : 3) : out ? 4 : m.status === 'alone' && m.host !== uid ? 2 : 0 }
  const m = mineOn(uid, day, at).filter(x => rank(x) < 9).sort((a, b) => rank(a) - rank(b) || b.at - a.at)[0]
  return m ? view(m, uid) : null
}

type Checkin = { kind: string; day?: string; state: string; seen: number }
const leavingNote = (uid: string, mid: string, at: number) => { const c = one<{ json: string }>("SELECT json FROM calls WHERE user = ? AND meet = ? AND json_extract(json, '$.state') = 'live' AND json_extract(json, '$.stage') = 'note' ORDER BY at DESC LIMIT 1", uid, mid); return !!c && at - (JSON.parse(c.json) as Checkin).seen < 45_000 }
/** What is ringing for someone, if anything. Asking is what starts the ring, because it means their app is open. */
export function ringFor(uid: string, at = Date.now()): Ring | null {
  const me = user(uid); if (!me) return null
  const day = dayIn(me.tz, at), set = settingsOf(me); if (!set.mayCall) return null // "Relay may call me" is off, so nothing rings, check-ins included
  const last = one<{ json: string }>("SELECT json FROM calls WHERE user = ? AND json LIKE '%\"state\":\"live\"%' ORDER BY at DESC LIMIT 1", uid)
  if (last && at - (JSON.parse(last.json) as Checkin).seen < HANG) return null // on a call already
  for (const m of mineOn(uid, day, at)) {
    if (m.status === 'off' || m.closed) continue
    if (m.host === uid) {
      const b = m.ask ?? m.tell; if (!b || b.done) continue
      if (m.ask && !b.rung && leavingNote(m.ask.who, m.id, at)) continue // they are still saying something for you
      if (!b.rung) { b.rung = at; if (!swap(m)) return ringFor(uid, at) }
      const who = m.ask ? user(m.ask.who)?.name ?? '' : ''
      return { kind: 'counter', meet: m.id, from: who || 'Relay', line: m.ask ? line('counter', 'en-IN', { who, t: m.ask.time }) : 'Nobody can make it today.', at: b.rung }
    }
    const p = m.people.find(x => x.id === uid)!, host = user(m.host)!.name
    if ((p.answer === 'asking' || p.answer === 'noanswer') && !p.rung) { p.answer = 'ringing'; p.rung = at; if (!swap(m)) return ringFor(uid, at) }
    if (p.answer === 'ringing') return { kind: 'invite', meet: m.id, from: host, line: `${host} is training at ${clock(m.time)}. Are you coming?`, at: p.rung! }
  }
  return set.push === 'call' ? checkin(me, day, at) : null
}
/** Relay's own call: once a day, in waking hours (a demo rings at any hour, because someone just asked for it), when a friend trained and you haven't trained, answered or planned anything. */
function checkin(me: UserRow, day: string, at: number): Ring | null {
  const now = nowIn(me.tz, at), ring = (who: string, t: number): Ring => ({ kind: 'checkin', meet: null, from: 'Relay', line: `${who} already trained today. Are you going?`, at: t })
  const rung = () => all<{ id: string; at: number; json: string }>("SELECT id, at, json FROM calls WHERE user = ? AND at > ? AND json LIKE '%\"kind\":\"checkin\"%' ORDER BY at DESC", me.id, at - 2 * 86400000).filter(c => dayIn(me.tz, c.at) === day)
  const same = (had: ReturnType<typeof rung>) => { const c = JSON.parse(had[0].json) as Checkin & { who?: string }; return c.state === 'ringing' && at - had[0].at < RING ? ring(user(c.who ?? '')?.name ?? 'A friend', had[0].at) : null }
  const had = rung(); if (had.length) return same(had)
  if (((now < 7 * 60 || now > 21 * 60 + 30) && !me.username.startsWith('demo:')) || todayOf(me, at).said || one('SELECT 1 FROM workouts WHERE user = ? AND day = ?', me.id, day)) return null
  const done = all<{ user: string; at: number }>('SELECT user, MAX(at) at FROM workouts WHERE shared = 1 AND at > ? AND at <= ? AND user IN (SELECT value FROM json_each(?)) GROUP BY user ORDER BY at DESC', at - 86400000, at - REACH, JSON.stringify(friendIds(me.id)))
    .find(w => { const u = user(w.user); return u && dayIn(me.tz, w.at) === day && settingsOf(u).tellFriends })
  if (!done) return null
  if (one('SELECT 1 FROM nudges WHERE target = ? AND sender = ? AND seen = 1 AND at >= ?', me.id, done.user, done.at) || mineOn(me.id, day, at).some(m => m.status !== 'off' && (m.host === me.id || m.people.some(p => p.id === me.id && (p.answer === 'yes' || p.answer === 'counter'))))) return null
  return atomic(() => {
    const now = rung(); if (now.length) return same(now) // another tab or device got here first
    run('INSERT INTO calls VALUES (?,?,?,?,?)', id(), me.id, null, at, JSON.stringify({ kind: 'checkin', day, state: 'ringing', seen: at, who: done.user }))
    return ring(user(done.user)!.name, at)
  })
}
/** Declining stops the ring and nothing else. An invitation can still be answered from the plan. */
export function declineRing(uid: string, at = Date.now()) { atomic(() => {
  const me = user(uid); if (!me) return
  for (const m of mineOn(uid, dayIn(me.tz, at), at)) {
    const p = m.people.find(x => x.id === uid), b = m.ask ?? m.tell
    if (p?.answer === 'ringing') { p.answer = 'noanswer'; settle(m, nowFor(user(m.host)!, at)); save(m) } else if (m.host === uid && b?.rung && !b.done) { b.done = true; save(m) }
  }
  for (const c of all<{ id: string; json: string }>("SELECT id, json FROM calls WHERE user = ? AND json LIKE '%\"state\":\"ringing\"%'", uid)) run('UPDATE calls SET json = ? WHERE id = ?', JSON.stringify({ ...JSON.parse(c.json), state: 'over' }), c.id)
}) }

// ---- routes ----
export const meets = new Hono<Env>()
const body = async (c: Context) => { const b = await c.req.json().catch(() => null); return (b && typeof b === 'object' ? b : {}) as Record<string, unknown> }
const answer = (c: Context<Env>, r: { meet: Plan } | { error: string }) => 'error' in r ? c.json({ error: r.error }, r.error.startsWith("That plan isn't") ? 404 : 409) : c.json(view(r.meet, c.get('user').id))
const mine = (m: Plan | null, uid: string) => m?.host === uid
const invited = (m: Plan | null, uid: string) => !!m && m.people.some(p => p.id === uid) && areFriends(m.host, uid)

meets.post('/meets', signedIn, async c => {
  const b = await body(c), me = c.get('user'), title = typeof b.title === 'string' ? b.title.replace(/\s+/g, ' ').trim() : '', friends = Array.isArray(b.friends) ? [...new Set(b.friends)] : []
  if (!isTime(b.from) || !isTime(b.to)) return c.json({ error: 'Pick a time.', field: 'from' }, 400)
  if (b.to < b.from) return c.json({ error: 'The latest time must come after the earliest.', field: 'to' }, 400)
  if (!title || title.length > 60) return c.json({ error: 'Give it a short name, up to 60 characters.', field: 'title' }, 400)
  if (!friends.length || friends.length > 5) return c.json({ error: 'Pick one to five friends.', field: 'friends' }, 400)
  if (!friends.every((f): f is string => typeof f === 'string' && areFriends(me.id, f))) return c.json({ error: 'You can only ask your friends.', field: 'friends' }, 403)
  const m = start(me, { friends, from: b.from, to: b.to, title }); return typeof m === 'string' ? c.json({ error: m }, 409) : c.json(view(m, me.id))
})
meets.post('/meets/:id/answer', signedIn, async c => {
  const b = await body(c), uid = c.get('user').id, mid = c.req.param('id') ?? ''
  if (b.answer !== 'yes' && b.answer !== 'counter' && b.answer !== 'out') return c.json({ error: 'Choose one of the answers.' }, 400)
  if (!invited(load(mid), uid)) return c.json({ error: "That plan isn't here anymore." }, 404)
  const r = change(mid, (m, now) => reply(m, uid, b.answer as 'yes', isTime(b.time) ? b.time : null, now)); if ('meet' in r && b.answer !== 'out') setToday(c.get('user'), { said: 'in' })
  return answer(c, r)
})
meets.put('/today', signedIn, async c => {
  const b = await body(c), me = c.get('user'), said = b.said as Today['said']
  if ((said !== null && said !== 'in' && said !== 'no' && said !== 'out') || typeof b.short !== 'boolean') return c.json({ error: 'Choose one of the answers.' }, 400)
  setToday(me, { said, short: b.short }); if (said === 'out') notToday(me); return c.json({ ok: true })
})
meets.post('/meets/:id/decide', signedIn, async c => {
  const b = await body(c), mid = c.req.param('id') ?? ''
  if (!mine(load(mid), c.get('user').id)) return c.json({ error: "That plan isn't here anymore." }, 404)
  return answer(c, change(mid, (m, now) => decide(m, String(b.choice), isTime(b.time) ? b.time : null, now)))
})
mountCalls(meets)
