import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Friend, SetRow, Workout } from '../shared/api.ts'
import { byName, EXERCISES } from '../shared/exercises.ts'
import { ago, answer, CAN, fourWeeks, lastTrained, makePlan, next, showSets, weekday, weeksInARow, when } from '../shared/plan.ts'

const TODAY = '2026-12-25' // a Friday
const P = { goal: 'maintain', experience: 'some', kit: 'gym', hurts: [] as string[] } as const
const s = (kg: number, ...reps: number[]): SetRow[] => reps.map(r => ({ kg, reps: r }))
let n = 0
const did = (day: string, lifts: Record<string, SetRow[]>, title = 'Workout'): Workout => ({ id: 'w' + ++n, user: 'me', who: 'Asha', day, at: Date.parse(day) + 12 * 3600000, title, mins: 40, lifts: Object.entries(lifts).map(([name, sets]) => ({ name, sets })), shared: true, likes: [], comments: [], with: [] })
const names = (p: ReturnType<typeof makePlan>) => p.lifts.map(l => l.name)
const LOG = [did('2026-12-22', { 'Barbell Bench Press': s(60, 8, 8, 7), 'Lat Pulldown (Cable)': s(45, 10, 10, 9) }, 'Chest and back'), did('2026-12-19', { 'Leg Press': s(120, 12, 11, 10) }, 'Legs'), did('2026-12-20', { 'Dumbbell Shoulder Press': s(17.5, 10, 9, 8), 'Barbell Curl': s(20, 12, 12, 11) }, 'Shoulders')]

test('picks what was trained longest ago', () => {
  assert.deepEqual([...lastTrained(LOG)].map(x => x.join(' ')).sort(), ['Arms 2026-12-20', 'Back 2026-12-22', 'Chest 2026-12-22', 'Legs 2026-12-19', 'Shoulders 2026-12-20'])
  const p = makePlan(LOG, P, TODAY); assert.deepEqual(p.muscles, ['Legs', 'Shoulders', 'Core']); assert.equal(p.title, 'Legs and shoulders'); assert.equal(p.lifts.length, 5); assert.match(p.lifts[0].why, /Legs last trained on Saturday\./)
  const after = makePlan([...LOG, did('2026-12-24', { 'Leg Press': s(120, 12, 12, 12), 'Side Lateral Raise': s(7.5, 12, 12) })], P, TODAY); assert.equal(after.title, 'Back and chest')
})
test('nothing is invented for a lift nobody logged', () => {
  const p = makePlan([], P, TODAY); assert.ok(p.lifts.length >= 4)
  for (const l of p.lifts) { assert.ok(l.sets.every(x => x.kg === '')); assert.equal(l.last, null); assert.match(l.why, /First time logging this/); assert.doesNotMatch(l.why, /\d+ kg/) }
  assert.match(p.lifts[0].why, /No legs in your log yet/)
})
test('weights and reps come from the last logged sets', () => {
  assert.deepEqual(next('Leg Press', LOG, P, TODAY).sets, [{ kg: 120, reps: 12 }, { kg: 120, reps: 12 }, { kg: 120, reps: 11 }])
  const all = [did('2026-12-22', { 'Leg Press': s(120, 12, 12, 12) })], up = next('Leg Press', all, P, TODAY); assert.deepEqual(up.sets, s(125, 10, 10, 10)); assert.match(up.why, /go up 5 kg/)
  const small = [did('2026-12-22', { 'Side Lateral Raise': s(5, 15, 15) })]; assert.deepEqual(next('Side Lateral Raise', small, P, TODAY).sets, s(5, 16, 16), 'a big jump is earned with two more reps')
  const old = [did('2026-10-01', { 'Leg Press': s(120, 12, 12, 12) })]; assert.deepEqual(next('Leg Press', old, P, TODAY).sets, s(120, 12, 12, 12)); assert.match(next('Leg Press', old, P, TODAY).why, /start where you left off/)
  assert.deepEqual(next('Push-up', [did('2026-12-22', { 'Push-up': s(0, 20, 20) })], P, TODAY).sets, [{ kg: '', reps: 20 }, { kg: '', reps: 20 }])
  assert.deepEqual(next('Zercher something', [did('2026-12-22', { 'Zercher something': s(30, 5) })], P, TODAY).sets, s(30, 5))
})
test('goal and experience change sets and reps', () => {
  const r = (goal: 'stronger' | 'gain' | 'lose') => next('Leg Press', [], { ...P, goal }, TODAY).sets[0].reps
  assert.ok(r('stronger') < r('gain') && r('gain') < r('lose'))
  assert.equal(makePlan([], { ...P, experience: 'new' }, TODAY).lifts[0].sets.length, 2); assert.equal(makePlan([], { ...P, experience: 'regular' }, TODAY).lifts[0].sets.length, 4)
  const first = makePlan([], { ...P, experience: 'new' }, TODAY); assert.equal(first.title, 'Full body'); assert.ok(first.lifts.every(l => byName(l.name)!.equipment !== 'Barbell'))
})
test('30 minutes is the first three lifts', () => { const long = makePlan(LOG, P, TODAY), short = makePlan(LOG, P, TODAY, true); assert.equal(short.lifts.length, 3); assert.deepEqual(names(short), names(long).slice(0, 3)); assert.ok(short.short) })
test('every kit and every pain gives a safe plan or none', () => {
  const hurts = ['Shoulder', 'Neck', 'Lower back', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle'], kits = { gym: null, dumbbells: ['Dumbbell', 'Bodyweight'], none: ['Bodyweight'] }
  for (const [kit, ok] of Object.entries(kits)) for (let bits = 0; bits < 256; bits++) for (const experience of ['new', 'some', 'regular'] as const) {
    const bad = hurts.filter((_, i) => bits & 1 << i), p = makePlan(LOG, { ...P, kit: kit as 'gym', experience, hurts: bad }, TODAY), got = names(p)
    assert.equal(new Set(got).size, got.length); for (const x of got) { const e = byName(x)!; assert.ok(!ok || ok.includes(e.equipment), `${x} with ${kit}`); assert.ok(!e.loads.some(j => bad.includes(j)), `${x} with ${bad}`) }
    if (bad.length <= 1) assert.ok(got.length >= 2, `${kit} ${bad}: ${got}`); if (bad.length === 8) assert.equal(p.title, 'Rest')
  }
  const p = makePlan(LOG, { ...P, hurts: ['Knee'] }, TODAY); assert.ok(p.cut.includes('Leg Press')); assert.deepEqual(makePlan(LOG, P, TODAY).cut, [])
})
test('exercise data is complete', () => { assert.equal(new Set(EXERCISES.map(e => e.name)).size, EXERCISES.length); assert.equal(new Set(EXERCISES.map(e => e.id)).size, EXERCISES.length); for (const e of EXERCISES) { assert.ok(e.loads.length && e.loads.every(Boolean), e.name); assert.ok(e.lo < e.hi) } })
test('days and weeks', () => {
  assert.equal(weekday(TODAY), 4); assert.equal(ago('2026-12-24', TODAY), 'yesterday'); assert.equal(when('2026-12-12', TODAY), '12 December'); assert.equal(when('2025-12-12', TODAY), '12 December 2025'); assert.equal(ago('2026-12-18', TODAY), 'on 18 December')
  assert.equal(weeksInARow([], TODAY), 0); assert.equal(weeksInARow(['2026-12-21', '2026-12-20', '2026-12-13', '2026-11-29'], TODAY), 3); assert.equal(weeksInARow(['2026-12-20'], '2026-12-21'), 1, 'a new Monday does not end the run'); assert.equal(weeksInARow(['2026-12-13'], TODAY), 0)
  const g = fourWeeks(TODAY); assert.equal(g.length, 28); assert.equal(g[0], '2026-11-30'); assert.equal(g.at(-1), '2026-12-27')
  assert.equal(showSets(s(60, 8, 7)), '60 kg × 8, 7'); assert.equal(showSets([...s(60, 8), ...s(62.5, 6)]), '60 × 8, 62.5 × 6 kg'); assert.equal(showSets(s(0, 12, 10)), '12, 10 reps')
})
test('the chat answers from the log or says it cannot', () => {
  const f = (name: string, trainedToday: boolean) => ({ name, trainedToday }) as Friend, st = { mine: [...LOG, did('2026-12-10', { 'Barbell Bench Press': s(62.5, 6) })], friends: [f('Arjun', true), f('Priya', false), f('Kabir', false)], day: TODAY }, plan = makePlan(st.mine, P, TODAY), ask = (q: string, x = st) => answer(q, x, plan)
  assert.equal(ask('Who trained today?'), 'Arjun trained today. Nothing from Priya or Kabir yet.')
  assert.equal(ask("What's my best bench?"), 'Barbell Bench Press: 62.5 kg × 6, on 10 December.')
  assert.equal(ask('What did I do last chest day?'), 'Chest: on Tuesday. Barbell Bench Press 60 kg × 8, 8, 7.')
  assert.equal(ask('When did I last do leg press?'), 'Leg Press: 120 kg × 12, 11, 10, on Saturday.')
  assert.equal(ask('when did I last train legs'), 'Legs: on Saturday. Leg Press 120 kg × 12, 11, 10.')
  assert.equal(ask('When did I last train?'), 'You last trained on Tuesday: Chest and back, 40 minutes.')
  assert.equal(ask('best squat?'), "You haven't logged that yet."); assert.equal(ask('last time I did cable crunch'), "You haven't logged Cable Crunch yet."); assert.equal(ask('when did I last train core'), "You haven't logged any core work yet.")
  assert.match(ask('Why this plan?'), /^Legs and shoulders\. Leg Press: Legs last trained on Saturday\./)
  assert.match(ask('Is creatine good for me?'), /^I can't answer that yet\./); assert.ok(ask('hello').endsWith(CAN))
  assert.match(ask('my knee hurts'), /see a doctor or a physio/); assert.match(ask('Who trained today?', { ...st, friends: [] }), /no friends here yet/)
  for (const q of ['I have chest pain', 'my chest hurts', 'chest feels tight', 'pain in my chest', "I can't breathe", 'trouble breathing', 'short of breath', 'I nearly fainted', 'feeling faint', 'im dizzy', 'I blacked out', 'seene mein dard', 'chakkar aa raha hai', 'सीने में दर्द है', 'நெஞ்சு வலிக்குது']) assert.equal(ask(q), 'safety', q)
  for (const q of ['best chest day', 'last chest day', 'who trained chest']) assert.notEqual(ask(q), 'safety', q)
})
