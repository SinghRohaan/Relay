import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { LANGS, line } from '../server/lines.ts'
import { hear, SarvamError, speak, translate, understand, weigh, weighNote } from '../server/sarvam.ts'
import { fakeSarvam, KEY, tone } from './fake-sarvam.ts'
const fake = await fakeSarvam(); process.env.SARVAM_BASE = fake.base
after(() => fake.close()); beforeEach(() => { process.env.SARVAM_API_KEY = KEY; fake.seen.length = fake.faults.length = 0 })
const sound = () => new Uint8Array(tone(1)), Q = { question: 'A friend is training at 7:00. Are you coming?', time: '19:00', now: '18:00' }
const fails = (p: Promise<unknown>, kind: string) => assert.rejects(p, (e: unknown) => { assert.ok(e instanceof SarvamError, String(e)); assert.equal(e.kind, kind); assert.ok(!e.message.includes(KEY)); return true })

test('hearing', async () => {
  fake.say({ text: 'साढ़े सात', lang: 'hi-IN', sure: 0.9 }); assert.deepEqual(await hear(sound(), ['Arjun']), { text: 'साढ़े सात', lang: 'hi-IN', sure: 0.9 })
  assert.deepEqual({ ...fake.seen[0].fields, loud: 0 }, { model: 'saaras:v4', mode: 'transcribe', language_code: 'unknown', keyterms: '["Arjun"]', loud: 0 })
  assert.deepEqual(await hear(new Uint8Array(tone(0.3).fill(0, 44))), { text: '', lang: null, sure: 0 })
  fake.say({ text: 'x', lang: 'ur-IN' }); assert.equal((await hear(sound())).lang, null) // a language Relay can't answer in
  await fails(hear(new Uint8Array(tone(31))), 'bad'); await fails(hear(new Uint8Array(200)), 'bad')
})
test('understanding', async () => {
  fake.label('Saade saat kar le', { intent: 'time', time: '19:30', language: 'hi-IN', acknowledgement: 'समझ गए!', english: 'Make it 7:30.' })
  assert.deepEqual(await understand('Saade saat kar le', Q), { intent: 'time', time: '19:30', lang: 'hi-IN', ack: 'समझ गए', en: 'Make it 7:30.' })
  const f = fake.seen[0].fields; assert.equal(f.model, 'sarvam-105b'); assert.equal(f.reasoning_effort, null); assert.ok(!JSON.stringify(f).match(/weight|height|bmi/i))
})
test("the model's answer is checked", async () => {
  fake.label('a', { intent: 'yes', time: '25:99', language: 'xx', acknowledgement: 'She weighs 61 kilos', english: 'x'.repeat(999) })
  const m = await understand('a', Q); assert.deepEqual([m.time, m.lang, m.ack, m.en.length], [null, null, '', 200])
  for (const ack of ['Visit evil.example/now', 'Shall we go?', 'One two three four five six seven', '<b>hi</b>', 'see you at ७']) { fake.label('b', { intent: 'yes', acknowledgement: ack }); assert.equal((await understand('b', Q)).ack, '', ack) }
  for (const bad of ['not json', '[]', 'null', '{"intent":"buy"}', '']) { fake.label('c', bad); await fails(understand('c', Q), 'bad') }
})
test('speaking, and paying once for the same line', async () => {
  const a = speak('Deal. 7:30.', 'en-IN'), b = speak('Deal. 7:30.', 'en-IN'); assert.ok(a.fresh && !b.fresh)
  assert.equal(Buffer.from(await a.audio).toString('latin1', 0, 4), 'RIFF'); await b.audio; await speak('Deal. 7:30.', 'en-IN').audio; assert.equal(fake.seen.length, 1)
  assert.deepEqual(fake.seen[0].fields, { text: 'Deal. 7:30.', language_code: 'en-IN', model: 'bulbul:v4-flash', speaker: 'aparna_en_companion', speech_sample_rate: 24000, output_audio_codec: 'wav', enable_preprocessing: true })
  await speak('சரி', 'ta-IN').audio; assert.equal(fake.seen[1].fields.speaker, 'nila_ta_customer')
})
test('a voice that no longer exists falls back to the default one', async () => { fake.faults.push({ path: '/text-to-speech', status: 400, code: 'invalid_request_error' }); await speak('fallback', 'en-IN').audio; assert.equal(fake.seen.at(-1)!.fields.speaker, undefined) })
test('errors and one retry', async () => {
  for (const status of [429, 500, 502, 503]) { fake.faults.push({ path: '/speech-to-text', status, code: 'x', retryAfter: '0.05' }); fake.say({ text: 'ok', lang: 'en-IN' }); assert.equal((await hear(sound())).text, 'ok') }
  fake.faults.push({ path: '/speech-to-text', status: 503, retryAfter: '0.05' }, { path: '/speech-to-text', status: 503 }); fake.seen.length = 0; await fails(hear(sound()), 'busy'); assert.equal(fake.seen.length, 2)
  for (const [status, code, kind] of [[402, 'insufficient_quota_error', 'credits'], [403, 'invalid_api_key_error', 'key'], [400, 'invalid_request_error', 'bad'], [422, 'unprocessable_entity_error', 'bad'], [429, 'seat_budget_exhausted_error', 'busy']] as const) { fake.seen.length = 0; fake.faults.push({ path: '/speech-to-text', status, code }); await fails(hear(sound()), kind); assert.equal(fake.seen.length, 1, code) }
  fake.faults.push({ path: '/text-to-speech', status: 402 }); await fails(speak('broke', 'en-IN').audio, 'credits'); await speak('broke', 'en-IN').audio // a failure isn't remembered
  fake.faults.push({ path: '/speech-to-text', raw: '<html>' }); await fails(hear(sound()), 'bad'); fake.faults.push({ path: '/text-to-speech', raw: '{"audios":[]}' }); await fails(speak('empty', 'en-IN').audio, 'bad')
})
test('no key, a wrong key, nobody there, too slow', async () => {
  process.env.SARVAM_API_KEY = ''; await fails(hear(sound()), 'key'); assert.equal(fake.seen.length, 0); process.env.SARVAM_API_KEY = 'wrong'; await fails(hear(sound()), 'key')
  process.env.SARVAM_API_KEY = KEY; process.env.SARVAM_BASE = 'http://127.0.0.1:9'; await fails(hear(sound()), 'offline'); process.env.SARVAM_BASE = fake.base
  fake.faults.push({ path: '/v2/chat/completions', wait: 5000 }, { path: '/v2/chat/completions', wait: 5000 }); const t = Date.now(); await fails(understand('slow', Q), 'slow'); assert.ok(Date.now() - t < 9500)
})
test('an open model steps in when 105B is busy', async () => {
  fake.label('pakka', { intent: 'yes', language: 'hi-IN' }); fake.seen.length = 0; fake.faults.push({ path: '/v2/chat/completions', status: 503, retryAfter: '0.05' }, { path: '/v2/chat/completions', status: 503 })
  assert.equal((await understand('pakka', Q)).intent, 'yes'); assert.deepEqual(fake.seen.map(x => x.fields.model ?? 'fault'), ['fault', 'fault', 'gemma4'])
  fake.seen.length = 0; fake.faults.push({ path: '/v2/chat/completions', status: 402, code: 'insufficient_quota_error' }); await fails(understand('pakka', Q), 'credits'); assert.equal(fake.seen.length, 1) // no credits is no credits for both
})
test('how sure a yes is', async () => {
  fake.seen.length = 0; fake.label('dekhte hain', { dodging: 0.9, danger: 0.01 }); assert.deepEqual(await weigh('dekhte hain', 'Are you coming?'), { dodging: 0.9, danger: 0.01 }); const f = fake.seen[0].fields as { model: string; state: string; questions: Record<string, { type: string }> }
  assert.equal(f.model, 'sarvam-prism'); assert.deepEqual(JSON.parse(f.state), { question: 'Are you coming?', reply: 'dekhte hain' }); assert.deepEqual(Object.keys(f.questions), ['dodging', 'danger']); assert.equal((await weighNote('kuch nahi')).none, 0.03)
  for (const raw of ['{}', '{"answers":{"dodging":{"noul":2},"danger":{"noul":0}}}', '{"answers":{"dodging":{"noul":"yes"}}}', 'nope']) { fake.faults.push({ path: '/v2/systemone', raw }); await fails(weigh('yes', 'Coming?'), 'bad') }
})
test('a message in another language', async () => {
  fake.seen.length = 0; fake.means('पानी ले आना', ' Bring  water '); assert.equal(await translate('पानी ले आना', 'hi-IN', 'en-IN'), 'Bring water'); assert.equal(fake.seen[0].fields.mode, 'modern-colloquial'); await translate('paani le aana', null, 'en-IN'); assert.equal(fake.seen[1].fields.source_language_code, 'auto')
  assert.equal(await translate('same', 'en-IN', 'en-IN'), 'same'); assert.equal(fake.seen.length, 2); fake.faults.push({ path: '/translate', raw: '{"translated_text":""}' }); await fails(translate('x', 'hi-IN', 'en-IN'), 'bad')
})
test('every line exists in every language with its blanks filled', () => {
  const keys = ['hi', 'hiFriend', 'when', 'push', 'rest', 'confirm', 'again', 'ask', 'askWho', 'calling', 'alone', 'nobody', 'invite', 'inviteAgain', 'check', 'deal', 'join', 'out', 'counter', 'move', 'kept', 'waiting', 'retry', 'tap', 'past', 'plan', 'good', 'off', 'changed', 'bye', 'safety', 'firm', 'note', 'go', 'passed', 'counterNote'] as const
  const need: Record<string, string[]> = { invite: ['Meera', 'Arjun', '7:30', 'chest and back', 'AI', 'Relay'], inviteAgain: ['AI', '7:30'], counter: ['Arjun', '7:30'], counterNote: ['Arjun', '7:30', 'Bring water'], firm: ['7:30'], join: ['7:00', '7:30'], safety: ['112'], deal: ['7:30', 'Dev', 'Priya'], nobody: ['chest and back'], confirm: ['7:30'], calling: ['Dev', 'Priya'] }
  for (const l of LANGS) for (const tone of ['straight', 'friendly', 'savage'] as const) for (const k of keys) {
    const s = line(k, l, { me: 'Meera', who: 'Arjun', names: ['Dev', 'Priya'], title: 'Chest and back', t: '19:30', start: '19:00', say: 'Bring water!' }, tone)
    assert.ok(s && !/[{}]|undefined/.test(s), `${l} ${k}: ${s}`); assert.ok(s.length < 200, s); for (const x of need[k] ?? []) assert.ok(s.includes(x), `${l} ${k} is missing ${x}: ${s}`)
  }
  assert.equal(line('confirm', 'en-IN', { t: '19:30' }), '7:30 in the evening. Is that right?'); assert.equal(line('confirm', 'hi-IN', { t: '07:15' }), 'सुबह 7:15 बजे। सही है?')
})
