import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeSarvam, KEY, tone } from './fake-sarvam.ts'
process.env.SIGNUPS = '1000'; process.env.RELAY_DATA = mkdtempSync(join(tmpdir(), 'relay-log-'))
const fake = await fakeSarvam(); process.env.SARVAM_BASE = fake.base
const { app } = await import('../server/app.ts'), { DAILY } = await import('../server/log.ts'), { run, one } = await import('../server/db.ts')
after(() => fake.close()); beforeEach(() => { process.env.SARVAM_API_KEY = KEY; fake.seen.length = fake.faults.length = 0; run('DELETE FROM wrote') })

let n = 0
async function person(ip = `10.0.0.${n + 1}`) {
  const r = await app.request('http://localhost/api/register', { method: 'POST', body: JSON.stringify({ name: 'Asha', username: `logger${++n}`, password: 'long enough 1', tz: 'Asia/Kolkata' }) }), cookie = r.headers.get('set-cookie')!.split(';')[0]
  const send = async (path: string, f?: FormData | string) => { const x = await app.request('http://localhost/api' + path, { method: 'POST', headers: { cookie, 'x-forwarded-for': ip }, body: f }); return { status: x.status, body: await x.json() as Record<string, any> } }
  return { say: (seconds = 2, here: unknown = ['Dumbbell Bench Press']) => { const f = new FormData(); f.set('audio', new Blob([new Uint8Array(tone(seconds))], { type: 'audio/wav' }), 'a.wav'); f.set('here', typeof here === 'string' ? here : JSON.stringify(here)); return send('/sets/say', f) },
    photo: (bytes = jpeg()) => { const f = new FormData(); f.set('photo', new Blob([bytes]), 'p.jpg'); return send('/plans/photo', f) }, send }
}
const jpeg = () => { const b = new Uint8Array(900); b.set([0xff, 0xd8, 0xff]); return b }
const SETS = { sets: [{ exercise: 'bench press', weight: 20, unit: 'kg', reps: 10 }, { exercise: '', weight: null, unit: 'kg', reps: 8 }] }

test('spoken sets come back checked, and nothing is saved', async () => {
  const p = await person(); fake.note({ transcript: 'Bench press 20 kg, 10, 8', output: SETS }); const { status, body } = await p.say()
  assert.equal(status, 200); assert.deepEqual(body, { heard: 'Bench press 20 kg, 10, 8', sets: [{ name: 'Dumbbell Bench Press', kg: 20, reps: 10 }, { name: null, kg: null, reps: 8 }] })
  const f = fake.seen[0].fields as Record<string, string>, v = JSON.parse(f.vocabulary) as { word: string }[]; assert.equal(f.mode, 'codemix'); assert.equal(v[0].word, 'Dumbbell Bench Press'); assert.equal(new Set(v.map(x => x.word)).size, v.length); assert.equal(one<{ n: number }>('SELECT COUNT(*) n FROM workouts')!.n, 0)
  fake.note({ transcript: 'Bench 20 kg, 10, 8', output: '```json\n' + JSON.stringify(SETS) + '\n```' }); assert.equal((await p.say(2, 'not json')).body.sets[0].name, 'Barbell Bench Press')
})
test('a number that was not said is refused, with what was heard', async () => {
  const p = await person(); fake.note({ transcript: 'Bench press 20 kg, 10', output: SETS }); let r = await p.say(); assert.equal(r.status, 422); assert.match(r.body.error, /Bench press 20 kg, 10.*not sure of the numbers/)
  for (const output of ['nonsense', { sets: [{ reps: '8' }] }, []]) { fake.note({ transcript: 'bench 8', output }); assert.equal((await p.say()).status, 422) }
  fake.note({ transcript: 'my arms are dead', output: { sets: [] } }); r = await p.say(); assert.equal(r.status, 422); assert.match(r.body.error, /Tell me the reps/); r = await p.say(); assert.match(r.body.error, /didn't hear/)
})
test('a photo becomes a plan', async () => {
  const p = await person(); fake.plan({ result: { title: 'Push day', exercises: [{ name: 'Bench press', sets: 4, reps: 8, weight_kg: 60 }, { name: 'side raises', sets: 3, reps: 15, weight_kg: null }] }, annotations: { exercises: [{ name: { confidence: 1 }, reps: { confidence: 0.4 } }, { name: { confidence: 1 }, weight_kg: { confidence: 0 } }] } })
  const r = await p.photo(); assert.equal(r.status, 200); assert.deepEqual(r.body, { title: 'Push day', lifts: [{ name: 'Barbell Bench Press', sets: 4, reps: 8, kg: 60, check: true }, { name: 'Side Lateral Raise', sets: 3, reps: 15, kg: null, check: false }] })
  assert.deepEqual(fake.seen.map(x => x.path.split('/').at(-1)), ['extract', 'status', 'status', 'results']); assert.equal(fake.seen[0].fields.type, 'image/jpeg')
  assert.equal((await p.photo()).status, 422); fake.plan({ result: null, status: 'failed' }); const bad = await p.photo(); assert.equal(bad.status, 503); assert.match(bad.body.error, /closer, sharper/)
})
test('odd uploads never reach Sarvam', async () => {
  const p = await person(); for (const s of [0.1, 29]) assert.equal((await p.say(s)).status, 400); assert.equal((await p.send('/sets/say', '{}')).status, 400); assert.equal((await p.send('/sets/say')).status, 400)
  for (const b of [new Uint8Array(900), jpeg().slice(0, 20), new TextEncoder().encode('%PDF-1.7' + ' '.repeat(900))]) assert.equal((await p.photo(b)).status, 400); assert.equal((await p.send('/plans/photo')).status, 400)
  assert.equal(fake.seen.length, 0); for (const x of ['/sets/say', '/plans/photo']) assert.equal((await app.request('http://localhost/api' + x, { method: 'POST' })).status, 401)
  process.env.SARVAM_API_KEY = ''; assert.equal((await p.say()).status, 503); assert.equal((await p.photo()).status, 503)
})
test('a daily limit for each person and for everyone', async () => {
  const p = await person(), q = await person(); for (let i = 0; i < DAILY.photo.mine; i++) { fake.plan({ result: { exercises: [{ name: 'squat' }] } }); if (!i) assert.equal((await p.photo()).status, 200); else run('INSERT INTO wrote SELECT * FROM wrote LIMIT 1') }
  assert.equal((await p.photo()).status, 429); fake.note({ transcript: '8', output: { sets: [{ reps: 8 }] } }); assert.equal((await p.say()).status, 200); fake.plan({ result: { exercises: [{ name: 'squat' }] } }); assert.equal((await q.photo()).status, 200)
  for (let i = 0; i < DAILY.photo.all; i++) run('INSERT INTO wrote VALUES (?,?,?)', Date.now(), 'someone', 'photo'); assert.equal((await q.photo()).status, 429); run('UPDATE wrote SET at = at - 86400001'); fake.plan({ result: { exercises: [{ name: 'squat' }] } }); assert.equal((await q.photo()).status, 200)
})
test('one address cannot use up the share by making accounts', async () => {
  let last = 200; for (let k = 0; k < 4 && last === 200; k++) { const p = await person('10.9.9.9'); for (let i = 0; i < 3 && last === 200; i++) { fake.plan({ result: { exercises: [{ name: 'squat' }] } }); last = (await p.photo()).status } } assert.equal(last, 429); assert.equal(one<{ n: number }>('SELECT COUNT(*) n FROM wrote')!.n, DAILY.photo.mine)
})
test('the sample plan is read once for everybody', async () => {
  const { readFileSync } = await import('node:fs'), sample = new Uint8Array(readFileSync('web/public/sample-plan.jpg')), p = await person(), q = await person(); fake.plan({ result: { title: 'Push day', exercises: [{ name: 'squat' }] } })
  const first = await p.photo(sample); assert.equal(first.status, 200); fake.seen.length = 0; assert.deepEqual((await q.photo(sample)).body, first.body); assert.equal(fake.seen.length, 0); assert.equal(one<{ n: number }>('SELECT COUNT(*) n FROM wrote')!.n, 1)
})
test('trouble at Sarvam is told plainly', async () => {
  const p = await person(); fake.faults.push({ path: '/v2/dictate', status: 402 }); let r = await p.say(); assert.equal(r.status, 503); assert.match(r.body.error, /type it instead/); assert.ok(!JSON.stringify(r.body).includes(KEY))
  fake.faults.push({ path: '/v2/dictate', raw: '<html>' }); r = await p.say(); assert.match(r.body.error, /couldn't write that down/); fake.faults.push({ path: '/doc-ai/v1/job/extract', status: 429, retryAfter: '0.05' }, { path: '/doc-ai/v1/job/extract', status: 429 }); r = await p.photo(); assert.match(r.body.error, /too long/)
})
