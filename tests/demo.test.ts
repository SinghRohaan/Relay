import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeSarvam, KEY } from './fake-sarvam.ts'
import type { State } from '../shared/api.ts'
import type { Turn } from '../server/calls.ts'
process.env.SIGNUPS = '1000'; process.env.DEMOS = '1000'; process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-'))
const { app } = await import('../server/app.ts'), { all, one } = await import('../server/db.ts'), { arjun, evening, hindi } = await import('../server/demo.ts'), { parseTime, hhmm, mins, nowIn } = await import('../server/times.ts'), { byName } = await import('../shared/exercises.ts')
const fake = await fakeSarvam(); process.env.SARVAM_BASE = fake.base
const T = Date.parse('2026-12-29T10:00:00Z') // 15:30 in India
mock.timers.enable({ apis: ['Date'], now: T })
beforeEach(() => { mock.timers.setTime(T); process.env.SARVAM_API_KEY = KEY; process.env.DEMOS = '1000'; fake.seen.length = fake.faults.length = 0 })
after(() => fake.close())

const go = (method: string, p: string, cookie = '', b?: unknown) => app.request('http://localhost/api' + p, { method, headers: { cookie, 'content-type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) })
async function guest() {
  const r = await go('POST', '/demo', '', { tz: 'Asia/Kolkata' }); assert.equal(r.status, 200); const cookie = r.headers.get('set-cookie')!.split(';')[0]
  const post = async <T = { waiting: boolean }>(p: string, b: unknown = {}) => { const x = await go('POST', p, cookie, b), j = await x.json(); assert.equal(x.status, 200, JSON.stringify(j)); return j as T }
  return { cookie, post, state: async () => await (await go('GET', '/state', cookie)).json() as State, later: (ms: number) => mock.timers.setTime(Date.now() + ms) }
}
type Guest = Awaited<ReturnType<typeof guest>>
const tap = (g: Guest, t: Turn, choice: string) => g.post<Turn>(`/calls/${t.call}/turn`, { n: t.n, choice })
/** Asks everyone for 7 pm, the way the phone call does. */
async function ask(g: Guest) { let t = await g.post<Turn>('/calls', { kind: 'checkin' }); t = await tap(g, t, 'yes'); t = await tap(g, t, 't:19:00'); t = await tap(g, t, 'all'); assert.ok(t.over); return t }
const arjunIn = (s: State) => s.meet!.people.find(p => p.name === 'Arjun')!
/** Lets Arjun's phone ring, lets him pick up and say something. */
async function wait(g: Guest) { const seen: string[] = []; for (let i = 0; i < 12; i++) { g.later(2000); const { waiting } = await g.post('/demo/friend'); seen.push(arjunIn(await g.state()).answer); if (!waiting) break } return [...new Set(seen)] }

test('a guest finds a day already going, and Relay rings', async () => {
  const g = await guest(), s = await g.state(); assert.ok(s.demo); assert.ok(s.me.profile); assert.deepEqual(s.friends.map(f => [f.name, f.trainedToday]), [['Arjun', false], ['Meera', true]])
  assert.equal(s.ring?.kind, 'checkin'); assert.equal(s.ring?.line, 'Meera already trained today. Are you going?'); assert.equal(s.nudges[0].text, "Meera just trained. It's your turn."); assert.equal(s.feed.length, 2)
  for (const w of s.feed) for (const l of w.lifts) assert.ok(byName(l.name), l.name)
})
test('the whole loop alone: Arjun rings, answers in Hindi, Relay calls back, deal', async () => {
  const g = await guest(); fake.means('ऑफिस में फँसा हूँ, साढ़े सात तक पहुँच जाऊँगा', 'I am stuck in the office, I will reach by 7:30'); await ask(g)
  assert.deepEqual((await g.state()).meet!.people.map(p => [p.name, p.answer]).sort(), [['Arjun', 'asking'], ['Meera', 'out']])
  assert.deepEqual(await wait(g), ['asking', 'ringing', 'talking', 'counter'].slice(1))
  const s = await g.state(), a = arjunIn(s); assert.deepEqual([a.time, a.note], ['19:30', { text: 'I am stuck in the office, I will reach by 7:30', said: 'ऑफिस में फँसा हूँ, साढ़े सात तक पहुँच जाऊँगा' }])
  assert.deepEqual([s.ring?.kind, s.ring?.from], ['counter', 'Arjun']); assert.equal(fake.seen.filter(x => x.path === '/translate').length, 1)
  let t = await g.post<Turn>('/calls', { kind: 'counter', meet: s.meet!.id }); assert.match(t.text, /They said: I am stuck in the office/); t = await tap(g, t, 'yes'); assert.equal(t.text, 'Deal. 7:30, with Arjun.'); assert.equal((await g.state()).meet!.status, 'deal')
  assert.deepEqual(await g.post('/demo/friend'), { waiting: false })
})
/** Lets him answer a second time. The dodge is old news by then: he keeps his message, which is how the page knows, and Prism isn't asked again. */
async function dodging(g: Guest) { const n = fake.seen.length; let all = true; for (let i = 0; i < 12; i++) { g.later(2000); const { waiting } = await g.post('/demo/friend'), a = arjunIn(await g.state()); if (a.answer === 'talking') all &&= !!a.dodge && !!a.note; if (!waiting) break } return all && !fake.seen.slice(n).some(x => x.path === '/v2/systemone') }
test('turning his time down brings him along at yours', async () => {
  const g = await guest(); fake.label('हाँ हाँ, देखते हैं', { dodging: 0.894 }); await ask(g); await wait(g); const s = await g.state(); await tap(g, await g.post<Turn>('/calls', { kind: 'counter', meet: s.meet!.id }), 'keep')
  assert.ok(await dodging(g)); const now = await g.state(); assert.deepEqual([now.meet!.status, now.meet!.time, arjunIn(now).answer], ['deal', '19:00', 'yes'])
})
test('without a key, or when the translation fails, his own words arrive', async () => {
  for (const off of [true, false]) { const g = await guest(); if (off) process.env.SARVAM_API_KEY = ''; else { process.env.SARVAM_API_KEY = KEY; fake.faults.push({ path: '/translate', status: 400 }) }
    await ask(g); await wait(g); assert.deepEqual(arjunIn(await g.state()).note, { text: 'ऑफिस में फँसा हूँ, साढ़े सात तक पहुँच जाऊँगा', said: null }) }
})
test('every time he can name is heard as that time', () => {
  for (let m = 0; m < 1410; m += 5) { const t = hhmm(m), a = arjun({ asked: ['x'], counters: 0 }, t, { at: 0, min: 0 }); assert.equal(a.time, hhmm(m + 30), `${t}: ${a.text}`) }
  assert.equal(arjun({ asked: ['x'], counters: 0 }, '23:40', { at: 0, min: 0 }).time, null); assert.equal(hhmm(parseTime(hindi('13:30'), mins('13:00'))!.at), '13:30')
})
test('only guests get a made-up friend, and nobody can sign in as one', async () => {
  const r = await go('POST', '/register', '', { name: 'Real', username: 'demo.me', password: 'long enough 1' }), real = r.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await go('POST', '/register', '', { name: 'X', username: 'demo:x', password: 'long enough 1' })).status, 400)
  for (const p of ['/demo/friend', '/demo/end']) { assert.equal((await go('POST', p, real, {})).status, 404); assert.equal((await go('POST', p, '', {})).status, 401) }
  assert.equal((await (await go('GET', '/state', real)).json() as State).demo, false)
  const g = await guest(), name = (await g.state()).me.username; for (const password of ['', '00', '00'.repeat(32)]) assert.equal((await go('POST', '/login', '', { username: name, password })).status, 401)
})
test('a guest cannot tie real people to an account that disappears', async () => {
  const g = await guest(); for (const p of ['/invites', '/friends']) assert.equal((await go('POST', p, g.cookie, { code: 'x' })).status, 403)
})
test('Arjun is translated into the language the guest picked', async () => {
  const g = await guest(), s = await g.state(); assert.equal((await go('PUT', '/profile', g.cookie, { ...s.me.profile, lang: 'ta-IN' })).status, 200); await ask(g); await wait(g)
  assert.equal(fake.seen.find(x => x.path === '/translate')?.fields.target_language_code, 'ta-IN')
})
test('leaving takes the guest and both friends along, and nobody else', async () => {
  const a = await guest(), b = await guest(), n = () => all('SELECT id FROM users').length, before = n(); await ask(a)
  await a.post('/demo/end'); assert.equal(n(), before - 3); assert.equal((await go('GET', '/state', a.cookie)).status, 401); assert.equal((await b.state()).friends.length, 2)
})
test('demos are gone after a day, real accounts stay', async () => {
  const g = await guest(); mock.timers.setTime(T + 25 * 3600_000); await guest(); assert.equal((await go('GET', '/state', g.cookie)).status, 401); assert.ok(one("SELECT 1 FROM users WHERE username = 'demo.me'")); assert.equal(all("SELECT 1 FROM users WHERE substr(username, 1, 5) = 'demo:'").length, 3)
})
test('first he dodges, Prism scores it live, and Relay asks again', async () => {
  const g = await guest(); fake.label('हाँ हाँ, देखते हैं', { dodging: 0.894 }); await ask(g); const met = []
  for (let i = 0; i < 20; i++) { g.later(1000); const { waiting } = await g.post('/demo/friend'), a = arjunIn(await g.state()); met.push(a.dodge ? `${a.answer} ${a.dodge.score}` : a.answer); if (!waiting) break }
  assert.deepEqual([...new Set(met)], ['asking', 'ringing', 'talking', 'talking 89', 'counter 89'].slice(met[0] === 'asking' ? 0 : 1)); assert.ok(met.filter(x => x === 'talking 89').length >= 4, 'long enough to read')
  const sent = fake.seen.filter(x => x.path === '/v2/systemone'); assert.equal(sent.length, 1); assert.match(String((sent[0].fields as { state: string }).state), /देखते हैं/); assert.equal(arjunIn(await g.state()).time, '19:30')
})
test('no score, no dodge: nothing is made up when Prism is down or unsure', async () => {
  const g = await guest(); fake.label('हाँ हाँ, देखते हैं', { dodging: 0.894 }); fake.faults.push({ path: '/v2/systemone', status: 400 }); await ask(g); await wait(g); const a = arjunIn(await g.state()); assert.deepEqual([a.answer, a.dodge], ['counter', undefined])
  const h = await guest(); fake.label('हाँ हाँ, देखते हैं', { dodging: 0.2 }); await ask(h); await wait(h); assert.equal(arjunIn(await h.state()).dodge, undefined)
})
test('a demo rings and works at any hour, on an early evening clock when it is late', async () => {
  for (const at of ['15:01', '17:45', '18:25', '18:45', '20:30', '23:00']) { // 8:31 pm, 11:15 pm, 11:55 pm, 12:15 am, 2 am and 4:30 am in India
    mock.timers.setTime(Date.parse(`2026-12-29T${at}:00Z`)); const g = await guest(), s = await g.state(); assert.equal(s.ring?.kind, 'checkin', at); assert.equal(s.tz === null, at === '20:30' || at === '23:00', at)
    assert.equal((await (await app.request('http://localhost/api/state', { headers: { cookie: g.cookie, 'x-tz': 'Asia/Kolkata' } })).json() as State).tz, s.tz, 'the browser does not undo it')
    await ask(g); await wait(g); assert.deepEqual([arjunIn(await g.state()).answer, arjunIn(await g.state()).time], ['counter', '19:30'], at)
  }
  for (let h = 0; h < 48; h++) for (const tz of ['Asia/Kolkata', 'Europe/London', 'America/New_York', 'Asia/Tokyo']) { const at = T + h * 1800_000, local = nowIn(tz, at), m = nowIn(evening(tz, at), at); assert.ok(local >= 60 && local < 1230 ? m === local : m >= 990 && m < 1050, `${tz} ${local} ${m}`) }
})
test('one address cannot start demos without end', async () => {
  process.env.DEMOS = '2'; const seen = []; for (let i = 0; i < 40; i++) seen.push((await go('POST', '/demo', '', {})).status); assert.equal(seen.at(-1), 429)
})
