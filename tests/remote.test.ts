// The database over the web: few trips however many friends there are, and nothing done twice when an answer gets lost.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lose, requests } from './fake-turso.ts'
process.env.SIGNUPS = '1000'; process.env.SARVAM_API_KEY = ''
const { app } = await import('../server/app.ts'), { all, atomic, hold, letGo, one, run } = await import('../server/db.ts')
type Any = Record<string, any>
const go = async (method: string, path: string, cookie = '', body?: unknown) => { const r = await app.request('http://localhost/api' + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => null) as Any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' } }
const join = (u: string) => go('POST', '/register', '', { name: u, username: u, password: 'only a test 1', tz: 'Etc/GMT' })
const lifts = [{ name: 'Bench', sets: [{ kg: 60, reps: 8 }] }]

test('posting a workout to 100 friends takes a few trips, and each hears it once', async () => {
  const me = (await join('popular')).cookie, uid = one<{ id: string }>("SELECT id FROM users WHERE username = 'popular'")!.id, people = Array.from({ length: 100 }, (_, i) => 'pal' + i)
  run("INSERT INTO users (id, username, name, pass, tz, created) SELECT value, value, value, 'x', 'Etc/GMT', 0 FROM json_each(?)", JSON.stringify(people)); run('INSERT INTO friends SELECT ?, value FROM json_each(?)', uid, JSON.stringify(people)); run('INSERT INTO friends SELECT value, ? FROM json_each(?)', uid, JSON.stringify(people))
  const day = new Date().toISOString().slice(0, 10); run("INSERT INTO workouts VALUES ('w-own','pal1',?,?,'{}',0)", day, Date.now()); run("INSERT INTO nudges VALUES ('n-ask',?,'pal2','Are you training?',?,0,'asking')", uid, Date.now())
  const before = await requests(), w = await go('POST', '/workouts', me, { title: 'Push', mins: 30, shared: true, lifts, with: ['pal3'] }); assert.equal(w.status, 200)
  const trips = await requests() - before; assert.ok(trips <= 20, trips + ' trips')
  const told = all<{ target: string; seen: number; kind: string }>("SELECT target, seen, kind FROM nudges WHERE sender = ? AND kind = 'trained'", uid)
  assert.equal(told.length, 99); assert.equal(new Set(told.map(n => n.target)).size, 99); assert.ok(!told.some(n => n.target === 'pal3'), 'they trained together')
  assert.deepEqual(told.filter(n => n.seen).map(n => n.target), ['pal1'], 'only the one who already trained is spared'); assert.equal(one<{ seen: number }>("SELECT seen FROM nudges WHERE id = 'n-ask'")!.seen, 1)
  await go('POST', '/workouts', me, { id: w.j.id, title: 'Push day', mins: 30, shared: true, lifts }); assert.equal(one<{ n: number }>("SELECT COUNT(*) n FROM nudges WHERE sender = ? AND kind = 'trained' AND target != 'pal3'", uid)!.n, 99, 'saving it again tells nobody twice')
})
test('an account whose answer got lost is still made, once', async () => {
  await lose('INSERT INTO users'); const r = await join('unlucky'); assert.equal(r.status, 200); assert.equal((await go('GET', '/state', r.cookie)).status, 200)
  assert.equal((await join('unlucky')).status, 409); assert.equal(one<{ n: number }>("SELECT COUNT(*) n FROM users WHERE username = 'unlucky'")!.n, 1)
})
test('a lock whose answer got lost is ours, and only its owner lets go', async () => {
  await lose('INSERT INTO held'); const mine = hold('x')!; assert.ok(mine); assert.equal(hold('x'), null)
  letGo('x', 'someone else'); assert.equal(hold('x'), null); letGo('x', mine); assert.ok(hold('x'))
  assert.ok(hold('y', 10, 1000)); assert.ok(hold('y', 10, 2000), 'an old lock is no lock')
})
test('a write is never sent twice, and a broken change leaves nothing behind', async () => {
  run("INSERT INTO tries VALUES ('t', 0, 0)"); await lose('n = n + 1'); assert.throws(() => run("UPDATE tries SET n = n + 1 WHERE id = 't'")); assert.equal(one<{ n: number }>("SELECT n FROM tries WHERE id = 't'")!.n, 1)
  await lose('n = n + 5'); assert.throws(() => atomic(() => { run("UPDATE tries SET n = 50 WHERE id = 't'"); run("UPDATE tries SET n = n + 5 WHERE id = 't'") })); assert.equal(one<{ n: number }>("SELECT n FROM tries WHERE id = 't'")!.n, 1)
  atomic(() => run("UPDATE tries SET n = 9 WHERE id = 't'")); assert.equal(one<{ n: number }>("SELECT n FROM tries WHERE id = 't'")!.n, 9, 'and the next change works again')
  await lose('SELECT n FROM tries'); assert.equal(one<{ n: number }>("SELECT n FROM tries WHERE id = 't'")!.n, 9, 'reading is simply tried again')
})
