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
test('nobody gets in without signing in', async () => {
  for (const [m, p] of [['GET', '/state'], ['POST', '/invites'], ['POST', '/friends'], ['DELETE', '/friends/x']])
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
  const a = await join_('Asha'), b = await join_('Bilal'); await pair(a, b)
  const s = await b.state(), { me, ...theirs } = s, json = JSON.stringify(theirs)
  assert.equal(me.id, b.id); assert.equal(theirs.friends.length, 1)
  assert.doesNotMatch(json, /weightKg|heightCm|targetKg|"goal"|hurts|bmi|"age"|"sex"|"profile"|"settings"|username|"pass"|163\.7|71\.9|64\.3|Shoulder/i)
})
test('strangers see nothing and can change nothing', async () => {
  const a = await join_('Asha'), c = await join_('Chris'), s = await c.state()
  assert.deepEqual([s.friends, s.meet, s.ring], [[], null, null]); assert.equal((await c.del('/friends/' + a.id)).status, 404)
})
test('removing a friend closes both sides and old links', async () => {
  const a = await join_('Asha'), b = await join_('Bilal'), { code } = (await a.post('/invites')).body; await b.post('/friends', { code })
  assert.equal((await a.del('/friends/' + b.id)).status, 200); assert.deepEqual((await b.state()).friends, []); assert.deepEqual((await a.state()).friends, []); assert.equal((await b.post('/friends', { code })).status, 404)
})
test('an unchanged state costs an empty answer', async () => {
  const a = await join_('Asha'), get = (tag?: string) => app.request('http://localhost/api/state', { headers: { cookie: a.cookie, ...(tag ? { 'if-none-match': tag } : {}) } })
  const tag = (await get()).headers.get('etag')!; mock.timers.tick(4000); const again = await get(tag); assert.equal(again.status, 304); assert.equal(await again.text(), '')
  await a.go('PATCH', '/settings', { tone: 'savage' }); assert.equal((await get(tag)).status, 200)
})
