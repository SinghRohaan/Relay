// Linking and feeding the desktop widget. Routes are mounted under /api by app.ts.
//
// The laptop asks for a code and keeps a secret. The person opens /?link=CODE while signed in, compares the code and says yes.
// From then on the laptop's secret is its token, so asking twice because an answer got lost is harmless. Codes, secrets and tokens are stored as hashes.
import { Hono, type Context } from 'hono'
import { randomBytes, randomInt } from 'node:crypto'
import type { DeviceState, Profile, Workout } from '../shared/api.ts'
import { makePlan, weekday } from '../shared/plan.ts'
import { device, session, signedIn, type Env } from './auth.ts'
import { all, atomic, dayIn, one, run, sha, todayOf, type UserRow } from './db.ts'
import { ringFor, todaysMeet } from './meets.ts'
import { from, tooMany } from './limits.ts'
import { friendsOf, nudgesFor, settingsOf } from './social.ts'

const LIVE = 10 * 60000, LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0, O, 1, I or L
type Link = { code: string; secret: string; label: string; user: string | null; created: number }

const slow = (c: Context) => c.json({ error: 'Too many tries. Wait 10 minutes.' }, 429)
const expired = (c: Context) => c.json({ error: 'This code has expired. Start again from the laptop.' }, 410)
const body = async (c: Context): Promise<Record<string, unknown>> => { const b = await c.req.json().catch(() => null); return b && typeof b === 'object' ? b as Record<string, unknown> : {} }
const param = (c: Context, k: 'id' | 'code') => c.req.param(k) ?? ''
const clean = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
const waiting = (code: string) => one<Link>('SELECT * FROM links WHERE code = ? AND created > ? AND user IS NULL', sha(clean(code)), Date.now() - LIVE)

export const devices = new Hono<Env>()
devices.post('/device/start', async c => {
  const b = await body(c), label = String(typeof b.label === 'string' ? b.label : '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, 40) || 'A laptop'
  if (tooMany('start:' + from(c), 20)) return slow(c)
  run('DELETE FROM links WHERE created <= ?', Date.now() - LIVE)
  if (one<{ n: number }>('SELECT COUNT(*) n FROM links')!.n >= 2000) return slow(c)
  const code = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join(''), secret = randomBytes(32).toString('base64url')
  run('INSERT INTO links VALUES (?,?,?,?,?)', sha(code), sha(secret), label, null, Date.now())
  return c.json({ code: code.slice(0, 4) + '-' + code.slice(4), secret })
})
/** The laptop asks this every two seconds until the person has said yes. */
devices.post('/device/claim', async c => {
  const { secret } = await body(c); if (tooMany('claim:' + from(c), 1500)) return slow(c)
  const l = typeof secret === 'string' ? one<Link>('SELECT * FROM links WHERE secret = ?', sha(secret)) : undefined
  if (!l && typeof secret === 'string' && one("SELECT 1 FROM sessions WHERE hash = ? AND kind = 'device'", sha(secret))) return c.json({ token: secret }) // it has been here before
  if (!l || l.created <= Date.now() - LIVE) return expired(c)
  if (!l.user) return c.json({ waiting: true }, 202)
  const uid = l.user; atomic(() => { if (run('DELETE FROM links WHERE code = ? AND user = ?', l.code, uid).changes) session(uid, 'device', l.label, String(secret)) })
  return c.json({ token: secret })
})

devices.get('/links/:code', signedIn, c => { if (tooMany('look:' + c.get('user').id, 40)) return slow(c); const l = waiting(param(c, 'code')); return l ? c.json({ label: l.label }) : expired(c) })
devices.post('/links/:code', signedIn, c => {
  const me = c.get('user').id; if (tooMany('look:' + me, 40)) return slow(c)
  return atomic(() => one<{ n: number }>("SELECT COUNT(*) n FROM sessions WHERE user = ? AND kind = 'device'", me)!.n >= 10 ? c.json({ error: 'You already have 10 laptops connected. Remove one first.' }, 400)
    : run('UPDATE links SET user = ? WHERE code = ? AND created > ? AND user IS NULL', me, sha(clean(param(c, 'code'))), Date.now() - LIVE).changes ? c.json({ ok: true }) : expired(c))
})
/** After saying yes: is the laptop in? Its code is gone once it is, but a code also goes when it expires. */
devices.get('/links/:code/taken', signedIn, c => tooMany('taken:' + c.get('user').id, 200) ? slow(c) : c.json({ taken: !one('SELECT 1 FROM links WHERE code = ?', sha(clean(param(c, 'code')))) && !!one("SELECT 1 FROM sessions WHERE user = ? AND kind = 'device' AND created > ?", c.get('user').id, Date.now() - LIVE) }))
devices.delete('/devices/:id', signedIn, c => run("DELETE FROM sessions WHERE id = ? AND user = ? AND kind = 'device'", param(c, 'id'), c.get('user').id).changes ? c.json({ ok: true }) : c.json({ error: 'That laptop is already disconnected.' }, 404))

/** Today's training: what was agreed with friends, or else the person's own plan if this is one of their days. */
function planFor(u: UserRow, day: string): DeviceState['plan'] {
  const { said, short } = todayOf(u); if (said === 'out') return null
  const m = todaysMeet(u.id, day), mine = m?.people.find(p => p.id === u.id)
  if (m && m.status !== 'off' && mine?.answer !== 'out' && (m.host === u.id || mine?.answer === 'yes' || mine?.answer === 'counter')) {
    const going = m.people.filter(p => p.id !== u.id && p.answer === 'yes').map(p => p.name)
    return { title: m.title, time: mine?.time ?? m.time, with: m.host === u.id ? going : [m.hostName, ...going] }
  }
  const p = u.profile ? JSON.parse(u.profile) as Profile : null; if (!p || (said !== 'in' && !p.days.includes(weekday(day)))) return null
  const log = all<{ id: string; day: string; at: number; json: string }>('SELECT id, day, at, json FROM workouts WHERE user = ? ORDER BY day DESC, at DESC LIMIT 400', u.id).map(r => ({ ...JSON.parse(r.json), id: r.id, day: r.day, at: r.at }) as Workout)
  return { title: makePlan(log, p, day, short).title, time: p.time, with: [] }
}
/** `?quiet` means nobody would see a ring right now, so the server must not start one. */
export function deviceState(u: UserRow, quiet = false): DeviceState {
  const day = dayIn(u.tz)
  return { name: u.name, look: u.look ? JSON.parse(u.look) : null, settings: settingsOf(u), trainedToday: !!one('SELECT 1 FROM workouts WHERE user = ? AND day = ?', u.id, day), friends: friendsOf(u).map(f => ({ name: f.name, trainedToday: f.trainedToday })), resting: todayOf(u).said === 'out', nudge: nudgesFor(u)[0] ?? null, ring: quiet ? null : ringFor(u.id), plan: planFor(u, day), day }
}
devices.get('/device/state', device, c => { c.header('Cache-Control', 'no-store'); return c.json(deviceState(c.get('user'), c.req.query('quiet') !== undefined)) })
devices.post('/device/nudges/:id/seen', device, c => run('UPDATE nudges SET seen = 1 WHERE id = ? AND target = ?', param(c, 'id'), c.get('user').id).changes ? c.json({ ok: true }) : c.json({ error: "That isn't here anymore." }, 404))
devices.post('/device/unlink', device, c => { run('DELETE FROM sessions WHERE id = ?', c.get('session')); return c.json({ ok: true }) })
