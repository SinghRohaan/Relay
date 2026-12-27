// A host like Vercel may run several copies of Relay at once. Three real servers on one database, all busy at the same moment: nobody's answer may get lost.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
process.env.SIGNUPS = '1000'; process.env.SARVAM_API_KEY = ''
await import('./fake-turso.ts')
const PORTS = [5311, 5312, 5313], kids = PORTS.map(p => spawn(process.execPath, ['--no-warnings', 'server/index.ts'], { env: { ...process.env, PORT: String(p), NODE_TEST_CONTEXT: '' }, stdio: 'ignore', windowsHide: true })); after(() => { for (const k of kids) k.kill() })
type Any = Record<string, any>
const go = async (n: number, method: string, path: string, cookie = '', body?: unknown) => { const r = await fetch(`http://127.0.0.1:${PORTS[n % 3]}/api${path}`, { method, headers: { 'content-type': 'application/json', cookie, 'x-forwarded-for': '10.1.1.1' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => null) as Any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' } }
for (const [i] of PORTS.entries()) for (let k = 0; ; k++) { if (await go(i, 'GET', '/health').then(r => r.status === 200, () => false)) break; if (k > 80) throw new Error('a server did not start'); await new Promise(ok => setTimeout(ok, 100)) }

const people = await Promise.all(['host', 'ana', 'ben', 'cam', 'dee', 'eli'].map((u, i) => go(i, 'POST', '/register', '', { name: u, username: u, password: 'only a test 1', tz: 'Etc/GMT' }).then(r => r.cookie)))
const [host, ...friends] = people, { code } = (await go(0, 'POST', '/invites', host, {})).j
await Promise.all(friends.map((f, i) => go(i, 'POST', '/friends', f, { code })))
const state = async (c: string, n = 0) => (await go(n, 'GET', '/state', c)).j

test('friends made at the same moment are all kept', async () => assert.equal((await state(host)).friends.length, 5))
test('likes and comments that arrive together all count', async () => {
  const { id } = (await go(0, 'POST', '/workouts', host, { title: 'Push', mins: 30, shared: true, lifts: [{ name: 'Bench', sets: [{ kg: 60, reps: 8 }] }] })).j
  const all = await Promise.all(friends.flatMap((f, i) => [go(i, 'POST', `/workouts/${id}/like`, f, { on: true }), go(i + 1, 'POST', `/workouts/${id}/comments`, f, { text: 'nice ' + i })]))
  assert.deepEqual([...new Set(all.map(r => r.status))], [200])
  const w = (await state(host, 1)).mine[0]; assert.equal(w.likes.length, 5); assert.equal(w.comments.length, 5)
})
test('five friends answer one plan at once, while everyone is looking at it', async () => {
  const ids = (await state(host)).friends.map((f: Any) => f.id), late = new Date().getUTCHours() < 23 ? '23:50' : '23:59'
  const m = (await go(0, 'POST', '/meets', host, { title: 'Legs', from: late, to: late, friends: ids })).j; assert.equal(m.people.length, 5, JSON.stringify(m))
  const looking = people.flatMap((p, i) => [go(i, 'GET', '/state', p), go(i + 1, 'GET', '/state', p)])
  const said = await Promise.all(friends.map((f, i) => go(i, 'POST', `/meets/${m.id}/answer`, f, { answer: 'yes' }))); await Promise.all(looking)
  assert.deepEqual(said.map(r => r.status), [200, 200, 200, 200, 200])
  const now = (await state(host, 2)).meet; assert.deepEqual(now.people.map((p: Any) => p.answer), ['yes', 'yes', 'yes', 'yes', 'yes']); assert.equal(now.status, 'deal')
})
test('the same answer sent twice counts once', async () => {
  const c = (await go(0, 'POST', '/calls', friends[0], { kind: 'checkin' })).j, id = c.choices[0].id
  const two = await Promise.all([0, 1, 2].map(n => go(n, 'POST', `/calls/${c.call}/turn`, friends[0], { n: c.n, choice: id })))
  const ok = two.filter(r => r.status === 200); assert.ok(ok.length >= 1); for (const r of ok) assert.equal(r.j.n, c.n + 1); assert.ok(two.every(r => r.status === 200 || r.status === 409))
})
test('guesses add up across servers', async () => {
  const s = []; for (let i = 0; i < 12; i++) s.push((await go(i, 'POST', '/login', '', { username: 'host', password: 'wrong ' + i })).status)
  assert.deepEqual([s.slice(0, 10).every(x => x === 401), s[10], s[11]], [true, 429, 429])
})
test('two open pages on two servers hear one and the same call', async () => {
  const off = 12 - new Date().getUTCHours(), tz = off ? `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}` : 'Etc/GMT' // a place where it is noon, because Relay doesn't call at night
  const [me, pal] = await Promise.all(['fay', 'gus'].map((u, i) => go(i, 'POST', '/register', '', { name: u, username: u, password: 'only a test 1', tz }).then(r => r.cookie)))
  await go(0, 'POST', '/friends', pal, { code: (await go(0, 'POST', '/invites', me, {})).j.code }); assert.equal((await go(0, 'PATCH', '/settings', me, { push: 'call' })).status, 200)
  assert.equal((await go(1, 'POST', '/workouts', pal, { title: 'Push', mins: 30, shared: true, at: Date.now() - 5 * 60_000, lifts: [{ name: 'Bench', sets: [{ kg: 60, reps: 8 }] }] })).status, 200)
  const rings = (await Promise.all([0, 1, 2, 3, 4, 5].map(n => state(me, n)))).map(s => s.ring); assert.equal(rings[0]?.kind, 'checkin'); assert.equal(new Set(rings.map(r => r?.at)).size, 1, JSON.stringify(rings))
})
test('leaving takes everything along', async () => {
  assert.equal((await go(1, 'DELETE', '/me', friends[4], { password: 'only a test 1' })).status, 200)
  const s = await state(host, 2); assert.equal(s.friends.length, 4); assert.equal(s.mine[0].likes.length, 4)
})
