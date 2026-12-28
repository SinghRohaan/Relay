const test = require('node:test'), assert = require('node:assert')
const { tick } = require('../desktop/reminders.cjs')
const run = (from, mins, idle = () => 0) => { let s = null, out = []; const t0 = new Date(2026, 11, 26, ...from).getTime()
  for (let i = 1; i <= mins * 2; i++) { const now = new Date(t0 + i * 30000); const [n, due] = tick(s, { now, idle: idle(i / 2), step: 30 }); s = n; if (due) out.push([due, i / 2]) } return out }
test('stand at 50 active minutes, break at 100, then the count starts again', () => assert.deepEqual(run([16, 59], 160).filter(x => x[0] !== 'water'), [['stand', 50], ['break', 100], ['stand', 150]]))
test('daily limits: 3 stands and 2 breaks', () => { const r = run([5, 0], 700).map(x => x[0]); assert.equal(r.filter(x => x === 'stand').length, 3); assert.equal(r.filter(x => x === 'break').length, 2) })
test('water at 11:00 and 15:30, once each', () => assert.deepEqual(run([10, 0], 420).filter(x => x[0] === 'water').map(x => x[1]), [60, 330]))
test('five idle minutes reset the sitting time', () => assert.deepEqual(run([17, 0], 95, m => m > 40 && m < 46 ? 300 : 0), []))
test('nothing appears while you are away', () => assert.deepEqual(run([10, 0], 120, () => 600), []))
const at = (h, m) => new Date(2026, 11, 26, h, m)
test('a reminder that comes due while blocked waits instead of being lost', () => {
  const [a, none] = tick(null, { now: at(11, 0), idle: 0, step: 30, blocked: true }); assert.equal(none, null)
  assert.equal(tick({ ...a, at: 0 }, { now: at(12, 0), idle: 0, step: 30 })[1], 'water')
})
test('sleeping or closing the app does not count as sitting', () => {
  const [a] = tick(null, { now: at(17, 0), idle: 0, step: 49 * 60 }); const [b, due] = tick(a, { now: at(20, 0), idle: 0, step: 60 })
  assert.equal(due, null); assert.equal(b.active, 0)
})
test('a reminder that is switched off never shows or uses up its turn', () => {
  let s = null; for (let i = 0; i < 130; i++) { const [n, due] = tick(s, { now: new Date(+at(17, 0) + i * 30000), idle: 0, step: 30, off: { stand: true } }); s = n; assert.equal(due, null) } assert.equal(s.stood, 0)
})
