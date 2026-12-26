import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-'))
const { app } = await import('../server/app.ts')
const post = (p: string, b: unknown, h: Record<string, string> = {}) => app.request('http://localhost/api' + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) })
const who = { name: 'Test One', username: 'test.one', password: 'long enough 1' }
test('sign up, sign in, sign out', async () => {
  const r = await post('/register', who); assert.equal(r.status, 200)
  const c = r.headers.get('set-cookie')!; assert.match(c, /HttpOnly/i); assert.match(c, /SameSite=Lax/i)
  assert.equal((await post('/register', who)).status, 409)
  assert.equal((await post('/login', { ...who, password: 'wrong password' })).status, 401)
  assert.equal((await post('/login', { username: 'nobody', password: 'wrong password' })).status, 401)
  assert.equal((await post('/login', who)).status, 200)
  const cookie = c.split(';')[0]
  assert.equal((await post('/logout', {}, { cookie })).status, 200); assert.equal((await post('/logout', {}, { cookie })).status, 401)
})
test('weak input and other sites are refused', async () => {
  assert.equal((await post('/register', { ...who, username: 'a b' })).status, 400); assert.equal((await post('/register', { ...who, username: 'okname', password: 'short' })).status, 400)
  assert.equal((await post('/login', who, { origin: 'https://evil.example' })).status, 403); assert.equal((await post('/login', who, { origin: 'null' })).status, 403)
})
test('guessing passwords is slowed down', async () => {
  let last = 0; for (let i = 0; i < 12; i++) last = (await post('/login', { username: 'victim', password: 'guess guess' })).status
  assert.equal(last, 429)
})
test("a stranger's guesses don't lock the real person out, and sign-ups are limited", async () => {
  const from = (ip: string) => ({ 'x-forwarded-for': ip }), right = { username: who.username, password: who.password }; let last = 0
  for (let i = 0; i < 12; i++) last = (await post('/login', { ...right, password: 'guess guess' }, from('10.0.0.1'))).status
  assert.equal(last, 429); assert.equal((await post('/login', right, from('10.0.0.2'))).status, 200)
  for (let i = 0; i < 62; i++) last = (await post('/login', { username: 'name' + i, password: 'x' }, from('10.0.0.3'))).status; assert.equal(last, 429, 'trying many names from one place is slowed too')
  for (let i = 0; i < 31; i++) last = (await post('/register', { ...who, username: 'bulk' + i }, from('10.0.0.4'))).status; assert.equal(last, 429)
})
