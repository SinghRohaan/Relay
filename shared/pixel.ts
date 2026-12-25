// The pixel person: an oversized photo head on a small body, drawn cell by cell on a tiny grid and scaled up in whole pixels.
import type { Look } from './api.ts'
export type Move = 'idle' | 'walk' | 'run' | 'stretch' | 'drink' | 'sit' | 'wave' | 'held'
export type PixelMove = Move | 'look' | 'hop' | 'flex' | 'curl' | 'squat' | 'yawn' | 'nap' | 'dance' | 'dizzy' | 'pet' | 'talk'

export const COLS = 64, ROWS = 72, TALL = 56 // a standing person is about TALL cells high
export const PLAIN: Look = { v: 1, head: null, skin: '#c68a5e', hair: '#2a1c1a', shirt: '#19b97a', shorts: '#27406e' }
/** Marker colours inside a head picture. The person can blink and talk because these say where its eyes and mouth are. */
export const EYE = 0xfbfffd, PUPIL = 0x101418, LIP = 0x8a2433, TEETH = 0xf6f1e6, INK = 0x1a1420, TONGUE = 0xf0788c
const ON = 0x1000000, SHADE = 0x2000000 // ON marks a filled cell; SHADE is the see-through shadow
const { sin, cos, abs, round, floor, max, min, PI } = Math

export const hex = (s: string) => /^#[0-9a-f]{6}$/i.test(s) ? parseInt(s.slice(1), 16) : 0x888888
export const css = (c: number) => '#' + (c & 0xffffff).toString(16).padStart(6, '0')
export const mix = (a: number, b: number, k: number) => [16, 8, 0].reduce((o, s) => o | round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k) << s, 0)
export const dark = (c: number, k = 0.24) => mix(c, 0x1a1030, k), pale = (c: number, k = 0.2) => mix(c, 0xfff4e0, k)
export const lum = (c: number) => (0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255
/** A repeatable random number from 0 to 1. */
export const chance = (n: number) => { let x = Math.imul(n + 0x6d2b79f5, 0x45d9f3b); x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); return ((x ^ (x >>> 13)) >>> 0) / 4294967296 }

export class Px {
  w: number; h: number; d: Uint32Array
  constructor(w: number, h: number, d = new Uint32Array(w * h)) { this.w = w; this.h = h; this.d = d }
  get(x: number, y: number) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.d[y * this.w + x] }
  set(x: number, y: number, c: number) { x = round(x); y = round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c | ON }
  rect(x: number, y: number, w: number, h: number, c: number) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c) }
  oval(cx: number, cy: number, rx: number, ry: number, c: number) { for (let y = floor(cy - ry); y <= cy + ry; y++) for (let x = floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.set(x, y, c) }
  line(x0: number, y0: number, x1: number, y1: number, t: number, c: number) { const n = max(1, Math.ceil(max(abs(x1 - x0), abs(y1 - y0)))); for (let i = 0; i <= n; i++) this.rect(round(x0 + (x1 - x0) * i / n - (t - 1) / 2), round(y0 + (y1 - y0) * i / n - (t - 1) / 2), t, t, c) }
  art(x: number, y: number, rows: string[], c: number) { rows.forEach((r, j) => [...r].forEach((v, i) => { if (v === '#') this.set(x + i, y + j, c) })) }
  /** Draws another picture on top of this one, first giving it an outline of its own. */
  lay(p: Px, ink = INK) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!p.get(x, y) && (p.get(x - 1, y) || p.get(x + 1, y) || p.get(x, y - 1) || p.get(x, y + 1))) this.set(x, y, ink)
    p.d.forEach((c, i) => { if (c) this.d[i] = c })
  }
}

// ---- heads ----
export type Hair = 'short' | 'curly' | 'long' | 'bun' | 'buzz' | 'none' | 'turban' | 'hijab'
export type Mood = 'smile' | 'grin' | 'smirk' | 'cheeky'
type Spot = { x: number; y: number }
/** Puts readable cartoon features on a head: eyes, brows, nose and mouth. `gap` is half the distance between the eyes. */
export function features(p: Px, o: { mid: Spot; gap: number; mouth: Spot; skin: number; brow: number; mood: Mood; eye?: number; eyes?: boolean; glasses?: boolean; odd?: number }) {
  const { mid, gap, mouth, skin, brow, mood } = o, w = o.eye ?? 5, odd = o.odd ?? 0
  if (o.eyes !== false) for (const s of [-1, 1]) {
    const big = s === (odd % 2 ? 1 : -1) ? 1 : 0, h = w + big, x = round(mid.x + s * gap - w / 2), y = round(mid.y - h / 2)
    p.rect(x - 1, y + 1, w + 2, h - 2, dark(skin, 0.3)); p.rect(x, y, w, h, EYE); for (const [a, b] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) p.set(a, b, dark(skin, 0.3))
    p.rect(x + round((w - 2) / 2), y + round((h - 3) / 2), 2, 3, PUPIL)
    const up = mood === 'smirk' && s === 1 || mood === 'cheeky' && s === -1 ? 2 : 0
    for (let i = 0; i <= w; i++) { const outer = s > 0 ? i / w : 1 - i / w; p.rect(x + i - (s < 0 ? 1 : 0), y - 3 - up + (outer > 0.75 ? 1 : 0) + (mood === 'grin' && outer < 0.25 ? 1 : 0), 1, 2, brow) }
  }
  const ny = round(mid.y * 0.42 + mouth.y * 0.58) - 1
  p.rect(round(mid.x) - 1, ny, 3, 2, dark(skin, 0.2)); p.set(round(mid.x) - 1, ny, pale(skin, 0.3))
  const x = round(mouth.x), y = round(mouth.y)
  if (mood === 'smile') { p.rect(x - 3, y, 7, 1, LIP); p.set(x - 4, y - 1, LIP); p.set(x + 4, y - 1, LIP); p.rect(x - 1, y + 1, 3, 1, LIP) }
  if (mood === 'grin') { p.rect(x - 4, y - 1, 9, 3, LIP); p.rect(x - 3, y + 2, 7, 1, LIP); p.rect(x - 3, y - 1, 7, 2, TEETH); p.set(x, y, LIP) }
  if (mood === 'smirk') { p.rect(x - 3, y + 1, 5, 1, LIP); p.rect(x + 2, y, 2, 1, LIP); p.rect(x + 4, y - 2, 1, 2, LIP) }
  if (mood === 'cheeky') { p.rect(x - 4, y - 1, 9, 2, LIP); p.rect(x - 2, y - 1, 3, 1, TEETH); p.rect(x, y + 1, 4, 2, TONGUE) }
  if (o.glasses) { for (const s of [-1, 1]) { const X = round(mid.x + s * gap - w / 2) - 2, Y = round(mid.y - w / 2) - 1, W = w + 4, H = w + 3; p.rect(X, Y, W, 1, INK); p.rect(X, Y + H - 1, W, 1, INK); p.rect(X, Y, 1, H, INK); p.rect(X + W - 1, Y, 1, H, INK); p.set(X + 1, Y + 1, 0xcfe8ff) } p.rect(round(mid.x) - 1, round(mid.y) - 1, 3, 1, INK) }
}
/** Dark outline around whatever is on the grid. */
export function outlined(p: Px) { const o = new Px(p.w, p.h); o.lay(p); return o }
/** Cuts away empty edges. */
export function trim(p: Px) {
  let a = p.w, b = p.h, c = -1, d = -1; p.d.forEach((v, i) => { if (!v) return; const x = i % p.w, y = floor(i / p.w); a = min(a, x); b = min(b, y); c = max(c, x); d = max(d, y) })
  const o = new Px(max(1, c - a + 1), max(1, d - b + 1)); for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) o.d[y * o.w + x] = p.get(x + a, y + b); return o
}
export type Build = { skin: string; hair: string; style: Hair; beard?: boolean; glasses?: boolean; mood?: Mood; odd?: number }
/** A head made by hand, for people who would rather not take a photo. */
export function buildHead(b: Build): Px {
  const p = new Px(40, 44), skin = hex(b.skin), hair = hex(b.hair), odd = b.odd ?? 0, cx = 19.5, top = 10, chin = 36
  const cloth = b.style === 'turban' || b.style === 'hijab', beard = cloth ? 0x2a1c1a : hair, brow = cloth ? beard : b.style === 'none' ? dark(mix(skin, hair, 0.75), 0.2) : dark(hair, 0.15)
  const half = (y: number) => { const v = (y - 22) / 14.5; return abs(v) > 1 ? 0 : 12.2 * (1 - abs(v) ** 2.7) ** (1 / 2.7) * (1 - 0.16 * max(0, v) ** 2) }
  const wob = (y: number) => chance(y * 7 + odd * 131) < 0.22 ? 1 : 0
  if (b.style === 'long') for (let y = 12; y < 42; y++) { const w = 14.5 + (y > 34 ? 1 : 0) + wob(y); p.rect(round(cx - w), y, round(w * 2), 1, y > 36 && y % 3 === 0 ? dark(hair) : hair) }
  if (b.style === 'hijab') for (let y = 6; y < 42; y++) { const v = (y - 23) / 18.5, w = 15.4 * max(0, 1 - abs(v) ** 3) ** (1 / 3) + wob(y) * 0.8; p.rect(round(cx - w), y, round(w * 2), 1, hair) }
  if (b.style === 'curly') for (let i = 0; i < 13; i++) { const a = PI * (0.92 + i * 1.16 / 12); p.oval(cx + cos(a) * 11.8, 20 + sin(a) * 11.5, 4.2 + chance(i + odd) * 1.2, 4.6, i % 3 ? hair : pale(hair, 0.09)) }
  for (const s of [-1, 1]) if (b.style !== 'hijab') { p.rect(round(cx + s * 13 - 1.5), 21, 3, 6, skin); p.rect(round(cx + s * 13 - 0.5), 23, 1, 3, dark(skin)) }
  for (let y = top - 2; y <= chin; y++) { const w = half(y); if (w < 2) continue; const l = round(cx - w), r = round(cx + w); for (let x = l; x <= r; x++) p.set(x, y, x > r - 2 || y > chin - 2 ? dark(skin, 0.18) : x < l + 2 && y > 14 && y < 28 ? pale(skin, 0.16) : skin) }
  for (const s of [-1, 1]) p.rect(round(cx + s * 8.5 - 1.5), 28, 3, 2, mix(skin, 0xe8465a, 0.28))
  if (b.beard) for (let y = 25; y <= chin; y++) { const w = half(y); for (let x = round(cx - w); x <= round(cx + w); x++) if (abs(x - cx) > w - 2.5 || y > 29 + (x % 3 === 0 ? 1 : 0)) p.set(x, y, (x * 3 + y * 5) % 7 ? beard : pale(beard, 0.12)) }
  const cap = (low: (x: number) => number, grow = 1) => { for (let x = 4; x < 36; x++) for (let y = 4; y < 30; y++) { const w = half(max(y, 12)) + grow, t = 22 - 14.5 * (1 - min(1, abs(x - cx) / (12.6 + grow)) ** 2.7) ** (1 / 2.7) - grow; if (y >= t && y <= low(x) && abs(x - cx) <= w) p.set(x, y, y < t + 2 && x < cx + 3 && x > cx - 9 ? pale(hair, 0.16) : hair) } }
  const teeth = (x: number) => chance(floor(x / 2) * 13 + odd * 7) * 3.4
  if (b.style === 'short') { cap(x => abs(x - cx) > 10.5 ? 21 : 11.5 + teeth(x) + (x < cx ? 0 : 1.4), 1.4); for (let i = 0; i < 5; i++) p.rect(9 + i * 4 + floor(chance(i + odd) * 2), 5 + (i % 2), 3, 3, hair) }
  if (b.style === 'buzz') cap(x => abs(x - cx) > 10.8 ? 18 : 11.5, 0.2)
  if (b.style === 'curly') { cap(x => 12.6 + teeth(x), 1); for (let i = 0; i < 6; i++) p.oval(8 + i * 4.6, 11 + chance(i * 3 + odd) * 2, 2.6, 2.6, i % 2 ? hair : pale(hair, 0.09)) }
  if (b.style === 'long') cap(x => abs(x - cx) > 10 ? 29 : 11 + abs(x - 15) * 0.42 + teeth(x) * 0.3, 1.6)
  if (b.style === 'bun') { p.oval(cx, 5, 5.2, 4.6, hair); p.rect(17, 2, 3, 1, pale(hair, 0.2)); p.rect(16, 9, 8, 1, dark(hair, 0.5)); cap(x => abs(x - cx) > 10.5 ? 19 : 11 + teeth(x) * 0.4, 1) }
  if (b.style === 'turban') { for (let y = 1; y < 17; y++) { const v = (y - 10) / 9.4, w = 15.6 * max(0, 1 - abs(v) ** 2.6) ** (1 / 2.6); for (let x = round(cx - w); x <= round(cx + w); x++) if (y < 14.5 - abs(abs(x - cx) - 4) * 0.12 || abs(x - cx) > 9) { const fold = (min(x, 39 - x) + y * 1.5) % 6; p.set(x, y, fold < 1 ? dark(hair, 0.3) : fold < 2.4 ? pale(hair, 0.16) : hair) } } p.rect(18, 12, 4, 3, dark(hair, 0.3)) }
  if (b.style === 'hijab') { cap(x => 12.4 - (1 - min(1, abs(x - cx) / 10) ** 2) * 2.4, 2); for (let y = 12; y < 36; y++) { const w = abs(y - 23) < 13 ? min(half(y), 10.4 * (1 - abs((y - 23) / 13) ** 3) ** (1 / 3)) : 0; for (let x = round(cx - half(y)) - 1; x <= round(cx + half(y)) + 1; x++) if (abs(x - cx) > w) p.set(x, y, abs(x - cx) < w + 1.2 ? dark(hair, 0.22) : hair) } for (let i = 0; i < 9; i++) p.set(12 + i, 37 + floor(i / 3), dark(hair, 0.3)) }
  features(p, { mid: { x: cx, y: 21.5 }, gap: 5, mouth: { x: cx, y: 31 }, skin, brow, mood: b.mood ?? 'smile', glasses: b.glasses, odd })
  return trim(outlined(p))
}

type Box = { x: number; y: number; w: number; h: number }
/** A head ready to draw, with its eyes and mouth found again from the marker colours. */
export type Head = { px: Px; eyes: Box[]; mouth: Box | null }
export function readHead(px: Px): Head {
  const seen = new Uint8Array(px.d.length), rgb = (x: number, y: number) => px.get(x, y) ? px.get(x, y) & 0xffffff : -1, isEye = (c: number) => c === EYE || c === PUPIL, eyes: Box[] = []
  for (let at = 0; at < px.d.length; at++) {
    if (seen[at] || rgb(at % px.w, floor(at / px.w)) !== EYE) continue
    let a = 99, b = 99, c = -1, d = -1; const todo = [at]; seen[at] = 1
    while (todo.length) { const i = todo.pop()!, x = i % px.w, y = floor(i / px.w); a = min(a, x); b = min(b, y); c = max(c, x); d = max(d, y); for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (isEye(rgb(u, v)) && !seen[v * px.w + u]) { seen[v * px.w + u] = 1; todo.push(v * px.w + u) } }
    if (c - a > 1 && d - b > 1) eyes.push({ x: a, y: b, w: c - a + 1, h: d - b + 1 })
  }
  let a = 99, b = 99, c = -1, d = -1; for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) if (rgb(x, y) === LIP) { a = min(a, x); b = min(b, y); c = max(c, x); d = max(d, y) }
  return { px, eyes: eyes.sort((p, q) => q.w * q.h - p.w * p.h).slice(0, 2), mouth: c < 0 ? null : { x: a, y: b, w: c - a + 1, h: d - b + 1 } }
}

// ---- poses ----
const REST = { hipX: 0, hipY: 8, lean: 0, headX: 0, headY: 0, tilt: 0, sx: 1, sy: 1, lex: 2, ley: -5, lhx: 2, lhy: -10, rex: 2, rey: -5, rhx: 2, rhy: -10, lfx: -4, lfy: 0, rfx: 4, rfy: 0 }
/** Lengths are cells. Arms (l and r): elbow `e` then hand `h`, from the shoulder, outward and up. Feet `f`: from the middle of the ground. */
type Pose = { n: typeof REST; lids?: 'shut' | 'happy' | 'cross' | 'wide' | 'half'; mouth?: 'open' | 'o' | 'grit' | 'flat' | 'big'; prop?: 'bottle' | 'bells'; front?: boolean; fx?: 'z' | 'heart' | 'star' | 'sweat' | 'shine'; eye?: [number, number]; air?: boolean }

/** `t` is seconds since the move began, `g` seconds since the person appeared. */
function pose(m: PixelMove, t: number, g: number, face: number): Pose {
  const n = { ...REST }, breathe = sin(g * 2.1), arms = (o: Partial<Record<'ex' | 'ey' | 'hx' | 'hy', number>>) => { for (const [k, v] of Object.entries(o)) { n[('l' + k) as keyof typeof n] = v; n[('r' + k) as keyof typeof n] = v } }
  n.headY = breathe > 0.3 ? 1 : 0; arms({ hy: -10 - breathe * 0.6 }); n.sy = 1 + breathe * 0.012
  switch (m) {
    case 'walk': case 'run': {
      const r = m === 'run', w = t * (r ? 13 : 8.5), s = sin(w), d = face < 0 ? -1 : 1, st = r ? 7 : 4.5, a = s * (r ? 6 : 4) * d
      n.lfx = -1.5 - s * st * d; n.rfx = 1.5 + s * st * d; n.lfy = max(0, -cos(w)) * (r ? 5 : 3); n.rfy = max(0, cos(w)) * (r ? 5 : 3)
      n.hipY = 8 + abs(cos(w)) * (r ? 3 : 1.4); n.lean = d * (r ? 3 : 1); n.headX = d * (r ? 3 : 1); n.tilt = s * 0.05 - (r ? d * 0.07 : 0); n.headY = -abs(s); n.sy = 1 + abs(cos(w)) * 0.04
      n.lex = 2 + a * 0.4; n.rex = 2 + a * 0.4; n.lhx = 1 + a; n.rhx = 1 + a
      if (r) { n.ley = n.rey = -4; n.lhx = n.rhx = 4 + a * 0.5; n.lhy = -4 + a * 0.6; n.rhy = -4 - a * 0.6 }
      return { n, eye: [d, 0], fx: r ? 'sweat' : undefined, mouth: r ? 'open' : undefined }
    }
    case 'stretch': { const k = sin(t * 1.6); arms({ ex: 9, ey: 4 }); n.lhx = 10 + k; n.lhy = 17 + k * 2; n.rhx = 10 - k; n.rhy = 17 - k * 2; n.tilt = k * 0.12; n.lean = k * 2; n.headX = k * 3; n.sy = 1.05; n.sx = 0.97; n.hipY = 9; return { n, lids: k > 0.2 ? 'happy' : 'shut', mouth: 'o' } }
    case 'drink': { const up = t % 4.2 < 3; n.rex = 7; n.rey = -3; n.rhx = up ? 2 : 6; n.rhy = up ? 4 : -4; n.tilt = up ? -0.08 : 0; n.headY = up && floor(t * 4) % 2 ? 1 : 0; return { n, prop: 'bottle', front: true, lids: up ? 'happy' : undefined, mouth: up ? 'o' : undefined } }
    case 'sit': n.hipY = 3; n.lfx = -8; n.rfx = 8; arms({ ex: 4, hx: 3, hy: -10 }); n.tilt = sin(g * 0.7) * 0.03; n.rfy = floor(t * 3) % 8 === 0 ? 2 : 0; return { n }
    case 'wave': { const k = floor(t * 7) % 2; n.rex = 8; n.rey = 0; n.rhx = 11 + k * 3; n.rhy = 9 - k; n.tilt = 0.05; n.headY += floor(t * 3.5) % 2; return { n, mouth: 'open' } }
    case 'held': { const k = sin(t * 5); n.hipY = 9; n.lean = k * -2; n.hipX = k * -3; n.lfx = -3 - k * 5; n.rfx = 3 - k * 5; n.lfy = 1 + max(0, k) * 2; n.rfy = 1 + max(0, -k) * 2; arms({ ex: 8, ey: 2, hx: 10 }); n.lhy = 7 + k * 3; n.rhy = 7 - k * 3; n.tilt = k * 0.06; n.sy = 1.07; n.sx = 0.95; return { n, lids: 'wide', mouth: 'o', air: true } }
    case 'look': n.tilt = face * -0.05; n.headX = face * 1.5; return { n, eye: [Math.sign(face), 0] }
    case 'hop': {
      const u = t % 0.95, a = u < 0.16 ? -1 : u < 0.62 ? sin((u - 0.16) / 0.46 * PI) : u < 0.78 ? -0.8 : 0
      if (a < 0) { n.hipY = 8 + a * 3; n.sy = 1 + a * 0.13; n.sx = 1 - a * 0.1; arms({ hx: 5 }) } else { n.hipY = 8 + a * 9; n.lfy = n.rfy = a * 9; n.lfx = -4 - a; n.rfx = 4 + a; n.sy = 1 + a * 0.07; arms({ ex: 2 + a * 5, ey: -5 + a * 5, hx: 2 + a * 9, hy: -10 + a * 13 }) }
      return { n, mouth: a > 0.2 ? 'open' : undefined, air: a > 0.3 }
    }
    case 'flex': { const k = floor(t * 2.4) % 2; arms({ ex: 9, ey: 1 + k, hx: 8 + k, hy: 9 + k }); n.lfx = -6; n.rfx = 6; n.hipY = 7; n.tilt = k ? 0.05 : -0.05; return { n, front: true, mouth: 'grit', fx: 'shine', lids: 'half' } }
    case 'curl': { const k = 0.5 + 0.5 * sin(t * 3.4); arms({ ex: 4, ey: -5, hx: 7 }); n.lhy = -9 + k * 11; n.rhy = 2 - k * 11; n.lean = k * 2 - 1; n.tilt = (k - 0.5) * 0.1; n.lfx = -5; n.rfx = 5; return { n, prop: 'bells', front: true, mouth: 'grit', fx: 'sweat' } }
    case 'squat': { const k = 0.5 - 0.5 * cos(t * 2.9); n.hipY = 8.5 - k * 5.5; n.lfx = -7; n.rfx = 7; arms({ ex: 3 + k * 2, ey: -4 + k * 2, hx: 3 + k * 4, hy: -9 + k * 10 }); n.sy = 1 - k * 0.07; n.sx = 1 + k * 0.05; return { n, front: true, mouth: k > 0.55 ? 'grit' : 'o', lids: k > 0.8 ? 'shut' : undefined, fx: 'sweat' } }
    case 'yawn': { const k = min(1, t * 1.6, max(0, 3.4 - t) * 2); n.sy = 1 + k * 0.09; n.tilt = -0.06 * k; n.lex = 8 * k + 2; n.ley = 5 * k - 5; n.lhx = 11 * k + 2; n.lhy = 20 * k - 10; return { n, lids: k > 0.3 ? 'shut' : 'half', mouth: k > 0.3 ? 'big' : undefined } }
    case 'nap': { const k = sin(t * 1.5); n.hipY = 3; n.lfx = -8; n.rfx = 8; arms({ hx: 1, hy: -10 }); n.headX = 2 + k; n.headY = k > 0 ? -1 : -2; n.tilt = 0.13 + k * 0.03; return { n, lids: 'shut', mouth: 'flat', fx: 'z' } }
    case 'dance': { const w = t * 5.2, k = sin(w), b = floor(w / PI) % 2; n.hipX = k * 3; n.lean = -k * 2; n.headX = k * 2; n.tilt = -k * 0.13; n.hipY = 7 + abs(cos(w)) * 1.6; n.lfx = -5; n.rfx = 5; n.lfy = b ? 2 : 0; n.rfy = b ? 0 : 2; arms({ ex: 8, hx: 11 }); n.ley = b ? 2 : -3; n.rey = b ? -3 : 2; n.lhy = b ? 13 : -4; n.rhy = b ? -4 : 13; n.sy = 1 - abs(cos(w)) * 0.04; return { n, lids: 'happy', mouth: 'open' } }
    case 'dizzy': { const w = t * 5; n.headX = cos(w) * 4; n.tilt = cos(w) * 0.12; n.headY = sin(w) * 1.5; n.hipX = -cos(w) * 2; arms({ ex: 7, ey: -2, hx: 10 }); n.lhy = sin(w) * 4 - 3; n.rhy = -sin(w) * 4 - 3; n.lfx = -6; n.rfx = 6; return { n, lids: 'cross', mouth: 'o', fx: 'star' } }
    case 'pet': { const k = floor(t * 6) % 2; n.sy = 0.93 + k * 0.03; n.sx = 1.05; n.tilt = sin(t * 5) * 0.08; n.headY = -k; arms({ hx: 4, hy: -7 }); return { n, lids: 'happy', mouth: 'open', fx: 'heart' } }
    case 'talk': { const k = floor(t * 6.5); n.headY = k % 3 === 0 ? 1 : 0; n.tilt = sin(t * 2.6) * 0.05; n.rex = 6; n.rey = -4; n.rhx = 9; n.rhy = -3 + (k % 4 < 2 ? 2 : 0); return { n, mouth: t > 2.6 ? undefined : ([undefined, 'open', 'o', 'open'] as const)[k % 4] } }
  }
  return { n }
}

const Z = ['#####', '...#.', '..#..', '.#...', '#####'], HEART = ['.#.#.', '#####', '#####', '.###.', '..#..'], STAR = ['.#.', '###', '.#.'], DROP = ['.#', '##', '##'], GLINT = ['..#..', '..#..', '#####', '..#..', '..#..']
const GROUND = ROWS - 4, MID = COLS / 2
type Extra = { still?: boolean; blink?: boolean; eye?: [number, number] }

/** Draws one picture of the person. Nothing here needs a browser. */
export function render(look: Look, head: Head, p: Pose, g: number, x: Extra = {}): Px {
  const n = p.n, out = new Px(COLS, ROWS), skin = hex(look.skin), shirt = hex(look.shirt), shorts = hex(look.shorts)
  const row = (y: number) => GROUND - y, hip = { x: MID + n.hipX, y: n.hipY }, sh = { x: hip.x + n.lean, y: n.hipY + 10.5 }
  const part = (f: (l: Px) => void) => { const l = new Px(COLS, ROWS); f(l); out.lay(l) }
  for (const s of [-1, 1]) part(l => {
    const f = s < 0 ? { x: MID + n.lfx, y: n.lfy } : { x: MID + n.rfx, y: n.rfy }, a = { x: hip.x + s * 2.8, y: hip.y + 0.5 }, e = { x: f.x, y: f.y + 2.5 }
    const short = max(0, 7 - Math.hypot(a.x - e.x, a.y - e.y)), k = { x: (a.x + e.x) / 2 + s * short * 0.5, y: (a.y + e.y) / 2 }, toe = round(f.x - (s > 0 ? 2 : 3))
    l.line(k.x, row(k.y), e.x, row(e.y), 3, s > 0 ? dark(skin, 0.12) : skin); l.line(a.x, row(a.y), k.x, row(k.y), 4, s > 0 ? dark(shorts, 0.16) : shorts)
    l.rect(toe, round(row(f.y)) - 2, 6, 2, 0xf3f5f0); l.rect(toe, round(row(f.y)), 6, 1, 0xef6a4c)
  })
  part(l => {
    for (let y = 0; y <= 11; y++) { const cx = hip.x + n.lean * y / 11, w = y < 2 || y > 9 ? 5.5 : 6, c = y < 2 ? shorts : shirt; l.rect(round(cx - w), round(row(hip.y + y)), round(w * 2), 1, c); l.rect(round(cx + w - 2), round(row(hip.y + y)), 2, 1, dark(c, 0.2)) }
    l.art(round(hip.x + n.lean * 0.5) - 2, round(row(hip.y + 8)), ['..#', '.#.', '###', '.#.', '#..'], lum(shirt) > 0.62 ? dark(shirt, 0.45) : pale(shirt, 0.62))
  })
  const arm = (s: number) => part(l => {
    const [ex, ey, hx, hy] = s < 0 ? [n.lex, n.ley, n.lhx, n.lhy] : [n.rex, n.rey, n.rhx, n.rhy], a = { x: sh.x + s * 5.5, y: sh.y - 0.5 }, e = { x: a.x + s * ex, y: a.y + ey }, h = { x: round(a.x + s * hx), y: round(row(a.y + hy)) }, c = s > 0 ? dark(skin, 0.1) : skin
    l.line(e.x, row(e.y), h.x, h.y, 3, c); l.line(a.x, row(a.y), e.x, row(e.y), 3, c); l.line(a.x, row(a.y), a.x + (e.x - a.x) * 0.55, row(a.y + (e.y - a.y) * 0.55), 4, s > 0 ? dark(shirt, 0.2) : shirt); l.rect(h.x - 1, h.y - 1, 4, 4, c)
    if (p.prop === 'bells') { l.rect(h.x - 5, h.y, 11, 2, 0x9aa7b4); for (const q of [-6, 4]) { l.rect(h.x + q, h.y - 2, 3, 6, 0x3b4654); l.rect(h.x + q, h.y - 2, 1, 6, 0x6a7888) } }
    if (p.prop === 'bottle' && s > 0) { l.rect(h.x - 2, h.y - 6, 5, 8, 0x5fb4ff); l.rect(h.x - 2, h.y - 6, 1, 8, 0xbfe2ff); l.rect(h.x - 1, h.y - 8, 3, 2, 0xffffff); l.rect(h.x - 1, h.y - 1, 4, 3, c) }
  })
  if (!p.front) { arm(-1); arm(1) }
  part(l => l.rect(round(sh.x) - 3, round(row(sh.y)) - 7, 6, 8, dark(skin, 0.2))) // neck: shows only between long hair
  // The head: squashed, tilted and never quite straight.
  const src = expression(head, p, x), W = round(src.w * n.sx), H = round(src.h * n.sy), f = x.still ? 0 : floor(g * 3.6) % 3
  const x0 = round(sh.x + n.headX - W / 2), y0 = round(row(sh.y + 0.5 + n.headY)) - H + 1
  for (let y = 0; y < H; y++) {
    const v = min(src.h - 1, floor(y * src.h / H)), band = v >> 1, jag = f && chance(band * 31 + f * 977) < 0.2 ? (chance(band * 17 + f) < 0.5 ? -1 : 1) : 0, dx = round((H * 0.35 - y) * n.tilt) + jag
    for (let i = 0; i < W; i++) { const c = src.get(min(src.w - 1, floor(i * src.w / W)), v); if (c) out.set(x0 + i + dx, y0 + y, c & 0xffffff) }
  }
  if (p.front) { arm(-1); arm(1) }
  // Little extras floating nearby.
  const side = x0 + W + round(H * 0.35 * n.tilt), beat = (o: number, len: number) => ((g + o) % len) / len
  if (p.fx === 'z') for (const o of [0, 1.3]) { const k = x.still ? 0.4 + o * 0.3 : beat(o, 2.6); part(l => l.art(min(COLS - 8, side - 1 + round(k * 7 + sin(k * 9))), y0 + 8 - round(k * 15), Z, 0xf4f8ff)) }
  if (p.fx === 'heart') for (const o of [0, 0.8]) { const k = x.still ? 0.5 : beat(o, 1.6); part(l => l.art(o ? side - 2 + round(sin(k * 6)) : x0 - 3 - round(sin(k * 6)), y0 + 9 - round(k * 13), HEART, 0xff5d73)) }
  if (p.fx === 'star') for (let i = 0; i < 3; i++) { const a = (x.still ? 0.5 : g * 5) + i * 2.1; part(l => l.art(round(x0 + W / 2 + cos(a) * 17) - 1, round(y0 - 1 + sin(a) * 3), STAR, 0xffcf3f)) }
  if (p.fx === 'sweat') { const k = x.still ? 0.2 : beat(0, 1.1); if (k < 0.7) part(l => l.art(side - 1 + round(k * 6), y0 + 7 + round((k * 4 - 1) ** 2 * 2.2), DROP, 0x7cc8ff)) }
  if (p.fx === 'shine') { const k = x.still ? 0 : floor(g * 2.4) % 2; part(l => l.art(k ? x0 - 5 : side + 1, y0 + 14, GLINT, 0xfff2b0)) }
  // A pale rim keeps the person readable on any wallpaper.
  const rim = new Px(COLS, ROWS); for (let y = 0; y < ROWS; y++) for (let i = 0; i < COLS; i++) rim.d[y * COLS + i] = out.get(i, y) || (out.get(i - 1, y) || out.get(i + 1, y) || out.get(i, y - 1) || out.get(i, y + 1) ? 0xfffdf6 | ON : 0)
  const w = p.air ? 6 : 11; for (let y = 0; y < 3; y++) for (let i = -w; i <= w; i++) if ((i / w) ** 2 + ((y - 1) / 1.6) ** 2 <= 1) { const at = (GROUND + y + 1) * COLS + MID + round(n.hipX / 2) + i; if (!rim.d[at]) rim.d[at] = SHADE }
  return rim
}

/** The head with this moment's eyes and mouth. */
function expression(h: Head, p: Pose, x: Extra): Px {
  const o = new Px(h.px.w, h.px.h, h.px.d.slice()), lids = p.lids ?? (x.blink ? 'shut' : undefined), look = x.eye ?? p.eye ?? [0, 0]
  for (const e of h.eyes) {
    const skin = around(h.px, e), cy = e.y + floor(e.h / 2)
    if (!lids || lids === 'wide' || lids === 'half') {
      const top = lids === 'half' ? 2 : 0, pw = lids === 'wide' ? 1 : 2, ph = pw + 1
      for (let j = e.y; j < e.y + e.h; j++) for (let i = e.x; i < e.x + e.w; i++) if ((h.px.get(i, j) & 0xffffff) === PUPIL) o.set(i, j, EYE)
      if (top) { o.rect(e.x, e.y, e.w, top, skin); o.rect(e.x, e.y + top, e.w, 1, INK) }
      o.rect(e.x + round((e.w - pw) / 2 * (1 + look[0])), max(e.y + top, e.y + round((e.h - ph) / 2 * (1 + look[1]))), pw, ph, PUPIL)
      continue
    }
    const ring = h.px.get(e.x - 1, cy); for (let j = e.y; j < e.y + e.h; j++) for (let i = e.x - 1; i <= e.x + e.w; i++) if (i >= e.x && i < e.x + e.w || h.px.get(i, j) === ring && (ring & 0xffffff) !== INK) o.set(i, j, skin)
    if (lids === 'shut') { o.rect(e.x, cy, e.w, 1, INK); o.set(e.x, cy + 1, INK); o.set(e.x + e.w - 1, cy + 1, INK) }
    if (lids === 'happy') for (let i = 0; i < e.w; i++) o.rect(e.x + i, cy - round(sin(i / (e.w - 1) * PI) * 2) + 1, 1, 2, INK)
    if (lids === 'cross') { const k = min(e.w, e.h); for (let i = 0; i < k; i++) { o.set(e.x + i, e.y + i, INK); o.set(e.x + k - 1 - i, e.y + i, INK) } }
  }
  const m = h.mouth
  if (m && p.mouth) {
    const skin = around(h.px, m), cx = m.x + floor(m.w / 2), y = m.y + floor(m.h / 2), hole = 0x4a1020
    for (let j = m.y; j < m.y + m.h; j++) for (let i = m.x; i < m.x + m.w; i++) if ([LIP, TEETH, TONGUE].includes(o.get(i, j) & 0xffffff)) o.set(i, j, skin)
    if (p.mouth === 'open') { o.rect(cx - 3, y - 1, 7, 3, hole); o.rect(cx - 2, y + 2, 5, 1, hole); o.rect(cx - 2, y - 1, 5, 1, TEETH); o.rect(cx - 1, y + 1, 3, 1, 0xe0566c) }
    if (p.mouth === 'o') o.rect(cx - 1, y - 1, 3, 3, hole)
    if (p.mouth === 'big') { o.rect(cx - 3, y - 3, 7, 6, hole); o.rect(cx - 2, y - 4, 5, 8, hole); o.rect(cx - 2, y + 1, 5, 2, 0xe0566c) }
    if (p.mouth === 'grit') { o.rect(cx - 4, y - 1, 9, 4, INK); o.rect(cx - 3, y, 7, 2, TEETH); for (const i of [-1, 1]) o.rect(cx + i, y, 1, 2, 0xb9b2a4) }
    if (p.mouth === 'flat') o.rect(cx - 2, y, 5, 1, LIP)
  }
  return o
}
/** The skin next to a feature, so covering it leaves no patch of the wrong colour. */
function around(p: Px, b: Box) {
  const tally = new Map<number, number>(), skip = [INK, LIP, TEETH, EYE, PUPIL, TONGUE]
  for (let x = b.x; x < b.x + b.w; x++) for (const [y, k] of [[b.y + b.h, 2], [b.y + b.h + 1, 2], [b.y - 1, 1]]) { const c = p.get(x, y); if (c && !skip.includes(c & 0xffffff)) tally.set(c, (tally.get(c) ?? 0) + k) }
  return ([...tally].sort((a, c) => c[1] - a[1])[0]?.[0] ?? hex(PLAIN.skin)) & 0xffffff
}

/** RGBA bytes for a canvas. */
export function bytes(p: Px) { const o = new Uint8ClampedArray(p.d.length * 4); p.d.forEach((c, i) => { if (c === SHADE) o[i * 4 + 3] = 70; else if (c) { o[i * 4] = (c >> 16) & 255; o[i * 4 + 1] = (c >> 8) & 255; o[i * 4 + 2] = c & 255; o[i * 4 + 3] = 255 } }); return o }
export const plainHead = (l: Look) => readHead(buildHead({ skin: l.skin, hair: l.hair, style: 'short' }))
/** One still picture, for tests. */
export const snap = (look: Look, head: Head, m: PixelMove, t: number, face = 0) => render(look, head, pose(m, t, t, face), t)

/** Reads a head picture back into cells. Anything but a small PNG is refused. */
export async function openHead(url: string | null): Promise<Head | null> {
  if (!url || url.length > 40000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(url)) return null
  try {
    const i = new Image(); i.src = url; await i.decode()
    const w = i.naturalWidth, h = i.naturalHeight; if (w > 48 || h > 48 || w < 8 || h < 8) return null
    const c = document.createElement('canvas'); c.width = w; c.height = h; const k = c.getContext('2d', { willReadFrequently: true })!; k.drawImage(i, 0, 0)
    const b = k.getImageData(0, 0, w, h).data, p = new Px(w, h); for (let j = 0; j < p.d.length; j++) if (b[j * 4 + 3] > 127) p.d[j] = ON | b[j * 4] << 16 | b[j * 4 + 1] << 8 | b[j * 4 + 2]
    return readHead(p)
  } catch { return null }
}

/** The person on a canvas. Set `move`, `face()` and `eye`, then `start()`. */
export class PixelPerson {
  private small = document.createElement('canvas'); private c: CanvasRenderingContext2D; private s: CanvasRenderingContext2D
  private look = PLAIN; private head = plainHead(PLAIN); private to: PixelMove = 'idle'; private t0 = 0; private g = 0; private last = 0; private n: Pose['n'] | null = null; private toward = 0; private blinkAt = 2; private ask = 0
  /** Where the eyes point, -1 to 1 each way. Null looks straight ahead. */
  eye: [number, number] | null = null
  private canvas: HTMLCanvasElement; private calm: boolean
  constructor(canvas: HTMLCanvasElement, h: number, calm = false) {
    this.canvas = canvas; this.calm = calm; const dpr = devicePixelRatio || 1, cell = max(1, round(h * dpr / TALL - 0.2))
    canvas.width = COLS * cell; canvas.height = ROWS * cell; canvas.style.width = canvas.width / dpr + 'px'; canvas.style.height = canvas.height / dpr + 'px'
    this.small.width = COLS; this.small.height = ROWS; this.c = canvas.getContext('2d')!; this.s = this.small.getContext('2d')!
  }
  get move() { return this.to }
  set move(m: PixelMove) { if (m !== this.to) { this.to = m; this.t0 = this.g; if (this.calm) this.draw() } }
  /** 1 looks and walks right, -1 left, 0 straight ahead. */
  face(v: number) { this.toward = v; if (this.calm) this.draw() }
  async wear(l: Look | null) { const mine = ++this.ask, look = l ?? PLAIN, head = await openHead(look.head) ?? plainHead(look); if (mine !== this.ask) return; this.look = look; this.head = head; this.draw() }
  frame(now: number) { this.g += min(0.25, (now - (this.last || now)) / 1000); this.last = now; this.draw() }
  private draw() {
    const p = pose(this.to, this.calm ? 1.4 : this.g - this.t0, this.calm ? 0 : this.g, this.toward)
    if (this.n && !this.calm) { const k = this.to === 'hop' ? 0.85 : 0.6; for (const q of Object.keys(p.n) as (keyof Pose['n'])[]) p.n[q] = this.n[q] + (p.n[q] - this.n[q]) * k }
    this.n = p.n
    if (this.g > this.blinkAt + 0.16) this.blinkAt = this.g + (chance(floor(this.g * 10)) < 0.2 ? 0.25 : 1.8 + chance(floor(this.g * 7)) * 3.4)
    const px = render(this.look, this.head, p, this.g, { still: this.calm, blink: !this.calm && this.g > this.blinkAt, eye: p.eye ? undefined : this.eye ?? undefined })
    this.s.putImageData(new ImageData(bytes(px), COLS, ROWS), 0, 0)
    this.c.imageSmoothingEnabled = false; this.c.clearRect(0, 0, this.canvas.width, this.canvas.height); this.c.drawImage(this.small, 0, 0, this.canvas.width, this.canvas.height)
  }
  /** About 14 pictures a second, which is what makes it look like a sprite. Returns a function that stops it. */
  start() { if (this.calm) { this.draw(); return () => { } } let id = 0, was = 0; const go = (n: number) => { id = requestAnimationFrame(go); if (n - was < 70 || !this.canvas.offsetParent) return; was = n; this.frame(n) }; id = requestAnimationFrame(go); return () => cancelAnimationFrame(id) }
}
