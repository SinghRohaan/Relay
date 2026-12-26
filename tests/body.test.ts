import { test } from 'node:test'
import assert from 'node:assert/strict'
import { band, bmi, bmiText, checkBody, checkProfile, checkTarget, cmToFtIn, firstTarget, ftInToCm, goalStop, healthyKg, healthyRange, heightSlip, heightText, HURTS, kgToLb, LANGS, lbToKg, targetLimits, weeksTo, weightSlip, weightText } from '../shared/body.ts'

const adult = { age: 30, heightCm: 170, weightKg: 70 }
const good = { goal: 'maintain', ...adult, sex: null, targetKg: null, experience: 'new', kit: 'gym', hurts: [], days: [0, 2, 4], time: '18:30', lang: 'hi-IN', units: 'metric' }
const field = (x: unknown) => { const r = checkProfile(x); return 'field' in r ? r.field : 'ok' }

test('bmi is kg over metres squared, not rounded', () => {
  assert.equal(bmi(70, 175), 22.857142857); assert.equal(bmi(74, 200), 18.5); assert.equal(bmi(90, 200), 22.5)
})
test('ranges change exactly at 18.5, 23 and 25', () => {
  const at: [number, string][] = [[18.499, 'below'], [18.5, 'healthy'], [22.9, 'healthy'], [22.999, 'healthy'], [23, 'near'], [24.99, 'near'], [25, 'above'], [30, 'above']]
  for (const [b, name] of at) assert.equal(band(b), name, String(b))
  // from real weights too, at heights whose squares don't fit neatly in binary
  for (let cm = 140; cm <= 200; cm++) for (const [c, name] of [[18.5, 'healthy'], [23, 'near'], [25, 'above']] as const) assert.equal(band(bmi(c * (cm / 100) ** 2, cm)), name, `${c} at ${cm} cm`)
})
test('the number on screen never contradicts its range', () => {
  assert.equal(bmiText(22.96), '22.9'); assert.equal(bmiText(23), '23.0'); assert.equal(bmiText(24.99), '24.9'); assert.equal(bmiText(18.46), '18.4'); assert.equal(bmiText(18.44), '18.4'); assert.equal(bmiText(22.857), '22.9'); assert.equal(bmiText(30.05), '30.1')
  for (let b = 12; b < 45; b += 0.0137) assert.equal(band(Number(bmiText(b))), band(b), String(b))
})
test('healthy weight range, and both shown ends are inside it', () => {
  const [lo, hi] = healthyKg(200); assert.equal(+lo.toFixed(6), 74); assert.equal(+hi.toFixed(6), 92)
  assert.deepEqual(healthyRange(200, 'metric'), [74, 91.9]); assert.deepEqual(healthyRange(170, 'metric'), [53.5, 66.4])
  for (let cm = 100; cm <= 250; cm += 0.5) for (const u of ['metric', 'imperial'] as const) for (const w of healthyRange(cm, u)) assert.equal(band(bmi(u === 'metric' ? w : lbToKg(w), cm)), 'healthy', `${w} at ${cm}`)
})
test('units convert both ways', () => {
  assert.equal(+lbToKg(150).toFixed(4), 68.0389); assert.equal(+kgToLb(68.0389).toFixed(3), 150); assert.equal(ftInToCm(5, 7), 170.18); assert.deepEqual(cmToFtIn(170.18), [5, 7])
  assert.deepEqual(cmToFtIn(182.87), [6, 0]) // never 5 ft 12 in
  for (let i = 40; i < 98; i++) { const [ft, inch] = cmToFtIn(ftInToCm(Math.floor(i / 12), i % 12)); assert.equal(ft * 12 + inch, i) }
  for (let lb = 60; lb < 600; lb++) assert.equal(+kgToLb(+lbToKg(lb).toFixed(2)).toFixed(1), lb)
  assert.equal(heightText(182.87), '182.9 cm (6 ft 0 in)'); assert.equal(weightText(68.04, 'imperial'), '150 lb'); assert.equal(weightText(68.04, 'metric'), '68 kg')
})
test('impossible bodies are refused with a sentence', () => {
  const f = (o: object) => checkBody({ ...adult, ...o })?.field
  assert.equal(checkBody(adult), null)
  for (const age of [0, 12, 101, 30.5, NaN]) assert.equal(f({ age }), 'age')
  assert.match(checkBody({ ...adult, age: 12 })!.error, /13 and over/); assert.equal(f({ age: 13 }), undefined)
  for (const heightCm of [99.9, 250.1, NaN, -170]) assert.equal(f({ heightCm }), 'heightCm')
  for (const weightKg of [24.9, 300.1, NaN, 0]) assert.equal(f({ weightKg }), 'weightKg')
  assert.equal(f({ heightCm: 110, weightKg: 250 }), 'weightKg'); assert.equal(f({ heightCm: 240, weightKg: 30 }), 'weightKg')
})
test('likely unit slips are caught, real bodies are not', () => {
  assert.equal(+weightSlip(170, 'kg', 175)!.toFixed(1), 77.1); assert.equal(weightSlip(70, 'lb', 175), 70)
  for (const kg of [50, 70, 95, 120]) assert.equal(weightSlip(kg, 'kg', 172), null)
  for (const lb of [110, 150, 210]) assert.equal(weightSlip(lb, 'lb', 172), null)
  assert.equal(heightSlip('1.72'), 172); assert.equal(heightSlip('5.8'), ftInToCm(5, 8)); assert.equal(heightSlip('5.10'), ftInToCm(5, 10)); assert.equal(heightSlip('68'), 172.72)
  for (const s of ['172', '100', '9', '', 'abc', '5.13']) assert.equal(heightSlip(s), null, s)
})
test('under 18 there is no loss goal and no target', () => {
  const teen = { ...adult, age: 17 }
  assert.match(goalStop('lose', teen)!, /under 18/); assert.equal(goalStop('gain', teen), null); assert.equal(targetLimits('gain', teen), null); assert.equal(firstTarget('gain', teen, 'metric'), null)
  assert.equal(goalStop('lose', { ...adult, age: 18 }), null)
  assert.equal(field({ ...good, age: 17, goal: 'lose' }), 'goal'); assert.equal(field({ ...good, age: 17, goal: 'gain', targetKg: 75 }), 'targetKg'); assert.equal(field({ ...good, age: 17, goal: 'gain' }), 'ok'); assert.equal(field({ ...good, age: 12 }), 'age')
})
test('nobody is helped below the healthy range', () => {
  assert.match(goalStop('lose', { ...adult, weightKg: 50 })!, /already below/); assert.match(goalStop('lose', { ...adult, weightKg: 54 })!, /low end/); assert.equal(goalStop('lose', { ...adult, weightKg: 56 }), null)
  assert.match(checkTarget('lose', adult, 53.4, 'metric')!.error, /53\.5 kg/); assert.equal(checkTarget('lose', adult, 53.5, 'metric'), null); assert.match(checkTarget('lose', adult, 50, 'imperial')!.error, /118 lb/)
  assert.ok(checkTarget('lose', adult, 70, 'metric')); assert.ok(checkTarget('gain', adult, 70, 'metric')); assert.equal(checkTarget('gain', adult, 77, 'metric'), null); assert.match(checkTarget('gain', adult, 90, 'metric')!.error, /nearer/)
  assert.equal(checkTarget('gain', { ...adult, weightKg: 48 }, 66, 'metric'), null); assert.ok(checkTarget('maintain', adult, 65, 'metric'))
})
test('the first target offered is always one Relay accepts', () => {
  for (const goal of ['lose', 'gain'] as const) for (const u of ['metric', 'imperial'] as const) for (let kg = 40; kg < 180; kg += 0.7) { const b = { ...adult, weightKg: +kg.toFixed(1) }, t = firstTarget(goal, b, u); if (t !== null) assert.equal(checkTarget(goal, b, u === 'metric' ? t : +lbToKg(t).toFixed(2), u), null, `${goal} ${b.weightKg} to ${t}`) }
  assert.equal(firstTarget('lose', { ...adult, weightKg: 100 }, 'metric'), 95); assert.equal(firstTarget('gain', { ...adult, weightKg: 48 }, 'metric'), 53.5); assert.equal(firstTarget('gain', { ...adult, weightKg: 48 }, 'imperial'), 118)
})
test('pace is a range of weeks', () => {
  assert.deepEqual(weeksTo('lose', 80, 76), [4, 8]); assert.deepEqual(weeksTo('gain', 50, 52), [4, 8]); assert.deepEqual(weeksTo('lose', 70.3, 70), [1, 1])
})
test('a profile is read strictly and keeps only known fields', () => {
  const r = checkProfile({ ...good, days: [4, 0, 4], hurts: ['Knee', 'Shoulder'], admin: true }); assert.ok('ok' in r)
  assert.deepEqual(r.ok.days, [0, 4]); assert.deepEqual(r.ok.hurts, ['Shoulder', 'Knee']); assert.ok(!('admin' in r.ok))
  const bad: Record<string, unknown[]> = { goal: ['win', null], age: ['30', null], heightCm: ['170', Infinity], weightKg: [null, {}], units: ['stone'], sex: ['x'], experience: ['pro', undefined], kit: [1], hurts: ['Knee', ['Feelings'], null], days: [[], [7], [1.5], ['1'], 3], time: ['24:00', '7:00', '18:60', 1830], lang: ['fr-FR', '__proto__', 'toString'] }
  for (const [k, vs] of Object.entries(bad)) for (const v of vs) assert.equal(field({ ...good, [k]: v }), k, `${k}: ${JSON.stringify(v)}`)
  for (const x of [null, 'x', [], {}]) assert.equal(field(x), 'goal')
  for (const lang of Object.keys(LANGS)) assert.equal(field({ ...good, lang, hurts: HURTS }), 'ok')
})
