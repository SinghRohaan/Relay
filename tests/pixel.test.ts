import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildHead, bytes, EYE, INK, LIP, PLAIN, readHead, snap, COLS, ROWS, type Hair, type Mood, type PixelMove } from '../shared/pixel.ts'
const STYLES: Hair[] = ['short', 'curly', 'long', 'bun', 'buzz', 'none', 'turban', 'hijab'], MOODS: Mood[] = ['smile', 'grin', 'smirk', 'cheeky']
const MOVES: PixelMove[] = ['idle', 'walk', 'run', 'stretch', 'drink', 'sit', 'wave', 'held', 'look', 'hop', 'flex', 'curl', 'squat', 'yawn', 'nap', 'dance', 'dizzy', 'pet', 'talk']
const has = (d: Uint32Array, c: number) => d.some(v => v !== 0 && (v & 0xffffff) === c)

test('every hand-made head is small and has two eyes and a mouth, whatever the skin and hair', () => {
  for (const skin of ['#f6d5bd', '#c68a5e', '#4a2b1c']) for (const hair of ['#17120f', '#dba94f', '#9a9ca0']) for (const style of STYLES) for (const mood of MOODS) for (const glasses of [false, true]) for (const odd of [0, 1, 5]) {
    const h = readHead(buildHead({ skin, hair, style, mood, glasses, odd, beard: odd === 1 })), what = [skin, hair, style, mood, glasses, odd].join(' ')
    assert.equal(h.eyes.length, 2, what); assert.ok(h.mouth && h.mouth.w >= 5, what); assert.ok(h.px.w >= 24 && h.px.w <= 36 && h.px.h >= 24 && h.px.h <= 44, `${what}: ${h.px.w} x ${h.px.h}`)
  }
})
test('every move changes over time and stays inside its picture', () => {
  const head = readHead(buildHead({ skin: PLAIN.skin, hair: PLAIN.hair, style: 'short' })), poses = new Set<string>()
  for (const m of MOVES) {
    const frames = new Set<string>()
    for (let i = 0; i < 40; i++) { const p = snap(PLAIN, head, m, i / 14, 1); frames.add(p.d.join()); for (let y = 0; y < ROWS; y++) assert.ok(!p.get(0, y) && !p.get(COLS - 1, y), `${m} reaches the side at ${i}`); for (let x = 0; x < COLS; x++) assert.ok(!p.get(x, 0), `${m} reaches the top at ${i}`); if (!i) poses.add(p.d.join()) }
    assert.ok(frames.size > 4, `${m} has ${frames.size} pictures`)
  }
  assert.ok(poses.size > 12)
})
test('eyes close for a nap and a yawn opens the mouth', () => {
  const head = readHead(buildHead({ skin: PLAIN.skin, hair: PLAIN.hair, style: 'short' }))
  assert.ok(has(snap(PLAIN, head, 'idle', 1).d, EYE)); assert.ok(!has(snap(PLAIN, head, 'nap', 1).d, EYE)); assert.ok(has(snap(PLAIN, head, 'nap', 1).d, LIP)); assert.ok(!has(snap(PLAIN, head, 'yawn', 1.4).d, LIP)); assert.ok(has(snap(PLAIN, head, 'yawn', 1.4).d, 0x4a1020))
})
test('a pale rim surrounds the dark outline, so it reads on any wallpaper', () => {
  const p = snap(PLAIN, readHead(buildHead({ skin: PLAIN.skin, hair: '#17120f', style: 'curly' })), 'idle', 1)
  for (let y = 1; y < ROWS - 4; y++) for (let x = 1; x < COLS - 1; x++) if (p.get(x, y) && (p.get(x, y) & 0xffffff) === INK) for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1]]) assert.notEqual(p.get(u, v), 0)
  const b = bytes(p); assert.equal(b.length, COLS * ROWS * 4); for (let i = 3; i < b.length; i += 4) assert.ok([0, 70, 255].includes(b[i]))
})
