// Today's answer is one fact for the whole app: what you said, who hears it, and who stays quiet because of it.
import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Meet, State } from '../shared/api.ts'
process.env.SIGNUPS = '1000'; process.env.SARVAM_API_KEY = ''; process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-today-'))
const { app } = await import('../server/app.ts'), { one, run, user } = await import('../server/db.ts')
const T = Date.parse('2026-12-25T06:00:00Z'); mock.timers.enable({ apis: ['Date'], now: T }) // Friday, 11:30 in Kolkata
const PROFILE = { goal: 'stronger', age: 30, sex: null, heightCm: 170, weightKg: 70, targetKg: null, experience: 'some', kit: 'gym', hurts: [], days: [0, 2, 4], time: '19:00', lang: 'en-IN', units: 'metric' }
const W = { title: 'Legs', mins: 42, lifts: [{ name: 'Leg Press', sets: [{ kg: 100, reps: 10 }] }], shared: true }
let n = 0
async function person(name: string, settings: object = {}) {
  mock.timers.setTime(T); const username = `today${++n}`, r = await app.request('http://localhost/api/register', { method: 'POST', body: JSON.stringify({ name, username, password: 'long enough 1', tz: 'Asia/Kolkata' }) }), cookie = r.headers.get('set-cookie')!.split(';')[0], uid = one<{ id: string }>('SELECT id FROM users WHERE username = ?', username)!.id
  run('UPDATE users SET profile = ?, settings = ? WHERE id = ?', JSON.stringify(PROFILE), JSON.stringify(settings), uid)
  const go = async (method: string, p: string, b?: unknown, h: Record<string, string> = {}) => { const x = await app.request('http://localhost/api' + p, { method, headers: { cookie, ...h }, body: b === undefined ? undefined : JSON.stringify(b) }); return { status: x.status, body: await x.json() as Record<string, any> } }
  return { id: uid, name, go, state: async (h = {}) => (await go('GET', '/state', undefined, h)).body as State, said: (said: string | null, short = false) => go('PUT', '/today', { said, short }) }
}
type U = Awaited<ReturnType<typeof person>>
const pair = async (a: U, b: U) => { const { code } = (await a.go('POST', '/invites', {})).body; assert.equal((await b.go('POST', '/friends', { code })).status, 200) }
const two = async (s: object = {}) => { const h = await person('Rohaan', s), f = await person('Arjun', s); await pair(h, f); return [h, f] as const }
const ask = async (h: U, f: U[], from = '19:00') => { const r = await h.go('POST', '/meets', { friends: f.map(x => x.id), from, to: from, title: 'Legs' }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body as Meet }

test('the answer is kept for the day, on every device, and gone tomorrow', async () => {
  const [a] = await two(); assert.deepEqual((await a.state()).today, { said: null, short: false })
  assert.equal((await a.said('in', true)).status, 200); assert.deepEqual((await a.state()).today, { said: 'in', short: true })
  for (const b of [{}, { said: 'maybe', short: false }, { said: 'in' }, { said: undefined, short: true }]) assert.equal((await a.go('PUT', '/today', b)).status, 400)
  mock.timers.setTime(T + 86400000); assert.deepEqual((await a.state()).today, { said: null, short: false })
})
test('decline the ring, then say yes from the plan', async () => {
  const [h, f] = await two(); const m = await ask(h, [f]); assert.equal((await f.state()).ring?.kind, 'invite')
  await f.go('POST', '/ring/decline', {}); let s = (await h.state()).meet!; assert.equal(s.status, 'alone'); assert.ok(!s.closed, 'a friend can still join')
  assert.equal((await f.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' })).status, 200); s = (await h.state()).meet!; assert.equal(s.status, 'deal'); assert.equal(s.people[0].answer, 'yes'); assert.equal((await f.state()).today.said, 'in')
})
test('nobody can join once the host goes alone or it has started', async () => {
  const [h, f] = await two(); let m = await ask(h, [f]); await h.go('POST', `/meets/${m.id}/decide`, { choice: 'alone' }); assert.ok((await f.state()).meet!.closed); assert.equal((await f.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' })).status, 409)
  const [h2, f2] = await two(); m = await ask(h2, [f2], '12:00'); mock.timers.setTime(T + 31 * 60000); assert.ok((await f2.state()).meet!.closed)
})
test('"not today" reaches the friend who asked', async () => {
  const [h, f] = await two(); const m = await ask(h, [f]); await f.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' }); assert.equal((await h.state()).meet!.status, 'deal')
  await f.said('no'); assert.equal((await h.state()).meet!.status, 'deal', 'the 30 minute offer changes nothing yet')
  await f.said('out'); const s = (await h.state()).meet!; assert.equal(s.people[0].answer, 'out'); assert.equal(s.status, 'alone')
  assert.equal((await f.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' })).status, 200, 'and changing your mind works'); assert.equal((await f.state()).today.said, 'in'); assert.equal((await h.state()).meet!.status, 'deal')
})
test('"not today" from the host calls the plan off for everyone', async () => {
  const [h, f] = await two(); const m = await ask(h, [f]); await f.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' }); await h.said('out')
  assert.equal((await f.state()).meet!.status, 'off')
  await h.said('in'); assert.equal((await h.state()).meet?.status ?? 'off', 'off')
})
test('going alone is called off too', async () => { const h = await person('Rohaan'); const { body: t } = await h.go('POST', '/calls', { kind: 'checkin' }); let r = await h.go('POST', `/calls/${t.call}/turn`, { n: t.n, choice: t.choices[1].id }); assert.equal(r.body.meet?.status, 'alone'); assert.equal((await h.state()).today.said, 'in'); await h.said('out'); assert.ok(['off', undefined].includes((await h.state()).meet?.status)) })
test('after "not today" nothing asks again until tomorrow', async () => {
  const [h, f] = await two({ push: 'call' }); await h.go('POST', '/workouts', W); assert.equal((await f.state()).nudges.length, 1); mock.timers.setTime(T + 3 * 60000)
  await f.said('out'); let s = await f.state(); assert.equal(s.nudges.length, 0); assert.equal(s.ring, null)
  const m = await ask(h, [f]); assert.equal(m.status, 'alone', 'the friend is told at once'); assert.equal(m.people[0].answer, 'out'); s = await f.state(); assert.equal(s.ring, null)
  await f.said(null); await run('DELETE FROM meets'); assert.equal((await f.state()).ring?.kind, 'checkin', 'without an answer it would have called')
})
test('saying yes also stops the check-in call, on every device', async () => { const [h, f] = await two({ push: 'call' }); await h.go('POST', '/workouts', W); mock.timers.setTime(T + 3 * 60000); await f.said('in'); assert.equal((await f.state()).ring, null); })
test('"not today" on a call is the same answer', async () => {
  const f = await person('Arjun', { push: 'once' }); const { body: t } = await f.go('POST', '/calls', { kind: 'checkin' }); await f.go('POST', `/calls/${t.call}/turn`, { n: t.n, choice: 'no' }); assert.equal((await f.state()).today.said, 'out')
  const g = await person('Dev'); const { body: u } = await g.go('POST', '/calls', { kind: 'checkin' }); await g.go('POST', `/calls/${u.call}/turn`, { n: u.n, text: 'I have chest pain' }); assert.equal((await g.state()).today.said, 'out')
})
// On a call, "not today" has to reach the same people as the button does.
const call = async (u: U, ...said: string[]) => { let { body: t } = await u.go('POST', '/calls', { kind: 'checkin' }); for (const x of said) { const c = t.choices?.find((o: { id: string }) => o.id === x); t = (await u.go('POST', `/calls/${t.call}/turn`, c ? { n: t.n, choice: x } : { n: t.n, text: x })).body } return t }
test('chest pain on a call takes you out of the plan', async () => {
  const [h, f] = await two(); let m = await ask(h, [f]); await f.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' }); const t = await call(f, 'I have chest pain'); assert.ok(t.danger); let s = (await h.state()).meet!; assert.equal(s.people[0].answer, 'out'); assert.equal(s.status, 'alone')
  const [h2, f2] = await two(); m = await ask(h2, [f2]); assert.ok((await call(f2, 'I have chest pain')).danger); s = (await f2.state()).meet!; assert.equal(s.people[0].answer, 'out', 'and out of one you were still being asked about')
  const [h3, f3] = await two(); m = await ask(h3, [f3]); await f3.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' }); await call(h3, 'I have chest pain'); assert.equal((await f3.state()).meet!.status, 'off')
})
test('"not today" on a call takes back the time you suggested', async () => {
  const [h, f] = await two(); const m = await ask(h, [f]); await f.go('POST', `/meets/${m.id}/answer`, { answer: 'counter', time: '20:00' }); assert.equal((await h.state()).meet!.ask, '20:00')
  await call(f, 'no', 'no'); const s = await h.state(); assert.equal(s.meet!.people[0].answer, 'out'); assert.equal(s.meet!.ask, null); assert.equal((await f.state()).today.said, 'out')
})
test('"not today" on a call ends a plan to go alone', async () => {
  const h = await person('Rohaan'); await h.go('POST', '/calls', { kind: 'checkin' }).then(async r => h.go('POST', `/calls/${r.body.call}/turn`, { n: r.body.n, choice: r.body.choices[1].id })); assert.equal((await h.state()).meet?.status, 'alone')
  await call(h, 'no', 'no'); assert.ok(['off', undefined].includes((await h.state()).meet?.status)); assert.equal((await h.state()).today.said, 'out')
})
test('asking a friend and then training tells them both things', async () => {
  const [a, b] = await two(), texts = async () => (await b.state()).nudges.map(x => x.text)
  await a.go('POST', '/nudges', { to: b.id }); await a.go('POST', '/nudges', { to: b.id }); assert.deepEqual(await texts(), ["Rohaan is asking if you're training today."])
  await a.go('POST', '/workouts', W); assert.deepEqual(await texts(), ["Rohaan just trained. It's your turn."], 'the news replaces the question')
  await a.go('POST', '/nudges', { to: b.id }); await a.go('POST', '/workouts', { ...W, title: 'More' }); assert.equal((await texts()).length, 1)
})
test('a host who deletes the account leaves the plan with the friend', async () => {
  const [h, f] = await two(); const m = await ask(h, [f]); await f.go('POST', `/meets/${m.id}/answer`, { answer: 'yes' }); assert.equal((await h.go('DELETE', '/me', { password: 'long enough 1' })).status, 200)
  const s = (await f.state()).meet!; assert.equal(s.host, f.id); assert.equal(s.status, 'alone'); assert.equal(s.time, '19:00'); assert.equal(s.title, 'Legs'); assert.deepEqual(s.people, [])
})
test('the time zone follows the person, and nonsense is ignored', async () => {
  const a = await person('Rohaan'); mock.timers.setTime(Date.parse('2026-12-25T20:00:00Z')); assert.equal((await a.state()).day, '2026-12-26'); assert.equal((await a.state({ 'x-tz': 'America/New_York' })).day, '2026-12-25'); assert.equal((await a.state({ 'x-tz': 'Mars/Base' })).day, '2026-12-25'); assert.equal(user(a.id)!.tz, 'America/New_York')
})
