import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { DeviceState } from '../shared/api.ts'
const dir = process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-'))
const { app } = await import('../server/app.ts'), { run, one, dayIn, id } = await import('../server/db.ts'), { befriend } = await import('../server/social.ts')
type H = Record<string, string>
const call = async (method: string, p: string, h: H = {}, b?: unknown) => { const r = await app.request('http://localhost/api' + p, { method, headers: { 'content-type': 'application/json', ...h }, body: b === undefined ? undefined : JSON.stringify(b) }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', json: await r.json() as Record<string, never> & Partial<DeviceState> & { code: string; secret: string; token: string; label: string; error: string } } }
const person = async (name: string) => { const r = await call('POST', '/register', {}, { name, username: name.toLowerCase(), password: 'long enough 1' }); return { h: { cookie: r.cookie }, id: one<{ id: string }>('SELECT id FROM users WHERE username = ?', name.toLowerCase())!.id } }
const link = async (h: H, label = 'Test laptop') => { const s = (await call('POST', '/device/start', {}, { label })).json; assert.equal((await call('POST', '/links/' + s.code, h)).status, 200); return { ...s, token: (await call('POST', '/device/claim', {}, { secret: s.secret })).json.token } }
const bearer = (t: string): H => ({ authorization: 'Bearer ' + t })
const asha = await person('Asha'), dev = await person('Dev')

test('a laptop gets in only after yes, and asking again changes nothing', async () => {
  const s = (await call('POST', '/device/start', {}, { label: ' DESK\u0000\n\u202e PC ' + 'x'.repeat(80) })).json
  assert.match(s.code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/)
  assert.equal((await call('POST', '/device/claim', {}, { secret: s.secret })).status, 202)
  assert.equal((await call('GET', '/links/' + s.code)).status, 401); assert.equal((await call('POST', '/links/' + s.code)).status, 401)
  const { label } = (await call('GET', '/links/' + s.code, asha.h)).json; assert.match(label, /^DESK PC x+$/); assert.ok(label.length <= 40)
  assert.equal((await call('POST', '/links/' + s.code.replace('-', '').toLowerCase(), asha.h)).status, 200)
  assert.equal((await call('GET', `/links/${s.code}/taken`, asha.h)).json.taken, false, 'said yes, but the laptop has not picked it up')
  assert.equal((await call('POST', '/links/' + s.code, dev.h)).status, 410, 'someone else cannot take over an approved code')
  assert.equal((await call('POST', '/device/claim', {}, { secret: s.code })).status, 410, 'the code is not the secret'); assert.equal((await call('POST', '/device/claim', {}, {})).status, 410)
  const all = await Promise.all([1, 2, 3].map(() => call('POST', '/device/claim', {}, { secret: s.secret }))); assert.deepEqual(all.map(r => [r.status, r.json.token]), all.map(() => [200, s.secret])); assert.equal(one<{ n: number }>("SELECT COUNT(*) n FROM sessions WHERE kind = 'device'")!.n, 1, 'three tries, one laptop')
  assert.equal((await call('GET', `/links/${s.code}/taken`, asha.h)).json.taken, true)
  const token = all.find(r => r.status === 200)!.json.token
  assert.equal((await call('GET', '/device/state', bearer(token))).json.name, 'Asha')
  assert.equal((await call('GET', '/state', { cookie: 'relay=' + token })).status, 401, 'a laptop token does not open the account')
  assert.equal((await call('GET', '/device/state', bearer(asha.h.cookie.slice(6)))).status, 401)
  const file = new DatabaseSync(join(dir, 'relay.db')); file.exec('PRAGMA wal_checkpoint(TRUNCATE)'); file.close(); const raw = readFileSync(join(dir, 'relay.db'), 'latin1'); for (const x of [token, s.secret, s.code, s.code.replace('-', '')]) assert.ok(!raw.includes(x), 'nothing usable is stored')
})
test('codes stop working after ten minutes', async () => {
  const s = (await call('POST', '/device/start', {}, {})).json; assert.equal((await call('GET', '/links/' + s.code, asha.h)).json.label, 'A laptop')
  run('UPDATE links SET created = created - 600001')
  for (const r of [await call('GET', '/links/' + s.code, asha.h), await call('POST', '/links/' + s.code, asha.h), await call('POST', '/device/claim', {}, { secret: s.secret })]) assert.equal(r.status, 410)
})
test('an approved code that ran out is not a connected laptop', async () => {
  const s = (await call('POST', '/device/start', {}, {})).json; assert.equal((await call('POST', '/links/' + s.code, dev.h)).status, 200)
  run('UPDATE links SET created = created - 600001'); await call('POST', '/device/start', {}, {})
  assert.equal((await call('GET', `/links/${s.code}/taken`, dev.h)).json.taken, false); assert.equal((await call('POST', '/device/claim', {}, { secret: s.secret })).status, 410)
})
test('removing a laptop from either side ends it', async () => {
  const a = await link(asha.h), b = await link(asha.h), row = () => one<{ id: string }>("SELECT id FROM sessions WHERE kind = 'device' AND user = ? ORDER BY created DESC, rowid DESC", asha.id)!.id
  const last = row(); assert.equal((await call('DELETE', '/devices/' + last, dev.h)).status, 404, "not someone else's"); assert.equal((await call('GET', '/device/state', bearer(b.token))).status, 200)
  assert.equal((await call('DELETE', '/devices/' + last, asha.h)).status, 200); assert.equal((await call('GET', '/device/state', bearer(b.token))).status, 401); assert.equal((await call('POST', '/device/claim', {}, { secret: b.secret })).status, 410, 'and it cannot let itself back in')
  assert.equal((await call('POST', '/device/unlink', bearer(a.token))).status, 200); assert.equal((await call('GET', '/device/state', bearer(a.token))).status, 401)
  const web = one<{ id: string }>("SELECT id FROM sessions WHERE kind = 'web' AND user = ?", asha.id)!.id; assert.equal((await call('DELETE', '/devices/' + web, asha.h)).status, 404); assert.equal((await call('GET', '/state', asha.h)).status, 200)
})
test('the laptop sees names, plan and nudges, and no body numbers', async () => {
  befriend(asha.id, dev.id); const day = dayIn('Asia/Kolkata'), every = [0, 1, 2, 3, 4, 5, 6]
  run('UPDATE users SET profile = ?, look = ? WHERE id = ?', JSON.stringify({ goal: 'gain', age: 24, sex: null, heightCm: 187.5, weightKg: 93.25, targetKg: 99.75, experience: 'some', kit: 'gym', hurts: ['Knees'], days: every, time: '19:15', lang: 'en-IN', units: 'metric' }), JSON.stringify({ v: 1, head: null, skin: '#c68a5e', hair: '#111111', shirt: '#4f7bff', shorts: '#27406e' }), asha.id)
  const { token } = await link(asha.h), h = bearer(token), lift = [{ name: 'Bench press', sets: [{ kg: 60, reps: 8 }] }]
  let s = (await call('GET', '/device/state?quiet', h)).json as unknown as DeviceState
  assert.deepEqual(s.friends, [{ name: 'Dev', trainedToday: false }]); assert.equal(s.trainedToday, false); assert.equal(s.plan?.time, '19:15'); assert.ok(s.plan?.title); assert.equal(s.look?.shirt, '#4f7bff'); assert.equal(s.nudge, null); assert.equal(s.day, day)
  assert.doesNotMatch(JSON.stringify(s), /187|93\.25|99\.75|Knees|height|weight|goal/i)
  assert.equal((await call('POST', '/workouts', dev.h, { title: 'Legs', mins: 40, lifts: lift, shared: false })).status, 200)
  s = (await call('GET', '/device/state?quiet', h)).json as unknown as DeviceState; assert.equal(s.friends[0].trainedToday, false, 'a private workout stays private')
  assert.equal((await call('POST', '/workouts', dev.h, { title: 'Legs', mins: 40, lifts: lift, shared: true })).status, 200)
  s = (await call('GET', '/device/state?quiet', h)).json as unknown as DeviceState; assert.equal(s.friends[0].trainedToday, true); assert.equal(s.nudge?.from, 'Dev')
  const other = await link(dev.h); assert.equal((await call('POST', `/device/nudges/${s.nudge!.id}/seen`, bearer(other.token))).status, 404)
  assert.equal((await call('POST', `/device/nudges/${s.nudge!.id}/seen`, h)).status, 200); s = (await call('GET', '/device/state?quiet', h)).json as unknown as DeviceState; assert.equal(s.nudge, null)
  run('INSERT INTO workouts VALUES (?,?,?,?,?,?)', id(), asha.id, day, Date.now(), JSON.stringify({ title: 'Push', mins: 30, lifts: lift, likes: [], comments: [], with: [] }), 0)
  s = (await call('GET', '/device/state?quiet', h)).json as unknown as DeviceState; assert.equal(s.trainedToday, true)
})
test('guessing codes and asking for endless codes is slowed down', async () => {
  let last = 0; for (let i = 0; i < 45; i++) last = (await call('GET', '/links/AAAA-AAA' + 'BCDEFGHJ'[i % 8], dev.h)).status; assert.equal(last, 429)
  for (let i = 0; i < 25; i++) last = (await call('POST', '/device/start', {}, {})).status; assert.equal(last, 429)
})
