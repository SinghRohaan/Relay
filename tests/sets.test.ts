import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkSaid, checkWritten, fromPlan, logged, logSaid, match, ready, rename, room, type Item } from '../shared/sets.ts'
import { EXERCISES } from '../shared/exercises.ts'

const S = (kg: number | '', reps: number | '', done = false) => ({ kg, reps, done }), free = (n: string) => n === 'Push-up'

test('the names people really use', () => {
  const want: Record<string, string | null> = {
    'bench press': 'Barbell Bench Press', 'Bench': 'Barbell Bench Press', 'db bench press': 'Dumbbell Bench Press', 'lat pull down': 'Lat Pulldown (Cable)', 'Lat Pulldowns': 'Lat Pulldown (Cable)', 'pushups': 'Push-up', 'push ups': 'Push-up', 'side raises': 'Side Lateral Raise', 'lateral raise': 'Side Lateral Raise',
    'tricep pushdown': 'Triceps Pushdown', 'bicep curls': 'Barbell Curl', 'dumbbell curls': 'Dumbbell Curl', 'Shoulder press (dumbbell)': 'Dumbbell Shoulder Press', 'squats': 'Barbell Squat', 'goblet squat': 'Goblet Squat', 'RDL': 'Romanian Deadlift', 'leg press': 'Leg Press', 'leg extensions': 'Leg Extension', 'chest press machine': 'Chest Press (Machine)', 'cable flyes': 'Cable Fly', 'face pulls': 'Face Pull', 'crunches': 'Crunch', 'seated cable rows': 'Seated Cable Row',
    'deadlift': null, 'incline db press': null, 'press': null, 'curl': null, 'dumbbell press': null, 'hip thrust': null, '': null, 'Quad': null,
  }
  for (const [said, is] of Object.entries(want)) assert.equal(match(said), is, said)
  for (const e of EXERCISES) assert.equal(match(e.name), e.name)
})
test('your own workout comes first', () => {
  assert.equal(match('bench press', ['Dumbbell Bench Press', 'Leg Press']), 'Dumbbell Bench Press'); for (const [x, mine, is] of [['bench press', 'Incline Bench Press (Smith)', 'Barbell Bench Press'], ['push up', 'Pike Push-up', 'Push-up'], ['squat', 'Goblet Squat', 'Barbell Squat'], ['deadlift', 'Romanian Deadlift', null], ['romanian deadlift', 'Romanian Deadlift', 'Romanian Deadlift']] as const) assert.equal(match(x, [mine]), is, x)
  assert.equal(match('curl', ['Lying Leg Curl', 'Leg Press']), 'Lying Leg Curl'); assert.equal(match('press', ['Leg Press', 'Barbell Bench Press']), null)
  assert.equal(match('zercher squats', ['Zercher Squat']), 'Zercher Squat')
})
test('a number nobody said is never logged', () => {
  const ok = { sets: [{ exercise: 'bench press', weight: 60, unit: 'kg', reps: 8 }, { exercise: '', weight: null, unit: 'kg', reps: 7 }] }
  assert.deepEqual(checkSaid(ok, 'Bench press 60 kg, 8 और 7.'), [{ name: 'Barbell Bench Press', kg: 60, reps: 8 }, { name: null, kg: null, reps: 7 }])
  assert.equal(checkSaid(ok, 'Bench press 60 kg, 8.'), null); assert.equal(checkSaid(ok, 'Bench press, 8 and 7'), null); assert.equal(checkSaid(ok, 'bench press sixty, eight, seven'), null)
  assert.deepEqual(checkSaid({ sets: [{ exercise: 'squat', weight: 17.5, unit: 'kg', reps: 10 }] }, '17.5 kg squat, 10 reps'), [{ name: 'Barbell Squat', kg: 17.5, reps: 10 }])
  assert.equal(checkSaid({ sets: [{ exercise: 'squat', weight: 7.5, unit: 'kg', reps: 10 }] }, '17.5 kg squat, 10 reps'), null)
  assert.deepEqual(checkSaid({ sets: [{ exercise: 'bench', weight: 135, unit: 'lb', reps: 5 }] }, 'bench 135 pounds for 5')?.[0].kg, 61)
  for (const unit of ['kg', 'lbs', undefined]) for (const x of ['bench 135 lbs, 5', 'bench 135lb x 5', 'bench 135 pounds for 5']) assert.equal(checkSaid({ sets: [{ exercise: 'bench', weight: 135, unit, reps: 5 }] }, x)?.[0].kg, 61, x) // the unit comes from the words
  assert.equal(checkSaid({ sets: [{ exercise: 'bench', weight: 60, unit: 'lb', reps: 8 }] }, 'bench 60 kg 8')?.[0].kg, 60); assert.equal(checkSaid({ sets: [{ exercise: 'bench', weight: 60, reps: 8 }] }, 'bench 60 kg, 8, no, 60 pounds'), null)
  assert.equal(checkSaid({ sets: [{ exercise: 'bench', weight: 0, reps: 8 }] }, 'bench 8 reps')?.[0].kg, null); assert.equal(checkSaid({ sets: [{ exercise: 'bench', weight: 0, reps: 8 }] }, 'bench 0 kg 8 reps')?.[0].kg, 0)
  assert.deepEqual(checkSaid({ sets: [] }, 'my arms are dead'), [])
  for (const bad of [null, {}, { sets: 'x' }, { sets: [null] }, { sets: [{ reps: '8' }] }, { sets: [{ reps: 8.5 }] }, { sets: [{ reps: 0 }] }, { sets: [{ reps: 8, weight: -5 }] }, { sets: [{ reps: 8, weight: '60' }] }, { sets: Array(21).fill({ reps: 8 }) }]) assert.equal(checkSaid(bad, '8 8.5 0 60 5'), null, JSON.stringify(bad))
})
test('spoken sets land in the right place', () => {
  const items: Item[] = [{ name: 'Barbell Bench Press', sets: [S(60, 8, true), S(60, 8), S(60, 8)] }, { name: 'Leg Press', sets: [S(100, 10)] }]
  const go = (said: Parameters<typeof ready>[1]) => { const r = ready(items, said, free); return { r, items: logSaid(items, r) } }
  let x = go([{ name: null, kg: null, reps: 7 }]); assert.deepEqual(x.r, [{ name: 'Barbell Bench Press', sets: [{ kg: 60, reps: 7, own: false }] }]); assert.deepEqual(x.items[0].sets, [S(60, 8, true), S(60, 7, true), S(60, 8)])
  x = go([{ name: null, kg: 65, reps: 6 }, { name: null, kg: null, reps: 5 }, { name: null, kg: null, reps: 4 }]); assert.deepEqual(x.items[0].sets, [S(60, 8, true), S(65, 6, true), S(65, 5, true), S(65, 4, true)])
  x = go([{ name: 'Push-up', kg: null, reps: 15 }, { name: 'Leg Press', kg: 120, reps: 10 }]); assert.deepEqual(x.items[2], { name: 'Push-up', sets: [S(0, 15, true)] }); assert.deepEqual(x.items[1].sets, [S(120, 10, true)])
  assert.equal(go([{ name: 'Hip thrust', kg: null, reps: 8 }]).r[0].sets[0].kg, '') // nothing to go by, so the person fills it in
  const eight = [{ name: null, kg: null, reps: 8 }], full: Item[] = [{ name: 'Barbell Bench Press', sets: [S(65, 8, true)] }, { name: 'Leg Press', sets: [S(100, 10)] }]
  assert.equal(ready(items, eight, free, 'Leg Press')[0].name, 'Leg Press'); assert.equal(ready(items, eight, free, 'Gone')[0].name, 'Barbell Bench Press')
  assert.deepEqual(ready(full, eight, free, 'Barbell Bench Press', true), [{ name: 'Barbell Bench Press', sets: [{ kg: 65, reps: 8, own: false }] }]); assert.equal(ready(full, [{ name: null, kg: 120, reps: 10 }], free, 'Barbell Bench Press')[0].name, 'Leg Press') // finished, so they moved on
  assert.equal(ready([{ name: 'Leg Press', sets: [S(65, 8, true), S(60, 8)] }], eight, free)[0].sets[0].kg, 65) // what they lifted, not what was planned
  assert.deepEqual(ready([], [{ name: null, kg: 20, reps: 5 }], free), []); assert.equal(items[0].sets[1].done, false)
  assert.deepEqual(logged(x.items).map(l => l.name), ['Barbell Bench Press', 'Leg Press', 'Push-up'])
  const own = true, twenty = [{ name: 'a', sets: Array(20).fill(S(1, 1, true)) }]; assert.equal(room(twenty, 'a'), 0); assert.equal(room(items, 'Barbell Bench Press'), 19); assert.equal(logSaid(twenty, [{ name: 'a', sets: [{ kg: 1, reps: 1, own }] }])[0].sets.length, 20)
  const twice = logSaid([{ name: 'a', sets: [S(60, 8, true)] }, { name: 'a', sets: [S(60, 8), S(60, 8)] }], [{ name: 'a', sets: [{ kg: 70, reps: 5, own }] }]); assert.deepEqual(twice.map(i => i.sets.length), [1, 2]); assert.deepEqual(twice[1].sets[0], S(70, 5, true))
  assert.deepEqual(rename(items, { name: 'Push-up', sets: [{ kg: 0, reps: 12, own: false }] }, 'Barbell Curl', free).sets, [{ kg: '', reps: 12, own: false }]); assert.equal(rename(items, { name: 'Leg Press', sets: [{ kg: 100, reps: 12, own: false }] }, 'Dumbbell Curl', free).sets[0].kg, ''); assert.equal(rename(items, { name: 'Quad', sets: [{ kg: 80, reps: 6, own }] }, 'Barbell Squat', free).sets[0].kg, 80)
})
test('a written plan becomes a workout, with gaps left open', () => {
  const p = checkWritten({ title: ' Push  day ', exercises: [{ name: 'Bench press', sets: 4, reps: 8, weight_kg: 60 }, { name: 'incline DB press', sets: 3, reps: 10, weight_kg: null }, { name: 'pushups', sets: null, reps: null }, { name: ' ', sets: 3 }, null, { name: 'bench', sets: 99, reps: 'x', weight_kg: -4 }] }, i => i === 1 ? 0.4 : 1)
  assert.equal(p.title, 'Push day'); assert.deepEqual(p.lifts[1], { name: 'Incline DB press', sets: 3, reps: 10, kg: null, check: true }); assert.deepEqual(p.lifts[2], { name: 'Push-up', sets: null, reps: null, kg: null, check: false }); assert.deepEqual(p.lifts[3], { name: 'Barbell Bench Press', sets: null, reps: null, kg: null, check: false })
  const items = fromPlan(p.lifts); assert.equal(items.length, 3); assert.deepEqual(items[0].sets, [S(60, 8), S(60, 8), S(60, 8), S(60, 8), S('', '')]); assert.deepEqual(items[2].sets, [S('', '')])
  for (const odd of [null, 'x', {}, { exercises: {} }]) assert.deepEqual(checkWritten(odd, () => 1).lifts, [])
})
