import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.SIGNUPS = '1000'; process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-'))
const { app } = await import('../server/app.ts')
const { dayIn, id, one, run } = await import('../server/db.ts')
const { declineRing, decide, plan, reply, RING, ringFor, settle, start, tick, todaysMeet, view } = await import('../server/meets.ts')
const { befriend } = await import('../server/social.ts')
const { user } = await import('../server/db.ts')
type Plan = ReturnType<typeof plan>
const T = Date.parse('2026-12-25T12:30:00Z'), now = (add = 0) => ({ at: T + add, min: 18 * 60 + Math.floor(add / 60000) }) // 18:00 in India
const make = (friends: string[], from = '19:00', to = from) => { const m = plan({ id: 'm', host: 'h', day: '2026-12-25', title: 'Chest and back', from, to, friends }, now()); for (const p of m.people) { p.answer = 'ringing'; p.rung = T } return m }
const say = (m: Plan, who: string, a: 'yes' | 'counter' | 'out', t: string | null = null, n = now()) => reply(m, who, a, t, n)
const at = (m: Plan) => [m.status, m.time, ...m.people.map(p => `${p.id}:${p.answer}${p.time ? '@' + p.time : ''}`), ...(m.ask ? ['ask ' + m.ask.time + ' ' + m.ask.who] : [])].join(' ')

// ---- the rules ----
test('everyone says yes', () => { const m = make(['a', 'b']); say(m, 'a', 'yes'); assert.equal(m.status, 'open'); say(m, 'b', 'yes'); assert.equal(at(m), 'deal 19:00 a:yes@19:00 b:yes@19:00') })
test('another time inside the window is a deal without asking the host', () => { const m = make(['a'], '19:00', '20:00'); say(m, 'a', 'counter', '19:30'); assert.equal(at(m), 'deal 19:30 a:yes@19:30') })
test('the edges of the window count as inside', () => { for (const t of ['19:00', '20:00']) { const m = make(['a'], '19:00', '20:00'); say(m, 'a', 'counter', t); assert.equal(m.status, 'deal'); assert.equal(m.time, t) } })
test('another time outside the window goes to the host', () => {
  const ask = () => { const m = make(['a']); say(m, 'a', 'counter', '19:30'); assert.equal(at(m), 'open 19:00 a:counter@19:30 ask 19:30 a'); return m }
  assert.equal(view(ask()).ask, '19:30'); assert.equal(view(make(['a'])).ask, null)
  let m = ask(); assert.equal(decide(m, 'accept', null, now()), null); assert.equal(at(m), 'deal 19:30 a:yes@19:30')
  m = ask(); decide(m, 'alone', null, now()); assert.equal(m.status, 'alone'); assert.ok(m.closed); assert.equal(m.tell, null)
  m = ask(); decide(m, 'keep', null, now()); assert.equal(at(m), 'open 19:00 a:asking@19:30'); say(m, 'a', 'yes'); assert.equal(at(m), 'deal 19:00 a:yes@19:00')
  m = ask(); decide(m, 'keep', null, now()); say(m, 'a', 'out'); assert.equal(m.status, 'alone'); assert.ok(m.tell && !m.tell.done)
})
test('a second counter goes to the host too, the same one again does not', () => {
  let m = make(['a']); say(m, 'a', 'counter', '19:30'); decide(m, 'keep', null, now()); say(m, 'a', 'counter', '19:15'); assert.equal(at(m), 'open 19:00 a:counter@19:15 ask 19:15 a'); decide(m, 'accept', null, now()); assert.equal(at(m), 'deal 19:15 a:yes@19:15')
  m = make(['a']); say(m, 'a', 'counter', '19:30'); decide(m, 'keep', null, now()); say(m, 'a', 'counter', '19:30'); assert.equal(m.status, 'alone'); assert.equal(m.ask, null)
  m = make(['a']); say(m, 'a', 'counter', '19:30'); decide(m, 'keep', null, now()); say(m, 'a', 'counter', '19:15'); decide(m, 'keep', null, now()); say(m, 'a', 'counter', '19:45'); assert.equal(m.people[0].answer, 'out'); assert.equal(m.status, 'alone') // three is enough
})
test('the host can offer another time', () => {
  const m = make(['a']); say(m, 'a', 'counter', '20:00'); decide(m, 'time', '19:30', now()); assert.equal(at(m), 'open 19:30 a:asking@20:00'); say(m, 'a', 'yes'); assert.equal(at(m), 'deal 19:30 a:yes@19:30')
  const k = make(['a']); say(k, 'a', 'counter', '20:00'); assert.match(decide(k, 'time', '17:00', now())!, /later today/); assert.match(decide(k, 'time', 'x', now())!, /later today/)
})
test('friends who disagree: the time inside the window is put to the other one', () => {
  const m = make(['arjun', 'priya'], '19:00', '20:00'); say(m, 'arjun', 'counter', '19:30'); assert.equal(m.status, 'open'); say(m, 'priya', 'counter', '19:15')
  assert.equal(at(m), 'open 19:15 arjun:asking@19:30 priya:counter@19:15'); say(m, 'arjun', 'yes'); assert.equal(at(m), 'deal 19:15 arjun:yes@19:15 priya:yes@19:15')
})
test('friends who disagree with an exact host: the host decides, then the other one is asked', () => {
  const m = make(['a', 'b']); say(m, 'a', 'yes'); say(m, 'b', 'counter', '19:15'); assert.equal(at(m), 'open 19:00 a:yes@19:00 b:counter@19:15 ask 19:15 b')
  decide(m, 'accept', null, now()); assert.equal(at(m), 'open 19:15 a:asking@19:00 b:counter@19:15'); say(m, 'a', 'yes'); assert.equal(m.status, 'deal'); assert.equal(m.time, '19:15')
  const k = make(['a', 'b']); say(k, 'a', 'yes'); say(k, 'b', 'counter', '19:15'); decide(k, 'keep', null, now()); say(k, 'b', 'out'); assert.equal(at(k), 'deal 19:00 a:yes@19:00 b:out')
  const j = make(['a', 'b']); say(j, 'a', 'yes'); say(j, 'b', 'counter', '19:15'); decide(j, 'accept', null, now()); say(j, 'a', 'out'); assert.equal(at(j), 'deal 19:15 a:out b:yes@19:15')
})
test('nobody can come', () => { const m = make(['a', 'b']); say(m, 'a', 'out'); say(m, 'b', 'out'); assert.equal(at(m), 'alone 19:00 a:out b:out'); assert.ok(m.tell); assert.ok(!m.closed) })
test('no answer after 90 seconds', () => { const m = make(['a']); tick(m, now(RING - 1)); assert.equal(m.people[0].answer, 'ringing'); tick(m, now(RING)); assert.equal(at(m), 'alone 19:00 a:noanswer') })
test('one answers, one never picks up', () => { const m = make(['a', 'b']); say(m, 'a', 'counter', '19:30'); assert.equal(m.ask, null); tick(m, now(RING)); assert.equal(at(m), 'open 19:00 a:counter@19:30 b:noanswer ask 19:30 a') })
test('someone whose app is closed holds others up for two minutes, not longer', () => {
  const m = make(['a', 'b']); m.people[1].answer = 'asking'; m.people[1].rung = null; say(m, 'a', 'yes'); assert.equal(m.status, 'open'); tick(m, now(119_000)); assert.equal(m.status, 'open'); tick(m, now(120_000)); assert.equal(at(m), 'deal 19:00 a:yes@19:00 b:asking')
  const k = make(['a']); k.people[0].answer = 'asking'; k.people[0].rung = null; tick(k, now(14 * 60_000)); assert.equal(k.status, 'open'); tick(k, now(15 * 60_000)); assert.equal(at(k), 'alone 19:00 a:noanswer')
})
test('late answers after a deal', () => {
  const m = make(['a', 'b']); say(m, 'a', 'yes'); m.people[1].rung = T - RING; tick(m, now()); assert.equal(m.status, 'deal')
  assert.match(say(m, 'b', 'counter', '18:30')!, /settled on 7:00/); assert.match(say(m, 'b', 'counter', '20:05')!, /settled on 7:00/); assert.equal(say(m, 'b', 'counter', '19:30'), null); assert.equal(at(m), 'deal 19:00 a:yes@19:00 b:yes@19:30')
  say(m, 'a', 'out'); assert.equal(m.status, 'deal'); say(m, 'b', 'out'); assert.equal(m.status, 'alone'); assert.ok(m.tell)
})
test('late answers when the host was going alone', () => {
  const m = make(['a']); say(m, 'a', 'out'); say(m, 'a', 'yes'); assert.equal(m.status, 'deal'); const k = make(['a']); say(k, 'a', 'out'); say(k, 'a', 'counter', '19:30'); assert.equal(k.ask?.time, '19:30')
  const j = make(['a']); decide(j, 'alone', null, now()); assert.match(say(j, 'a', 'yes')!, /going alone/)
})
test('calling it off', () => { for (const f of [(m: Plan) => m, (m: Plan) => (say(m, 'a', 'yes'), m)]) { const m = f(make(['a'])); decide(m, 'cancel', null, now()); assert.equal(m.status, 'off'); assert.match(say(m, 'a', 'yes')!, /called off/); assert.match(decide(m, 'accept', null, now())!, /called off/) } })
test('changing your mind', () => { const m = make(['a', 'b']); say(m, 'a', 'yes'); say(m, 'a', 'counter', '19:30'); assert.deepEqual(m.people[0].ok, ['19:30']); say(m, 'a', 'out'); say(m, 'b', 'yes'); assert.equal(at(m), 'deal 19:00 a:out b:yes@19:00') })
test('times that make no sense are refused', () => { const m = make(['a']); for (const t of [null, '17:59', '18:00', '7:30', '25:00']) assert.match(say(m, 'a', 'counter', t)!, /later today/); assert.match(say(m, 'stranger', 'yes')!, /isn't here/); assert.equal(m.people[0].answer, 'ringing'); assert.match(decide(m, 'accept', null, now())!, /nothing to decide/); assert.match(decide(m, 'nonsense', null, now())!, /nothing/) })
test('the hour comes', () => {
  const later = { at: T + 3600_000, min: 19 * 60 }; let m = make(['a']); say(m, 'a', 'counter', '19:30'); tick(m, later); assert.equal(m.status, 'alone'); assert.ok(m.closed); assert.match(say(m, 'a', 'yes', null, later)!, /going alone/)
  m = make(['a', 'b']); say(m, 'a', 'yes'); m.people[1].rung = later.at; tick(m, later); assert.equal(at(m), 'deal 19:00 a:yes@19:00 b:noanswer'); assert.match(say(m, 'b', 'yes', null, later)!, /already started/); tick(m, now(), '2026-12-26'); assert.ok(m.closed)
})
test('any order of answers ends, and never with a time somebody refused', () => { // a few thousand random conversations
  const times = ['19:00', '19:15', '19:30', '19:45', '20:00']; let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  for (let g = 0; g < 4000; g++) {
    const m = make(['a', 'b', 'c'].slice(0, 1 + rnd(3)), '19:00', rnd(2) ? '19:00' : '19:30'); let n = 0
    while (m.status === 'open' && n++ < 80) {
      const p = m.people.filter(x => ['asking', 'ringing'].includes(x.answer))[0]
      if (p) { const r = rnd(4); reply(m, p.id, r === 0 ? 'yes' : r === 3 ? 'out' : 'counter', r === 0 ? null : times[rnd(5)], now()) } else if (m.ask) { const how = ['accept', 'keep', 'time'][rnd(3)]; assert.equal(decide(m, how, how === 'time' ? times[rnd(5)] : null, now()), null) } else assert.fail('stuck: ' + at(m))
    }
    assert.ok(m.status !== 'open', at(m)); if (m.status === 'deal') { assert.ok(!m.no.includes(m.time)); assert.ok((m.time >= m.from && m.time <= m.to) || m.yes.includes(m.time)); for (const p of m.people) if (p.answer === 'yes') assert.ok(p.ok.includes(m.time)) }
    assert.equal(settle(m, now()), m)
  }
})

// ---- with accounts, rings and routes ----
const post = (p: string, b: unknown, cookie = '') => app.request('http://localhost/api' + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(b) })
let k = 0
async function person(name: string, settings: object = {}) {
  const username = `user${++k}`, r = await post('/register', { name, username, password: 'long enough 1', tz: 'Asia/Kolkata' }), uid = one<{ id: string }>('SELECT id FROM users WHERE username = ?', username)!.id
  run('UPDATE users SET settings = ? WHERE id = ?', JSON.stringify(settings), uid); return { id: uid, name, cookie: r.headers.get('set-cookie')!.split(';')[0] }
}
const D = '2026-12-25', begin = (h: { id: string }, friends: string[], from = '19:00') => { const m = start(user(h.id)!, { friends, from, to: from, title: 'Chest and back' }, T); assert.ok(typeof m !== 'string', String(m)); return m }

test('an invitation rings, stops after 90 seconds and rings only once', async () => {
  const h = await person('Rohaan'), f = await person('Arjun'); befriend(h.id, f.id); const m = begin(h, [f.id]); assert.equal(m.people[0].answer, 'asking')
  const r = ringFor(f.id, T + 5000)!; assert.deepEqual(r, { kind: 'invite', meet: m.id, from: 'Rohaan', line: 'Rohaan is training at 7:00. Are you coming?', at: T + 5000 }); assert.deepEqual(ringFor(f.id, T + 50000), r); assert.equal(ringFor(h.id, T + 50000), null)
  assert.equal(ringFor(f.id, T + 5000 + RING), null); const x = ringFor(h.id, T + 5000 + RING)!; assert.equal(x.kind, 'counter'); assert.match(x.line, /Nobody/); assert.equal(ringFor(f.id, T + 200000), null)
})
test('a silent invitation when calls are off', async () => { const h = await person('Rohaan'), f = await person('Dev', { mayCall: false }); befriend(h.id, f.id); begin(h, [f.id]); assert.equal(ringFor(f.id, T + 1000), null); const m = todaysMeet(f.id, D, T + 130_000)!; assert.equal(m.people[0].answer, 'asking'); assert.equal(m.hostName, 'Rohaan') })
test('declining counts as no answer, and the card can still say yes', async () => { const h = await person('Rohaan'), f = await person('Arjun'); befriend(h.id, f.id); begin(h, [f.id]); ringFor(f.id, T); declineRing(f.id, T + 1000); const m = todaysMeet(h.id, D, T + 130_000)!; assert.equal(m.people[0].answer, 'noanswer'); assert.equal(ringFor(f.id, T + 2000), null) })
test('a friend who opens the app late still hears it', async () => {
  const h = await person('Rohaan'), a = await person('Arjun'), b = await person('Priya'); befriend(h.id, a.id); befriend(h.id, b.id); const m = begin(h, [a.id, b.id]); ringFor(a.id, T); run('UPDATE meets SET json = ? WHERE id = ?', JSON.stringify((() => { const x = { ...m, people: m.people.map(p => ({ ...p })) }; reply(x, a.id, 'yes', null, now()); return x })()), m.id)
  assert.equal(ringFor(h.id, T + 130_000), null); assert.equal(todaysMeet(h.id, D, T + 130_000)!.status, 'deal'); assert.equal(ringFor(b.id, T + 600_000)?.kind, 'invite')
})
test('someone who stops being a friend is out and hears nothing', async () => { const h = await person('Rohaan'), f = await person('Arjun'); befriend(h.id, f.id); begin(h, [f.id]); run('DELETE FROM friends WHERE a = ? OR b = ?', h.id, h.id); assert.equal(ringFor(f.id, T), null); assert.equal(todaysMeet(f.id, D, T + 130_000), null); assert.equal(ringFor(h.id, T)?.kind, 'counter') })

const trains = (uid: string, t: number, shared = 1) => run('INSERT INTO workouts VALUES (?,?,?,?,?,?)', id(), uid, dayIn('Asia/Kolkata', t), t, JSON.stringify({ title: 'Legs', mins: 40, lifts: [], likes: [], comments: [], with: [] }), shared)
test('Relay calls when a friend trained', async () => {
  const pair = async (mine: object, theirs: object = {}) => { const a = await person('Meera', mine), b = await person('Dev', theirs); befriend(a.id, b.id); return [a, b] }, H = 3600_000
  let [a, b] = await pair({ push: 'call' }); assert.equal(ringFor(a.id, T), null); trains(b.id, T - H); const r = ringFor(a.id, T)!; assert.equal(r.kind, 'checkin'); assert.equal(r.line, 'Dev already trained today. Are you going?'); assert.equal(ringFor(a.id, T + 5000)?.at, r.at); assert.equal(ringFor(a.id, T + RING), null); assert.equal(ringFor(a.id, T + H), null) // once a day
  ;[a, b] = await pair({ push: 'call', mayCall: false }); trains(b.id, T - H); assert.equal(ringFor(a.id, T), null) // "Relay may call me" is off
  ;[a, b] = await pair({ push: 'keep' }); trains(b.id, T - H); assert.equal(ringFor(a.id, T), null)
  ;[a, b] = await pair({ push: 'call' }, { tellFriends: false }); trains(b.id, T - H); assert.equal(ringFor(a.id, T), null)
  ;[a, b] = await pair({ push: 'call' }); trains(b.id, T - H, 0); assert.equal(ringFor(a.id, T), null); trains(b.id, T - 60_000); assert.equal(ringFor(a.id, T), null); assert.ok(ringFor(a.id, T + 60_000)) // the message gets two minutes first
  ;[a, b] = await pair({ push: 'call' }); trains(b.id, T - H); trains(a.id, T - 2 * H, 0); assert.equal(ringFor(a.id, T), null)
  ;[a, b] = await pair({ push: 'call' }); trains(b.id, T - H); declineRing(a.id, T); assert.ok(ringFor(a.id, T)); declineRing(a.id, T + 1000); assert.equal(ringFor(a.id, T + 2000), null)
  const morning = Date.parse('2026-12-25T01:00:00Z'), night = Date.parse('2026-12-25T16:01:00Z') // 6:30 and 21:31
  ;[a, b] = await pair({ push: 'call' }); trains(b.id, morning - H); assert.equal(ringFor(a.id, morning), null); trains(b.id, night - H); assert.equal(ringFor(a.id, night), null); assert.ok(ringFor(a.id, night - 60_000)); 
  ;[a, b] = await pair({ push: 'call' }); trains(b.id, T - H); begin(a, [b.id]); assert.equal(ringFor(a.id, T + 1000), null) // already has a plan
})
test('routes', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: T })
  const h = await person('Rohaan'), f = await person('Arjun'), x = await person('Stranger'); befriend(h.id, f.id)
  const ok = { friends: [f.id], from: '23:58', to: '23:59', title: 'Legs' }
 
  assert.equal((await post('/meets', ok)).status, 401)
  for (const [b, s] of [[{ ...ok, from: '7:30' }, 400], [{ ...ok, to: '00:01', from: '00:02' }, 400], [{ ...ok, title: ' ' }, 400], [{ ...ok, title: 'x'.repeat(61) }, 400], [{ ...ok, friends: [] }, 400], [{ ...ok, friends: [x.id] }, 403], [{ ...ok, friends: [h.id] }, 403], [{ ...ok, friends: 'all' }, 400], [{ ...ok, friends: [{}] }, 403], [null, 400]] as const) assert.equal((await post('/meets', b, h.cookie)).status, s, JSON.stringify(b))
  assert.equal((await post('/meets', { ...ok, from: '00:00', to: '00:00' }, h.cookie)).status, 409)
  const r = await post('/meets', ok, h.cookie), m = await r.json() as { id: string; people: { name: string }[] }; assert.equal(r.status, 200); assert.equal(m.people[0].name, 'Arjun'); assert.equal((await post('/meets', ok, h.cookie)).status, 409)
  for (const c of [x.cookie, h.cookie]) assert.equal((await post(`/meets/${m.id}/answer`, { answer: 'yes' }, c)).status, 404); for (const c of [x.cookie, f.cookie]) assert.equal((await post(`/meets/${m.id}/decide`, { choice: 'cancel' }, c)).status, 404)
  assert.equal((await post(`/meets/${m.id}/answer`, { answer: 'maybe' }, f.cookie)).status, 400); assert.equal((await post(`/meets/${m.id}/answer`, { answer: 'counter', time: '99:99' }, f.cookie)).status, 409)
  const d = await (await post(`/meets/${m.id}/answer`, { answer: 'yes' }, f.cookie)).json() as { status: string }; assert.equal(d.status, 'deal'); assert.equal((await post(`/meets/${m.id}/decide`, { choice: 'accept' }, h.cookie)).status, 409)
  assert.equal((await (await post(`/meets/${m.id}/decide`, { choice: 'cancel' }, h.cookie)).json() as { status: string }).status, 'off'); assert.equal((await post('/meets', ok, h.cookie)).status, 200)
})
