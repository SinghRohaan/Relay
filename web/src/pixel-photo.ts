// Photo to pixel head. Everything here runs in the browser: the photo is never sent or saved anywhere.
import { css, dark, EYE, features, INK, LIP, lum, mix, outlined, pale, PUPIL, Px, TEETH, TONGUE, trim, chance, type Mood } from '../../shared/pixel.ts'

/** Where the face is: the point between the eyes, how far apart they are, and how much the head leans. Photo pixels. */
export type Fit = { x: number; y: number; eyes: number; lean: number; mouth?: { x: number; y: number } }
export type Photo = { canvas: HTMLCanvasElement; fit: Fit; found: boolean; mask: ImageData | null }
export type Style = { seed: number; mood: Mood; shape: 'wide' | 'egg' | 'long'; glasses: boolean | null }
export type Made = { px: Px; skin: string; hair: string; shirt: string | null; glasses: boolean }

const files = import.meta.glob(['../../node_modules/@mediapipe/face_detection/*.{js,wasm,data,binarypb,tflite}', '../../node_modules/@mediapipe/selfie_segmentation/*.{js,wasm,data,binarypb,tflite}', '!**/*full*', '!**/*landscape*'], { query: '?url&no-inline', import: 'default', eager: true }) as Record<string, string>
const local = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.split('/').pop()!, v]))
type Result = { detections?: { boundingBox: { width: number; height: number }; landmarks: { x: number; y: number }[] }[]; segmentationMask?: CanvasImageSource }
type Solution = { setOptions(o: object): void; onResults(f: (r: Result) => void): void; send(i: { image: HTMLCanvasElement }): Promise<void>; close(): Promise<void> }
const script = (src: string) => new Promise<void>((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s) })
const ready = new Map<string, Promise<Solution>>()
async function load(name: string, file: string, options: object) { await script(local[file]); const S = (window as unknown as Record<string, new (o: object) => Solution>)[name], s = new S({ locateFile: (f: string) => local[f] ?? f }); s.setOptions(options); return s }
/** Runs one MediaPipe model on one picture, from files served with the app. The model loads once, the first time it is needed. */
async function ask(name: 'FaceDetection' | 'SelfieSegmentation', file: string, options: object, image: HTMLCanvasElement): Promise<Result> {
  if (!ready.has(name)) ready.set(name, load(name, file, options))
  try { const s = await ready.get(name)!; let out: Result = {}; s.onResults(r => { out = r.segmentationMask ? { segmentationMask: copy(r.segmentationMask, image.width, image.height) } : r }); await s.send({ image }); return out } catch (e) { ready.delete(name); throw e }
}
/** The largest face in a picture. */
async function face(image: HTMLCanvasElement): Promise<Fit | null> {
  const { detections = [] } = await soon(ask('FaceDetection', 'face_detection.js', { model: 'short', minDetectionConfidence: 0.5, selfieMode: false }, image), 20000)
  const d = detections.sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height)[0]; if (!d) return null
  const [a, b, , mouth] = d.landmarks.map(l => ({ x: l.x * image.width, y: l.y * image.height })), [l, r] = a.x < b.x ? [a, b] : [b, a]
  // Someone looking sideways has eyes close together, so the width of the face sets a lower limit.
  return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, eyes: Math.max(Math.hypot(r.x - l.x, r.y - l.y), d.boundingBox.width * image.width * 0.36), lean: Math.atan2(r.y - l.y, r.x - l.x), mouth }
}
const board = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c }
const copy = (i: CanvasImageSource, w: number, h: number) => { const c = board(w, h); c.getContext('2d')!.drawImage(i, 0, 0, w, h); return c }
const soon = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('Took too long')), ms))])

/** Opens a picture from a file. Turns it the right way up and shrinks very large ones. */
export async function openPhoto(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try { const i = new Image(); i.src = url; await i.decode(); return shrink(i, i.naturalWidth, i.naturalHeight) } finally { URL.revokeObjectURL(url) }
}
export function shrink(i: CanvasImageSource, w: number, h: number, flip = false) {
  if (w < 40 || h < 40) throw new Error('too small')
  const k = Math.min(1, 1000 / Math.max(w, h)), c = board(w * k, h * k), g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  if (flip) { g.translate(c.width, 0); g.scale(-1, 1) } g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return c
}
/** Finds the face and cuts the person out. Either step may fail; the rest still works without it. */
export async function study(canvas: HTMLCanvasElement): Promise<Photo> {
  let fit: Fit = { x: canvas.width / 2, y: canvas.height * 0.42, eyes: Math.min(canvas.width, canvas.height) * 0.16, lean: 0 }, found = false, mask: ImageData | null = null
  try {
    const rough = await face(canvas)
    if (rough && rough.eyes > 8) { // look again up close, with the head upright: small or tilted faces come out much more exact
      fit = rough; found = true
      const c = board(480, 480), g = c.getContext('2d')!, k = 90 / rough.eyes, cos = Math.cos(rough.lean) / k, sin = Math.sin(rough.lean) / k; g.translate(240, 215); g.rotate(-rough.lean); g.scale(k, k); g.drawImage(canvas, -rough.x, -rough.y)
      const f = await face(c), back = (q: { x: number; y: number }) => ({ x: rough.x + (q.x - 240) * cos - (q.y - 215) * sin, y: rough.y + (q.x - 240) * sin + (q.y - 215) * cos })
      if (f && Math.hypot(f.x - 240, f.y - 215) < 90) fit = { ...back(f), eyes: f.eyes / k, lean: rough.lean + f.lean, mouth: f.mouth && back(f.mouth) }
    }
  } catch (e) { console.warn('Face finder unavailable:', (e as Error).message) }
  try { const { segmentationMask: m } = await soon(ask('SelfieSegmentation', 'selfie_segmentation.js', { modelSelection: 0, selfieMode: false }, canvas), 20000); if (m) mask = (m as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height) } catch (e) { console.warn('Cut-out unavailable:', (e as Error).message) }
  return { canvas, fit, found, mask }
}

// The head is worked out in a small upright picture where the eyes are always in the same place, U pixels apart.
const U = 40, W = 6 * U, H = 7.4 * U, CX = W / 2, CY = 3.4 * U
type RGB = [number, number, number]
const far = (a: RGB, b: RGB) => { const r = (a[0] + b[0]) / 2, d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; return Math.sqrt((2 + r / 256) * d[0] ** 2 + 4 * d[1] ** 2 + (2 + (255 - r) / 256) * d[2] ** 2) / 3 } // roughly how different two colours look
const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1] ?? 0, mid = (v: RGB[]): RGB => [0, 1, 2].map(k => median(v.map(c => c[k]))) as RGB
const num = (c: RGB) => Math.round(c[0]) << 16 | Math.round(c[1]) << 8 | Math.round(c[2]), rgb = (n: number): RGB => [(n >> 16) & 255, (n >> 8) & 255, n & 255]
function groups(v: RGB[], k: number): RGB[] { // k-means, started from colours that are far apart
  if (!v.length) return []
  const c: RGB[] = [mid(v)]; while (c.length < k) { let best = v[0], d = -1; for (const x of v) { const m = Math.min(...c.map(y => far(x, y))); if (m > d) { d = m; best = x } } if (d < 6) break; c.push([...best]) }
  for (let n = 0; n < 8; n++) { const s = c.map(() => [0, 0, 0, 0]); for (const x of v) { let b = 0, d = 1e9; c.forEach((y, i) => { const q = far(x, y); if (q < d) { d = q; b = i } }); s[b][0] += x[0]; s[b][1] += x[1]; s[b][2] += x[2]; s[b][3]++ } s.forEach((q, i) => { if (q[3]) c[i] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]] }) }
  return c
}

export function makeHead(photo: Photo, style: Style): Made {
  const { fit, mask } = photo, k = U / fit.eyes
  const lay = (src: CanvasImageSource) => { const c = board(W, H), g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.translate(CX, CY); g.rotate(-fit.lean); g.scale(k, k); g.drawImage(src, -fit.x, -fit.y); return g.getImageData(0, 0, W, H).data }
  const pic = lay(photo.canvas), at = (x: number, y: number): RGB => { const i = (Math.max(0, Math.min(H - 1, y | 0)) * W + Math.max(0, Math.min(W - 1, x | 0))) * 4; return [pic[i], pic[i + 1], pic[i + 2]] }
  const real = (x: number, y: number) => pic[((y | 0) * W + (x | 0)) * 4 + 3] > 200
  const patch = (x: number, y: number, r: number) => { const v: RGB[] = []; for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) v.push(at(CX + x * U + i, CY + y * U + j)); return v }
  const skin = mid([...patch(-0.5, 0.62, 4), ...patch(0.5, 0.62, 4), ...patch(-0.28, 0.5, 4), ...patch(0.28, 0.5, 4), ...patch(0, 0.3, 4), ...patch(0, -0.5, 4)]), S = lum(num(skin))

  // 1. Which pixels are this person at all?
  const inside = new Uint8Array(W * H), oval = (x: number, y: number, rx: number, up: number, down: number) => ((x - CX) / U / rx) ** 2 + ((y - CY) / U / (y < CY ? up : down)) ** 2
  let ok = false
  if (mask) { const c = board(mask.width, mask.height); c.getContext('2d')!.putImageData(mask, 0, 0); const m = lay(c); let n = 0, core = 0; for (let i = 0; i < W * H; i++) { const y = i / W | 0, x = i % W; if (m[i * 4 + 3] > 120) inside[i] = 1; if (oval(x, y, 0.9, 1, 1.5) < 1) { core++; n += inside[i] } } ok = n > core * 0.8 }
  if (!ok) { // Without a good cut-out, compare each pixel with colours that are surely background or surely head.
    const back: RGB[] = [], head: RGB[] = []
    for (let y = 0; y < CY + 1.2 * U; y += 5) for (let x = 0; x < W; x += 5) { if (!real(x, y)) continue; const o = oval(x, y, 2.3, 2.9, 2.6); if (o > 1) back.push(at(x, y)); else if (oval(x, y, 1, 1.2, 1.6) < 1) head.push(at(x, y)) }
    const b = groups(back, 7), h = groups(head, 6)
    for (let i = 0; i < W * H; i++) { const y = i / W | 0, x = i % W, o = oval(x, y, 1.02, 1.3, 1.8), c = at(x, y), near = (g: RGB[]) => Math.min(99, ...g.map(q => far(c, q))); inside[i] = +(o < 1 || (oval(x, y, 1.75, 2.6, 2.3) < 1 && b.length > 0 && near(h) < near(b) * 0.7)) }
  }
  for (let i = 0; i < W * H; i++) if (!real(i % W, i / W | 0)) inside[i] = 0
  smooth(inside, 3)

  // 2. Hair (or a scarf or turban) is whatever covers the top of the head and is not skin.
  const crown: RGB[] = []
  for (let x = CX - 0.8 * U; x < CX + 0.8 * U; x += 2) { let y = 0; while (y < CY - 0.8 * U && !inside[y * W + (x | 0)]) y++; for (let j = y + 0.12 * U; j < y + 0.42 * U && j < CY - 0.75 * U; j += 2) crown.push(at(x, j)) }
  const top = mid(crown.length ? crown : [skin]), bald = far(top, skin) < 26 || !crown.length, hair = bald ? rgb(dark(num(skin), 0.62)) : top, tufts = bald ? [] : groups(crown, 3).filter(c => far(c, skin) > 24)
  const hairy = (c: RGB) => tufts.some(t => far(c, t) < 26) && far(c, skin) > 22

  // 3. Keep the head, drop neck and shoulders. Hair may hang below the chin.
  const chin = 1.92
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!inside[i]) continue
    const u = (x - CX) / U, v = (y - CY) / U; if (Math.abs(u) > 2.35 || v < -3.3) { inside[i] = 0; continue }
    if (v < 0.35) continue
    const jaw = v > chin ? 0 : 1.28 * Math.sqrt(1 - Math.max(0, (v - 0.35) / (chin - 0.35)) ** 2.4)
    if (Math.abs(u) > jaw && !(v < 2.45 && Math.abs(u) < 1.95 && hairy(at(x, y)))) inside[i] = 0
  }
  smooth(inside, 4); whole(inside)
  let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let i = 0; i < W * H; i++) if (inside[i]) { const x = i % W, y = i / W | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }

  // 4. Shrink it to a funny shape: the face wider and the forehead shorter than in life.
  const bw = (x1 - x0) / U, bh = (y1 - y0) / U, cell = Math.max(bw / 31, bh / 34 * 0.92, 0.088), cw = Math.min(31, Math.round(bw / cell * (style.shape === 'long' ? 0.92 : 1.06))), ch = Math.min(style.shape === 'long' ? 34 : 32, Math.round(bh / cell * (style.shape === 'long' ? 1 : 0.92)))
  const wide = (v: number) => style.shape === 'wide' ? 1 + 0.17 * Math.exp(-(((v - 0.95) / 0.7) ** 2)) - 0.07 * Math.exp(-(((v + 1.5) / 0.8) ** 2)) : style.shape === 'egg' ? 1.12 - 0.13 * Math.max(0, Math.min(1, (v + 1.2) / 3)) - 0.06 : 1
  const PAD = 3, p = new Px(cw + PAD * 2, ch + PAD * 2), sx = (x1 - x0 + 1) / cw, sy = (y1 - y0 + 1) / ch, hx = CX
  const from = (i: number, j: number) => { const y = y0 + (j - PAD) * sy, x = x0 + (i - PAD) * sx; return [hx + (x - hx) / wide((y - CY) / U), y] as const }
  const cells: (RGB | null)[] = Array(p.w * p.h).fill(null)
  for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) {
    let n = 0, m = 0, r = 0, g = 0, b = 0; for (let q = 0; q < 5; q++) for (let s = 0; s < 5; s++) { const [x, y] = from(i + (s + 0.5) / 5, j + (q + 0.5) / 5); n++; if (x < 0 || y < 0 || x >= W || y >= H || !inside[(y | 0) * W + (x | 0)]) continue; const c = at(x, y); m++; r += c[0]; g += c[1]; b += c[2] }
    const wobble = (chance(j * 97 + i * 13 + style.seed * 7919) - 0.5) * 0.5 // an uneven edge, on purpose
    if (m / n > 0.5 + wobble) cells[j * p.w + i] = [r / m, g / m, b / m]
  }
  // 5. Few, strong colours. Contrast grows around this person's own skin tone, so nobody comes out lighter or darker.
  const punch = (c: RGB): RGB => { const l = lum(num(c)), t = l < S ? Math.max(l * 0.86, 0.075, S + (l - S) * 1.25) : S + (l - S) * 1.3, grey = l * 255; return c.map(v => Math.max(0, Math.min(255, (grey + (v - grey) * 1.14) * (l > 0.02 ? t / l : 1) + (l > 0.02 ? 0 : 14)))) as RGB }
  const solid = cells.filter(c => c !== null).map(punch), pal = groups(solid, 11), nearest = (c: RGB) => pal.reduce((a, b) => far(c, b) < far(c, a) ? b : a)
  cells.forEach((c, i) => { if (c) { const v = num(nearest(punch(c))); p.d[i] = 0x1000000 | (v === EYE || v === PUPIL || v === LIP || v === TEETH || v === TONGUE || v === INK ? v ^ 0x010101 : v) } })
  tidy(p)
  if (!bald) { const crownTone = num(punch(top)); for (let i = PAD + 3; i < p.w * 0.62; i++) { let j = 0; while (j < p.h && !p.get(i, j)) j++; for (let q = j + 2; q < j + 4; q++) if (far(rgb(p.get(i, q)), rgb(crownTone)) < 20) p.set(i, q, pale(p.get(i, q) & 0xffffff, 0.17)) } } // a shine, so dark hair keeps its shape

  // 6. Cartoon features, where the real ones are.
  const to = (x: number, y: number) => { const v = (y - CY) / U; return { x: PAD + (hx + (x - hx) * wide(v) - x0) / sx - 0.5, y: PAD + (y - y0) / sy - 0.5 } }
  const e = to(CX, CY), side = to(CX + U / 2, CY), seen = fit.mouth ? { x: (fit.mouth.x - fit.x) * k, y: (fit.mouth.y - fit.y) * k } : null
  const my = seen ? -seen.x * Math.sin(fit.lean) + seen.y * Math.cos(fit.lean) : 1.12 * U, mx = seen ? seen.x * Math.cos(fit.lean) + seen.y * Math.sin(fit.lean) : 0, mouth = to(CX + Math.max(-0.4 * U, Math.min(0.4 * U, mx)), CY + Math.max(0.85 * U, Math.min(1.35 * U, my)))
  const eyeLight = [...patch(-0.5, 0, 9), ...patch(0.5, 0, 9)].map(c => lum(num(c))), shades = median(eyeLight) < S * 0.42 && eyeLight.filter(l => l > S * 0.7).length < eyeLight.length * 0.12
  const bridge = [-0.1, 0, 0.1].filter(u => { for (let y = CY - 0.22 * U; y < CY + 0.16 * U; y++) if (lum(num(mid([at(CX + u * U, y), at(CX + u * U - 1, y), at(CX + u * U + 1, y)]))) < S * 0.6) return true; return false }).length, glasses = style.glasses ?? (!shades && bridge > 1) // a dark line across the nose
  const browy = [...patch(-0.5, -0.4, 6), ...patch(0.5, -0.4, 6)].sort((a, b) => lum(num(a)) - lum(num(b))), brow = browy[browy.length >> 3], tone = num(punch(skin))
  const ink = lum(num(brow)) < S * 0.75 ? dark(num(brow), 0.25) : dark(mix(num(hair), num(skin), 0.2), 0.3)
  if (!shades) features(p, { mid: e, gap: Math.max(4.4, Math.min(6.4, side.x - e.x)), mouth, skin: tone, brow: ink, mood: style.mood, glasses, odd: style.seed })
  else features(p, { mid: e, gap: 5, mouth, skin: tone, brow: ink, mood: style.mood, eyes: false, odd: style.seed })
  // 7. A shirt colour for the body, if the photo shows one.
  const torso: RGB[] = []; for (let y = CY + 3 * U; y < H; y += 3) for (let x = CX - 0.9 * U; x < CX + 0.9 * U; x += 3) if (real(x, y)) { const c = at(x, y); if (far(c, skin) > 26) torso.push(c) }
  let shirt: string | null = null; if (torso.length > 90) { const c = mid(torso), l = lum(num(c)), grey = l * 255; shirt = css(num(c.map(v => Math.max(26, Math.min(238, grey + (v - grey) * 1.5))) as RGB)) }
  return { px: trim(outlined(p)), skin: css(tone), hair: css(bald ? num(hair) : num(punch(hair))), shirt, glasses }
}
/** Rounds off noise in a yes/no picture. */
function smooth(m: Uint8Array, r: number) {
  const sum = new Uint32Array((W + 1) * (H + 1)); for (let y = 0; y < H; y++) for (let x = 0, line = 0; x < W; x++) { line += m[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + line }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = Math.max(0, x - r), b = Math.min(W, x + r + 1), c = Math.max(0, y - r), d = Math.min(H, y + r + 1); m[y * W + x] = +((sum[d * (W + 1) + b] - sum[c * (W + 1) + b] - sum[d * (W + 1) + a] + sum[c * (W + 1) + a]) * 2 > (b - a) * (d - c)) }
}
/** Keeps only the piece that holds the face, and fills holes in it. */
function whole(m: Uint8Array) {
  const flood = (starts: number[], v: number) => { const seen = new Uint8Array(m.length), todo = starts.filter(i => m[i] === v); todo.forEach(i => { seen[i] = 1 }); while (todo.length) { const i = todo.pop()!, x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < m.length && m[j] === v && !seen[j]) { seen[j] = 1; todo.push(j) } } return seen }
  const face = flood([(CY + 0.5 * U | 0) * W + CX], 1), rim = [...Array(W).keys(), ...Array.from({ length: H }, (_, y) => y * W), ...Array.from({ length: H }, (_, y) => y * W + W - 1)]
  m.set(face); const out = flood(rim, 0); for (let i = 0; i < m.length; i++) if (!m[i] && !out[i]) m[i] = 1
}
/** Lone odd pixels take the colour most of their neighbours have. */
function tidy(p: Px) {
  const d = p.d.slice(); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const c = d[y * p.w + x], n = new Map<number, number>(); let same = 0, all = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) { const v = x + i < 0 || y + j < 0 || x + i >= p.w || y + j >= p.h ? 0 : d[(y + j) * p.w + x + i]; if (!v) continue; all++; if (v === c) same++; n.set(v, (n.get(v) ?? 0) + 1) }
    if (c && all < 2) p.d[y * p.w + x] = 0; else if (c && same < 2 && n.size) p.d[y * p.w + x] = [...n].sort((a, b) => b[1] - a[1])[0][0]
  }
}
/** A head as a tiny PNG, one picture pixel per cell. */
export function picture(p: Px) { const c = board(p.w, p.h), d = new ImageData(p.w, p.h); p.d.forEach((v, i) => { if (v) d.data.set([(v >> 16) & 255, (v >> 8) & 255, v & 255, 255], i * 4) }); c.getContext('2d')!.putImageData(d, 0, 0); return c.toDataURL('image/png') }
