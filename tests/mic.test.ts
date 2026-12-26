import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Listener, shrink, toWav } from '../web/src/mic.ts'
/** Feeds loudness, 20 ms a step, and returns what it decided and when, in seconds. */
const feed = (l: Listener, ...parts: [seconds: number, rms: number | (() => number)][]) => { const out: string[] = []; let n = 0; for (const [s, r] of parts) for (let i = 0; i < Math.round(s * 50); i++) { n++; const x = l.feed(typeof r === 'number' ? r : r()); if (x) out.push(`${x} ${(n / 50).toFixed(1)}`) } return out }
let seed = 3, beat = 0; const talk = (x: number) => () => ++beat % 12 < 9 ? near(x)() : x * 0.1 // syllables with small gaps
const near = (x: number) => () => x * (0.7 + 0.6 * ((seed = seed * 48271 % 2147483647) / 2147483647))

test('a sentence in a quiet room', () => assert.deepEqual(feed(new Listener(), [1, 0.002], [1.5, near(0.08)], [1, 0.002]), ['start 1.1', 'end 3.3']))
test('a pause to think does not end the turn', () => assert.deepEqual(feed(new Listener(), [1, 0.002], [0.6, 0.08], [0.6, 0.002], [0.8, 0.08], [1, 0.002]).length, 2))
test('a noisy gym', () => { const l = new Listener(); assert.deepEqual(feed(l, [2, near(0.02)]).filter(x => x.startsWith('end')), []); assert.ok(l.feed(0.02) === null); const m = new Listener(); feed(m, [3, near(0.02)]); assert.deepEqual(feed(m, [1.5, talk(0.15)], [1.2, near(0.02)]).map(x => x.split(' ')[0]), ['start', 'end']) })
test('a door slam is not a sentence', () => assert.deepEqual(feed(new Listener(), [1, 0.002], [0.1, 0.3], [1, 0.002]).map(x => x.split(' ')[0]), ['start', 'false']))
test('nobody says anything', () => assert.deepEqual(feed(new Listener(), [9, 0.002]).slice(0, 1), ['nothing 8.0']))
test('someone who never stops is cut at 12 seconds', () => assert.deepEqual(feed(new Listener(), [0.5, 0.002], [12.2, talk(0.1)]).map(x => x.split(' ')[0]).slice(0, 2), ['start', 'end']))
test("Relay's own voice does not interrupt it, a person does", () => { const l = new Listener(true); assert.deepEqual(feed(l, [3, near(0.03)]), []); assert.equal(feed(l, [0.5, near(0.2)])[0]?.split(' ')[0], 'start'); const m = new Listener(true); feed(m, [2, near(0.03)]); m.calm(); assert.deepEqual(feed(m, [0.4, 0.002], [1, near(0.06)], [1, 0.002]).map(x => x.split(' ')[0]), ['start', 'end']) })
test('sound is brought down to 16 kHz and wrapped as WAV', () => {
  for (const rate of [48000, 44100, 16000]) { const s = shrink(rate); let n = 0; for (let i = 0; i < 100; i++) n += s(new Float32Array(rate / 100)).length; assert.ok(Math.abs(n - 16000) < 3, `${rate}: ${n}`) }
  const w = Buffer.from(toWav(new Float32Array([0, 1, -1, 2]))); assert.equal(w.length, 52); assert.equal(w.readUInt32LE(24), 16000); assert.equal(w.readUInt32LE(40), 8); assert.deepEqual([w.readInt16LE(46), w.readInt16LE(48), w.readInt16LE(50)], [32767, -32767, 32767])
})
