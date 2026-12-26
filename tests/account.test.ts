import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
process.env.SIGNUPS = '1000'; process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-'))
const { app } = await import('../server/app.ts')
const { all, one, run } = await import('../server/db.ts')
const { SETTINGS } = await import('../shared/api.ts')

const call = (method: string, p: string, b?: unknown, cookie = '') => app.request('http://localhost/api' + p, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) })
const password = 'long enough 1'
async function join_(username: string) { const r = await call('POST', '/register', { name: 'Test ' + username, username, password }); return { cookie: r.headers.get('set-cookie')!.split(';')[0], id: one<{ id: string }>('SELECT id FROM users WHERE username = ?', username)!.id } }
const saved = (id: string, k: 'profile' | 'look' | 'settings') => JSON.parse(one<Record<string, string>>(`SELECT ${k} FROM users WHERE id = ?`, id)![k] ?? 'null')

const profile = { goal: 'lose', age: 29, sex: null, heightCm: 170, weightKg: 72, targetKg: 68, experience: 'some', kit: 'gym', hurts: ['Knee'], days: [0, 2, 4], time: '18:30', lang: 'ta-IN', units: 'metric' }
const chunk = (type: string, data: Buffer) => { const t = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc32(t)); return Buffer.concat([n, t, c]) }
function png(w: number, h: number, pixels = Buffer.alloc(h * (1 + w * 4)), more = Buffer.alloc(0)) { const d = Buffer.alloc(13); d.writeUInt32BE(w); d.writeUInt32BE(h, 4); d.set([8, 6, 0, 0, 0], 8); return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', d), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)), more]) }
const url = (b: Buffer, type = 'image/png') => `data:${type};base64,${b.toString('base64')}`
const look = { v: 1, head: url(png(20, 24)), skin: '#8D5524', hair: '#1A1A1A', shirt: '#0E7A4E', shorts: '#06231A' }

test('every route needs a sign in', async () => {
  for (const [m, p] of [['PUT', '/profile'], ['PUT', '/look'], ['PATCH', '/settings'], ['DELETE', '/me']]) assert.equal((await call(m, p, {})).status, 401)
})
test('profile: saved when right, a sentence and a field when not', async () => {
  const a = await join_('profile')
  assert.equal((await call('PUT', '/profile', { ...profile, extra: 1 }, a.cookie)).status, 200); assert.deepEqual(saved(a.id, 'profile'), profile)
  const bad: [object, string][] = [[{ age: 12 }, 'age'], [{ age: 16 }, 'goal'], [{ age: 16, goal: 'gain' }, 'targetKg'], [{ weightKg: 50 }, 'goal'], [{ targetKg: 50 }, 'targetKg'], [{ heightCm: 17 }, 'heightCm'], [{ weightKg: 'heavy' }, 'weightKg'], [{ days: [] }, 'days'], [{ lang: 'xx' }, 'lang'], [{ hurts: ['<b>'] }, 'hurts']]
  for (const [o, field] of bad) { const r = await call('PUT', '/profile', { ...profile, ...o }, a.cookie), j = await r.json(); assert.equal(r.status, 400); assert.equal(j.field, field); assert.match(j.error, /^[A-Z].+\.$/) }
  assert.equal((await app.request('http://localhost/api/profile', { method: 'PUT', headers: { cookie: a.cookie }, body: '{nope' })).status, 400)
  assert.deepEqual(saved(a.id, 'profile'), profile)
})
test('look: only a real, small PNG and hex colours', async () => {
  const a = await join_('look'), put = async (o: object) => { const r = await call('PUT', '/look', { ...look, ...o }, a.cookie); return r.status === 200 ? 'ok' : (await r.json()).field }
  assert.equal(await put({ extra: 'x' }), 'ok'); assert.deepEqual(saved(a.id, 'look'), look)
  assert.equal(await put({ head: null }), 'ok'); assert.equal(await put({ head: url(png(64, 64)) }), 'ok')
  const cut = png(20, 24), bent = Buffer.from(cut); bent[bent.length - 20] ^= 1
  const heads = { 'too wide': url(png(65, 20)), 'too tall': url(png(20, 65)), 'jpeg type': url(png(20, 24), 'image/jpeg'), svg: 'data:image/svg+xml;base64,PHN2Zy8+', 'a link': 'https://example.com/a.png', 'only a header': url(cut.subarray(0, 40)), 'broken chunk': url(bent), 'something after the end': url(png(20, 24, undefined, Buffer.from('<script>'))), 'wrong pixels': url(png(20, 24, Buffer.alloc(9))), 'unpacks too big': url(png(20, 24, Buffer.alloc(5e6))), 'not base64': 'data:image/png;base64,@@@', 'over 20 KB': url(png(20, 24, undefined, Buffer.alloc(21000))), number: 5 }
  for (const [what, head] of Object.entries(heads)) assert.equal(await put({ head }), 'head', what)
  for (const c of ['red', '#12', '#1234567', 'url(x)', null, '#12345g']) assert.equal(await put({ shirt: c }), 'shirt', String(c))
  assert.equal(await put({ v: 2 }), 'v')
})
test('settings: one at a time, the rest stay', async () => {
  const a = await join_('settings'), patch = async (b: object) => (await call('PATCH', '/settings', b, a.cookie)).status
  assert.equal(await patch({ tone: 'savage' }), 200); assert.equal(await patch({ mayCall: false, chatty: 'lots' }), 200)
  assert.deepEqual(saved(a.id, 'settings'), { ...SETTINGS, tone: 'savage', mayCall: false, chatty: 'lots' })
  for (const b of [{}, { tone: 'rude' }, { mayCall: 'yes' }, { mayCall: 0 }, { nope: true }, { constructor: 1 }, { push: null }]) assert.equal(await patch(b), 400, JSON.stringify(b))
  assert.equal(saved(a.id, 'settings').tone, 'savage')
})
test('delete: needs the password, then everything of theirs is gone and nobody else is touched', async () => {
  const a = await join_('leaver'), b = await join_('stayer'), other = (await call('POST', '/login', { username: 'leaver', password })).headers.get('set-cookie')!.split(';')[0]
  run('INSERT INTO friends VALUES (?,?)', a.id, b.id); run('INSERT INTO friends VALUES (?,?)', b.id, a.id); run('INSERT INTO invites VALUES (?,?,?)', 'code', a.id, 1); run('INSERT INTO links VALUES (?,?,?,?,?)', 'link', 's', 'Laptop', a.id, 1)
  run('INSERT INTO workouts VALUES (?,?,?,?,?,?)', 'w', a.id, '2026-01-01', 1, '{}', 1); run('INSERT INTO nudges VALUES (?,?,?,?,?,?,?)', 'n', b.id, a.id, 'Hi', 1, 0, 'asking'); run('INSERT INTO meets VALUES (?,?,?,?,?)', 'm', a.id, '2026-01-01', 1, '{}'); run('INSERT INTO calls VALUES (?,?,?,?,?)', 'c', a.id, null, 1, '{}')
  for (const p of [undefined, '', 'wrong password']) { const r = await call('DELETE', '/me', { password: p }, a.cookie); assert.equal(r.status, 403); assert.equal((await r.json()).field, 'password') }
  assert.ok(one('SELECT 1 FROM users WHERE id = ?', a.id))
  const r = await call('DELETE', '/me', { password }, a.cookie); assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie')!, /relay=;/)
  for (const t of ['friends', 'invites', 'links', 'workouts', 'nudges', 'meets', 'calls']) assert.equal(all(`SELECT 1 FROM ${t}`).length, 0, t)
  assert.equal(all('SELECT 1 FROM sessions WHERE user = ?', a.id).length, 0); assert.equal((await call('PATCH', '/settings', { tone: 'savage' }, other)).status, 401)
  assert.equal((await call('PATCH', '/settings', { tone: 'savage' }, b.cookie)).status, 200); assert.equal((await call('POST', '/login', { username: 'leaver', password })).status, 401)
})
test('guessing the password to delete is slowed down', async () => {
  const a = await join_('guessed'); let last = 0
  for (let i = 0; i < 12; i++) last = (await call('DELETE', '/me', { password: 'guess guess' }, a.cookie)).status
  assert.equal(last, 429); assert.equal((await call('DELETE', '/me', { password }, a.cookie)).status, 429); assert.ok(one('SELECT 1 FROM users WHERE id = ?', a.id))
})
