import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { State } from '../shared/api.ts'
process.env.SIGNUPS = '1000'; process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-social-'))
const { app } = await import('../server/app.ts')
const { run, one } = await import('../server/db.ts')
const { stateFor } = await import('../server/social.ts')
const { user } = await import('../server/db.ts')

mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-25T06:00:00Z') }) // Friday, 11:30 in Kolkata
const at = (iso: string) => mock.timers.setTime(Date.parse(iso))
const PROFILE = { goal: 'lose', age: 34, sex: 'female', heightCm: 163.7, weightKg: 71.9, targetKg: 64.3, experience: 'some', kit: 'gym', hurts: ['Shoulder'], days: [0, 2, 4], time: '19:00', lang: 'en-IN', units: 'metric' }
let n = 0
async function join_(name: string, tz = 'Asia/Kolkata') {
  const username = `user${++n}`, r = await app.request('http://localhost/api/register', { method: 'POST', body: JSON.stringify({ name, username, password: 'long enough 1', tz }) })
  assert.equal(r.status, 200)
  const cookie = r.headers.get('set-cookie')!.split(';')[0], id = one<{ id: string }>('SELECT id FROM users WHERE username = ?', username)!.id
  run('UPDATE users SET profile = ? WHERE id = ?', JSON.stringify(PROFILE), id)
  const go = async (method: string, path: string, body?: unknown) => { const res = await app.request('http://localhost/api' + path, { method, headers: { cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: res.status, body: await res.json() as Record<string, any> } }
  return { id, name, cookie, go, get: (p: string) => go('GET', p), post: (p: string, b: unknown = {}) => go('POST', p, b), del: (p: string) => go('DELETE', p), state: async () => (await go('GET', '/state')).body as State }
}
type U = Awaited<ReturnType<typeof join_>>
const pair = async (a: U, b: U) => { const { code } = (await a.post('/invites')).body; assert.equal((await b.post('/friends', { code })).status, 200) }
const LIFTS = [{ name: 'Leg Press', sets: [{ kg: 100, reps: 10 }, { kg: 100, reps: 9 }] }]
const W = { title: 'Legs', note: 'Good one', mins: 42, lifts: LIFTS, shared: true }

test('nobody gets in without signing in', async () => {
  for (const [m, p] of [['GET', '/state'], ['POST', '/workouts'], ['DELETE', '/workouts/x'], ['POST', '/workouts/x/like'], ['POST', '/workouts/x/comments'], ['POST', '/invites'], ['POST', '/friends'], ['DELETE', '/friends/x'], ['POST', '/nudges'], ['POST', '/nudges/x/seen']])
    assert.equal((await app.request('http://localhost/api' + p, { method: m })).status, 401, m + p)
})
test('invite, join, and see each other', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'), { code } = (await a.post('/invites')).body
  assert.equal((await a.post('/invites')).body.code, code)
  assert.deepEqual((await b.get('/invites/' + code)).body, { name: 'Asha' })
  assert.equal((await a.post('/friends', { code })).status, 400)
  assert.equal((await b.post('/friends', { code: 'nope' })).status, 404); assert.equal((await b.post('/friends', {})).status, 404)
  assert.equal((await b.post('/friends', { code })).status, 200); assert.equal((await b.post('/friends', { code })).status, 200)
  assert.deepEqual((await a.state()).friends.map(f => f.name), ['Bilal']); assert.deepEqual((await b.state()).friends.map(f => f.name), ['Asha'])
})
test('friends never receive the private parts', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'); await pair(a, b); await a.post('/workouts', W); await a.post('/nudges', { to: b.id })
  const s = await b.state(), { me, ...theirs } = s, json = JSON.stringify(theirs)
  assert.equal(me.id, b.id); assert.equal(theirs.feed.length, 1)
  assert.doesNotMatch(json, /weightKg|heightCm|targetKg|"goal"|hurts|bmi|"age"|"sex"|"profile"|"settings"|username|"pass"|163\.7|71\.9|64\.3|Shoulder/i)
  assert.deepEqual(Object.keys(theirs.friends[0]).sort(), ['id', 'lastDay', 'look', 'name', 'nudged', 'trainedToday', 'week'])
})
test('a private workout stays private, and so do its traces', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'); await pair(a, b)
  const { id } = (await a.post('/workouts', { ...W, shared: false })).body, s = await b.state()
  assert.equal(s.feed.length, 0); assert.equal(s.friends[0].trainedToday, false); assert.equal(s.friends[0].lastDay, null); assert.deepEqual(s.friends[0].week, []); assert.equal(s.nudges.length, 0)
  assert.equal((await b.post(`/workouts/${id}/like`)).status, 404); assert.equal((await b.post(`/workouts/${id}/comments`, { text: 'hi' })).status, 404); assert.equal((await b.del('/workouts/' + id)).status, 404)
  assert.equal((await a.state()).mine[0].shared, false)
  await b.post('/workouts', W); const back = await b.state(); assert.equal((back.friends[0] as { nudged?: boolean }).nudged, true, 'looks the same as for someone who has not trained')
  assert.equal((await a.state()).nudges.length, 0, 'but someone who trained is left alone')
})
test('strangers see nothing and can change nothing', async () => {
  const a = await join_('Asha'), c = await join_('Chris'), { id } = (await a.post('/workouts', W)).body, s = await c.state()
  assert.deepEqual([s.friends, s.feed, s.mine, s.nudges], [[], [], [], []])
  assert.equal((await c.post(`/workouts/${id}/like`)).status, 404); assert.equal((await c.post(`/workouts/${id}/comments`, { text: 'hi' })).status, 404); assert.equal((await c.del('/workouts/' + id)).status, 404)
  assert.equal((await c.post('/nudges', { to: a.id })).status, 404); assert.equal((await c.del('/friends/' + a.id)).status, 404); assert.equal((await c.post('/workouts', { ...W, id: 'x'.repeat(20), with: [a.id] })).status, 200)
  assert.deepEqual((await c.state()).mine[0].with, [], 'a stranger cannot be tagged'); assert.equal((await a.post('/workouts', { ...W, id: 'x'.repeat(20) })).status, 409)
})
test('removing a friend closes both sides and old links', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'), { code } = (await a.post('/invites')).body; await b.post('/friends', { code })
  const { id } = (await a.post('/workouts', W)).body; assert.equal((await b.state()).nudges.length, 1)
  assert.equal((await a.del('/friends/' + b.id)).status, 200)
  const s = await b.state(); assert.deepEqual([s.friends, s.feed, s.nudges], [[], [], []]); assert.equal((await b.post(`/workouts/${id}/like`)).status, 404); assert.equal((await b.post('/friends', { code })).status, 404)
})
test('likes and comments', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'); await pair(a, b); const { id } = (await a.post('/workouts', W)).body
  await b.post(`/workouts/${id}/like`, { on: true }); await b.post(`/workouts/${id}/like`, { on: true }); assert.deepEqual((await a.state()).feed[0].likes, [b.id])
  await b.post(`/workouts/${id}/like`, { on: false }); assert.deepEqual((await a.state()).feed[0].likes, [])
  await b.post(`/workouts/${id}/comments`, { text: ' Nice. ' }); await b.post(`/workouts/${id}/comments`, { text: 'Nice.' }); assert.deepEqual((await a.state()).feed[0].comments, [{ who: 'Bilal', text: 'Nice.' }])
  assert.equal((await b.post(`/workouts/${id}/comments`, { text: '  ' })).status, 400); assert.equal((await b.post(`/workouts/${id}/comments`, { text: 'x'.repeat(301) })).status, 400); assert.equal((await b.post(`/workouts/${id}/comments`, { text: { a: 1 } })).status, 400)
  run('DELETE FROM users WHERE id = ?', b.id); const f = (await a.state()).feed[0]; assert.deepEqual([f.comments, f.likes], [[], []], 'a deleted account leaves nothing behind')
})
test('the same workout sent twice is one workout', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'); await pair(a, b); const id = 'w'.repeat(24)
  await Promise.all([a.post('/workouts', { ...W, id }), a.post('/workouts', { ...W, id })]); await b.post(`/workouts/${id}/like`, { on: true })
  await a.post('/workouts', { ...W, id, title: 'Legs again' })
  const s = await a.state(); assert.equal(s.mine.length, 1); assert.equal(s.mine[0].title, 'Legs again'); assert.equal(s.mine[0].likes.length, 1); assert.equal((await b.state()).nudges.length, 1)
  assert.equal((await a.del('/workouts/' + id)).status, 200); assert.equal((await a.state()).mine.length, 0)
})
test('odd workouts are refused', async () => {
  const a = await join_('Asha'), lift = (kg: unknown, reps: unknown, name: unknown = 'Row') => ({ ...W, lifts: [{ name, sets: [{ kg, reps }] }] })
  const bad: unknown[] = [null, [], 'x', { ...W, lifts: [] }, { ...W, lifts: [null] }, { ...W, lifts: Array(31).fill(LIFTS[0]) }, { ...W, title: 'x'.repeat(81) }, { ...W, note: 'x'.repeat(501) }, { ...W, mins: 0 }, { ...W, mins: 601 }, { ...W, mins: '40' }, { ...W, mins: 1.5 }, { ...W, shared: 'yes' }, { ...W, id: '../x' },
    lift(-1, 5), lift(1001, 5), lift('60', 5), lift(null, 5), lift(60, 0), lift(60, 2.5), lift(60, 1001), lift(60, 5, ''), lift(60, 5, 'x'.repeat(61)), { ...W, lifts: [{ name: 'Row', sets: [] }] }, { ...W, lifts: [{ name: 'Row', sets: Array(21).fill({ kg: 1, reps: 1 }) }] }]
  for (const b of bad) { const r = await a.post('/workouts', b); assert.equal(r.status, 400, JSON.stringify(b)?.slice(0, 120)); assert.match(r.body.error, /\.$/) }
  assert.equal((await a.state()).mine.length, 0)
})
test('posting tells friends who have not trained, once a day', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'), c = await join_('Chris'); await pair(a, b); await pair(a, c); await c.post('/workouts', W)
  assert.deepEqual((await a.state()).nudges.map(x => x.text), ["Chris just trained. It's your turn."])
  await a.post('/workouts', W); await a.post('/workouts', W); await a.post('/nudges', { to: b.id })
  const got = (await b.state()).nudges; assert.deepEqual(got.map(x => [x.from, x.fromId, x.text]), [['Asha', a.id, "Asha just trained. It's your turn."]]); assert.equal((await c.state()).nudges.length, 0)
  assert.equal((await a.post(`/nudges/${got[0].id}/seen`)).status, 404, 'only the person nudged can dismiss it')
  await b.post(`/nudges/${got[0].id}/seen`); assert.equal((await b.state()).nudges.length, 0)
  assert.equal((await b.post('/nudges', { to: a.id })).status, 409, 'no nudging someone who trained')
  at('2026-12-26T06:00:00Z'); await a.post('/workouts', W); assert.equal((await b.state()).nudges.length, 1); at('2026-12-25T06:00:00Z')
})
test('nothing is told when the switch is off, and mates are not told', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'); await pair(a, b); await a.post('/workouts', { ...W, with: [b.id] }); assert.equal((await b.state()).nudges.length, 0); assert.deepEqual((await b.state()).feed[0].with, ['Bilal'])
  run('UPDATE users SET settings = ? WHERE id = ?', '{"tellFriends":false}', a.id); await a.post('/workouts', W); assert.equal((await b.state()).nudges.length, 0)
})
test('the day turns at midnight where you live', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'), far = await join_('Dana', 'America/New_York'); await pair(a, b); await pair(a, far)
  at('2026-12-25T18:29:00Z') // 23:59 on Friday in Kolkata
  await a.post('/workouts', W); let s = await b.state()
  assert.equal(s.day, '2026-12-25'); assert.equal(s.friends[0].trainedToday, true); assert.deepEqual(s.friends[0].week, [4]); assert.equal(s.nudges.length, 1)
  at('2026-12-25T18:31:00Z') // 00:01 on Saturday
  s = await b.state(); assert.equal(s.day, '2026-12-26'); assert.equal(s.friends[0].trainedToday, false); assert.equal(s.friends[0].lastDay, '2026-12-25'); assert.deepEqual(s.friends[0].week, [4]); assert.equal(s.nudges.length, 0, "yesterday's nudge is over")
  assert.equal((await b.post('/nudges', { to: a.id })).status, 200); assert.equal((await a.state()).nudges.length, 1)
  const d = await far.state(); assert.equal(d.day, '2026-12-25'); assert.equal(d.friends[0].trainedToday, true, 'still Friday in New York')
  await a.post('/workouts', { ...W, id: 'l'.repeat(20), at: Date.parse('2026-12-25T18:20:00Z') }); assert.equal((await a.state()).mine.find(w => w.id === 'l'.repeat(20))!.day, '2026-12-25', 'finished before midnight, sent after')
  assert.equal((await b.state()).friends[0].trainedToday, false)
  at('2026-12-27T18:31:00Z'); assert.deepEqual((await b.state()).friends[0].week, [], 'Monday starts a new week'); at('2026-12-25T06:00:00Z')
})
test('an unchanged state costs an empty answer', async () => {
  const a = await join_('Asha'), get = (tag?: string) => app.request('http://localhost/api/state', { headers: { cookie: a.cookie, ...(tag ? { 'if-none-match': tag } : {}) } })
  const tag = (await get()).headers.get('etag')!; mock.timers.tick(4000); const again = await get(tag); assert.equal(again.status, 304); assert.equal(await again.text(), '')
  await a.post('/workouts', W); assert.equal((await get(tag)).status, 200)
})
test('a year of training for ten friends stays quick', async () => {
  const a = await join_('Asha'), now = Date.now(); const people = [a]
  for (let i = 0; i < 10; i++) { const f = await join_('Friend ' + i); await pair(a, f); people.push(f) }
  for (const p of people) for (let i = 0; i < 200; i++) { const t = now - i * 1.8 * 86400000; run('INSERT INTO workouts VALUES (?,?,?,?,?,?)', `${p.id}${i}`, p.id, new Date(t).toISOString().slice(0, 10), t, JSON.stringify({ title: 'Legs', mins: 40, lifts: Array(5).fill(LIFTS[0]), likes: [], comments: [], with: [] }), 1) }
  const me = user(a.id)!; stateFor(me); const t0 = performance.now(); for (let i = 0; i < 20; i++) stateFor(me); const each = (performance.now() - t0) / 20
  assert.ok(each < 60, `${each.toFixed(1)} ms`); console.log(`state with 2,200 workouts: ${each.toFixed(1)} ms`)
})
