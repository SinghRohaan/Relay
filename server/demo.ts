// One tap to try Relay alone. You get a guest account for a day and two made-up friends: Meera has trained, Arjun hasn't.
// Arjun's words are written here. Everything after that is the real thing: the same plan, the same rules, the same translation, the same call back to you.
//
// POST /demo          starts one and signs you in
// POST /demo/friend   moves Arjun along: his app rings, he picks up, he answers. The page asks while it waits for him
import { Hono } from 'hono'
import type { Profile, Workout } from '../shared/api.ts'
import { weekday } from '../shared/plan.ts'
import { cookie, session, signedIn, zone, type Env } from './auth.ts'
import { allowed, DODGING, spend, toMove } from './calls.ts'
import { all, atomic, dayIn, hold, id, letGo, one, run, setToday, user, type UserRow } from './db.ts'
import { from, tooMany } from './limits.ts'
import { change, load, reply, type Now, type Seat } from './meets.ts'
import { translate, weigh } from './sarvam.ts'
import { befriend } from './social.ts'
import { clock, hhmm, mins, nowIn } from './times.ts'

const DAY = 86400000, MINUTE = 60000
/** Nobody can sign up with a colon in their name, so these are only ever ours. The guest is demo:x and the friends are demo:x:arjun and demo:x:meera. */
export const isGuest = (u: { username: string }) => /^demo:[^:]+$/.test(u.username)
const isArjun = (u?: { username: string }) => !!u && /^demo:[^:]+:arjun$/.test(u.username)
const isMade = (u?: { username: string }) => !!u && /^demo:[^:]+:/.test(u.username)

const look = (skin: string, hair: string, shirt: string, shorts: string) => JSON.stringify({ v: 1, head: null, skin, hair, shirt, shorts })
const lift = (name: string, kg: number, ...reps: number[]) => ({ name, sets: reps.map(r => ({ kg, reps: r })) })
const HOURS = ['बारह', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह']
/** 19:30 the way Arjun says it: साढ़े सात. */
export function hindi(t: string) {
  const h = +t.slice(0, 2), m = +t.slice(3), word = HOURS[h % 12]
  if (m === 0) return `${word} बजे`
  if (m === 30) return h % 12 === 1 ? 'डेढ़ बजे' : h % 12 === 2 ? 'ढाई बजे' : `साढ़े ${word}`
  return `${h % 12 || 12}:${t.slice(3)} बजे`
}
/** A polite no. Prism scores it live each time, so the number a guest sees is never written here. */
const DODGE = 'हाँ हाँ, देखते हैं'
/** From 8:30 pm to 1 am there is too little of the day left to plan anything, so a demo runs where it's early evening. The app says so. */
export function evening(tz: string, at: number) {
  const m = nowIn(tz, at); if (m >= 60 && m < 20 * 60 + 30) return tz
  for (let n = 12; n >= -14; n--) { const z = 'Etc/GMT' + (n > 0 ? '+' + n : n || ''), t = nowIn(z, at); if (t >= 16 * 60 + 30 && t < 17 * 60 + 30) return z }
  return tz
}
/** What Arjun says once he is asked again. The first time he needs half an hour more, if there is that much left of the day. After that he's in. */
export function arjun(p: Pick<Seat, 'asked' | 'counters'>, time: string, now: Now): { text: string; time: string | null } {
  const later = mins(time) + 30, t = p.asked.length < 2 && !p.counters && later < 1440 ? hhmm(later) : null
  const text = t ? `ऑफिस में फँसा हूँ, ${hindi(t)} तक पहुँच जाऊँगा` : 'हाँ, आ रहा हूँ', mv = toMove(text, null, time, now)
  return { text, time: t && mv.act === 'time' && mv.time === t ? t : null }
}

export const demo = new Hono<Env>()
demo.post('/demo', async c => {
  const b = await c.req.json().catch(() => null) as { tz?: unknown } | null, now = Date.now(), tz = evening(zone(b?.tz) ?? 'Asia/Kolkata', now), today = dayIn(tz, now), wd = weekday(today)
  // An office full of people shares one address, so this is roomier than signing up
  if (tooMany('demo:' + from(c), Number(process.env.DEMOS ?? 40))) return c.json({ error: 'Too many demos from here. Wait 10 minutes, or make an account.' }, 429)
  const profile: Profile = { goal: 'stronger', age: 27, sex: null, heightCm: 172, weightKg: 68, targetKg: null, experience: 'some', kit: 'gym', hurts: [], days: [wd, (wd + 2) % 7, (wd + 4) % 7].sort(), time: '19:00', lang: 'en-IN', units: 'metric' }
  const token = atomic(() => {
    run("DELETE FROM users WHERE substr(username, 1, 5) = 'demo:' AND created < ?", now - DAY)
    const name = 'demo:' + id(9), add = (username: string, name: string, l: string, p: object, s: object) => { const uid = id(); run('INSERT INTO users VALUES (?,?,?,?,?,?,?,?,?)', uid, username, name, '00:' + '00'.repeat(32), tz, now, JSON.stringify(p), l, JSON.stringify(s)); return uid }
    const me = add(name, 'Champ', look('#c68642', '#2b1d17', '#1fb573', '#22306b'), profile, { push: 'call' })
    const arjun = add(name + ':arjun', 'Arjun', look('#a86b3c', '#17120f', '#3b6fe0', '#1d1d24'), { ...profile, lang: 'hi-IN' }, {}), meera = add(name + ':meera', 'Meera', look('#d99a6c', '#3a1f16', '#e0588b', '#2a2a3a'), { ...profile, lang: 'ta-IN' }, {})
    befriend(me, arjun); befriend(me, meera); befriend(arjun, meera)
    const post = (who: string, at: number, x: Pick<Workout, 'title' | 'mins' | 'lifts' | 'note'>) => run('INSERT INTO workouts VALUES (?,?,?,?,?,1)', id(), who, dayIn(tz, at), at, JSON.stringify({ ...x, likes: [], comments: [], with: [] }))
    const early = now - 40 * MINUTE, done = dayIn(tz, early) === today ? early : now
    post(arjun, now - 2 * DAY, { title: 'Back and arms', mins: 48, lifts: [lift('Lat Pulldown (Cable)', 50, 10, 10, 9), lift('Dumbbell Curl', 12.5, 12, 10, 10)] })
    post(meera, done, { title: 'Legs', mins: 52, note: 'Legs are gone. Your turn.', lifts: [lift('Barbell Squat', 50, 8, 8, 8), lift('Romanian Deadlift', 45, 10, 10, 9)] })
    setToday(user(meera)!, { said: 'out' }) // she is done for today, so Relay doesn't ask her again
    run('INSERT INTO nudges VALUES (?,?,?,?,?,?,?)', id(), meera, me, "Meera just trained. It's your turn.", done, 0, 'trained')
    return session(me, 'web', 'Demo').token
  })
  cookie(c, token); return c.json({ ok: true })
})

const SOON = { asking: 1500, ringing: 3000, talking: 3500 }, READ = 5000 // time to read what Prism made of his first answer
demo.post('/demo/friend', signedIn, async c => {
  const me = c.get('user'), at = Date.now(); if (!isGuest(me)) return c.json({ error: 'Not found.' }, 404)
  const row = one<{ id: string }>('SELECT id FROM meets WHERE host = ? AND day = ? ORDER BY at DESC LIMIT 1', me.id, dayIn(me.tz, at)), m = row && load(row.id, at)
  const p = m && !m.closed && m.status !== 'off' ? m.people.find(x => (x.answer === 'asking' || x.answer === 'ringing' || x.answer === 'talking') && isMade(user(x.id))) : undefined
  if (!m || !p) return c.json({ waiting: false })
  const stage = p.answer as keyof typeof SOON, mine = (x: { people: Seat[] }) => x.people.find(y => y.id === p.id && y.answer === stage)
  if (at - (p.rung ?? p.since) < (stage === 'talking' && p.dodge && !p.note ? READ : SOON[stage])) return c.json({ waiting: true })
  if (stage !== 'talking') { change(m.id, x => { const s = mine(x); if (!s) return 'moved on'; s.answer = stage === 'asking' ? 'ringing' : 'talking'; s.rung = at; return null }, at); return c.json({ waiting: true }) }
  const held = hold('demo:' + m.id, 30_000); if (!held) return c.json({ waiting: true })
  try {
    const says = isArjun(user(p.id)) ? arjun(p, m.time, { at, min: 0 }) : null, voice = !!says?.time && allowed(me.id, false).voice; if (voice) spend(me.id, 'demo:' + m.id)
    if (voice && !p.dodge) { // first he dodges. If Prism can't be reached, this step is left out
      const score = await weigh(DODGE, `${me.name} is training at ${clock(m.time)}. Are you coming?`).then(w => w.dodging, () => 0)
      if (score >= DODGING) { change(m.id, x => { const s = mine(x); if (!s) return 'moved on'; s.dodge = { said: DODGE, score: Math.round(score * 100) }; s.rung = Date.now(); return null }, at); return c.json({ waiting: true }) }
    }
    const text = says?.time ? voice ? await translate(says.text, 'hi-IN', (JSON.parse(me.profile ?? '{}') as Partial<Profile>).lang ?? 'en-IN').catch(() => says.text) : says.text : ''
    change(m.id, (x, now) => {
      const s = mine(x); if (!s || x.time !== m.time) return 'moved on'
      const no = reply(x, p.id, !says ? 'out' : says.time ? 'counter' : 'yes', says?.time ?? null, now); if (no) return no
      if (says && text) s.note = { text, said: text === says.text ? null : says.text }
      return null
    })
  } finally { letGo('demo:' + m.id, held) }
  return c.json({ waiting: false })
})
/** Leaving takes the guest and both made-up friends along. */
export const endDemo = (u: UserRow) => { for (const x of all<{ id: string }>("SELECT id FROM users WHERE username = ?1 OR substr(username, 1, length(?1) + 1) = ?1 || ':'", u.username)) run('DELETE FROM users WHERE id = ?', x.id) }
demo.post('/demo/end', signedIn, c => { const u = c.get('user'); if (!isGuest(u)) return c.json({ error: 'Not found.' }, 404); atomic(() => endDemo(u)); return c.json({ ok: true }) })
