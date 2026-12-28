import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
type Live = { trainedToday: boolean; friends: { name: string; trainedToday: boolean }[]; plan: { title: string; time: string; with: string[] } | null }
type S = { day: string; n: number; said: string[]; next: number }
const { talk, step, options, LINES } = createRequire(import.meta.url)('../desktop/talk.cjs') as { talk: (s: S | null, o: { now: Date; chatty: string; blocked?: boolean; live?: Live | null; tone?: string; rand?: () => number }) => [S, string | null]; step: (c: string, by: number) => string; options: (l: Live | null, tone: string) => { id: string; text: string }[]; LINES: Record<string, string[][]> }
const T0 = new Date(2026, 11, 26, 8, 0).getTime()
/** Twelve hours, looked at every 30 seconds like the real app. */
const day = (chatty: string, blocked: (min: number) => boolean = () => false) => { let s: S | null = null; const out: [number, string][] = []; for (let i = 0; i < 1440; i++) { const [n, line] = talk(s, { now: new Date(T0 + i * 30000), chatty, blocked: blocked(i / 2) }); s = n; if (line) out.push([i / 2, line]) } return out }

test('some: 25 to 40 minutes apart, at most 8 a day, nothing twice', () => { for (let k = 0; k < 30; k++) { const r = day('some'); assert.ok(r.length >= 7 && r.length <= 8, String(r.length)); r.forEach(([m], i) => { const gap = m - (r[i - 1]?.[0] ?? 0); assert.ok(gap >= 25 && gap <= 41, String(gap)) }); assert.equal(new Set(r.map(x => x[1])).size, r.length) } })
test('lots talks more but still stops, quiet never talks', () => { const n = day('lots').length; assert.ok(n > 9 && n <= 20, String(n)); assert.equal(day('quiet').length, 0) })
test('nothing while blocked, and no pile of lines afterwards', () => { const r = day('some', m => m < 300); assert.ok(r.every(([m]) => m >= 300)); assert.ok(r[0][0] < 317); r.slice(1).forEach(([m], i) => assert.ok(m - r[i][0] >= 25)) })
test('says only what is true, with real names', () => {
  const live: Live = { trainedToday: false, friends: [{ name: 'Arjun Mehta', trainedToday: true }, { name: 'Priya', trainedToday: false }], plan: { title: 'Chest and back', time: '19:15', with: [] } }
  const text = (l: Live | null) => options(l, 'savage').map(o => o.text).join('\n')
  assert.match(text(live), /Arjun trained\. You're standing next to a chair\./); assert.doesNotMatch(text(live), /Priya|Mehta|Everyone/); assert.match(text(live), /Chest and back at 7:15/)
  assert.doesNotMatch(text({ ...live, trainedToday: true }), /standing next to|7:15/); assert.doesNotMatch(text(null), /Arjun|7:15|You trained/)
  assert.match(text({ ...live, friends: live.friends.map(f => ({ ...f, trainedToday: true })) }), /Everyone trained/)
})
test('every line has three tones, fits the bubble, and leaves bodies alone', () => { for (const l of Object.values(LINES).flat()) { assert.equal(l.length, 3); for (const t of l) { assert.ok(t.length <= 64, t); assert.doesNotMatch(t, /\b(fat|weight|belly|skinny|thin|slim|calorie|lazy|ugly|bmi)\b|—|·/i, t) } } })
test('talk less and talk more move one step', () => { assert.equal(step('some', -1), 'quiet'); assert.equal(step('quiet', -1), 'quiet'); assert.equal(step('some', 1), 'lots'); assert.equal(step('lots', 1), 'lots') })
