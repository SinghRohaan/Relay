// The athlete: a posed skeleton drawn as a flat pictogram on a 2D canvas. No model files, no WebGL.
export type Move = 'idle' | 'walk' | 'run' | 'stretch' | 'drink' | 'sit' | 'wave' | 'held'
type V = [number, number, number]

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
/** Direction of a limb: `f` swings it forward, `o` lifts it out to the side. Zero hangs straight down. */
const dir = (f: number, o: number, len: number): V => [Math.sin(f) * Math.cos(o) * len, -Math.cos(f) * Math.cos(o) * len, Math.sin(o) * len]

type Angles = {
  lean: number; bob: number; twist: number; nod: number; tilt: number
  arm: [f: number, o: number, bend: number][]; leg: [f: number, o: number, bend: number][]
}
const { sin, cos, PI, max } = Math

function angles(m: Move, t: number): Angles {
  const b = sin(t * 1.7)
  const rest: Angles = { lean: 0.015, bob: b * 0.005 - 0.006, twist: 0.05, nod: 0, tilt: 0.025 + sin(t * 0.6) * 0.012, arm: [[0.02 + b * 0.02, -0.16, 0.28], [0.1 + b * 0.02, 0.2, 0.34]], leg: [[-0.02, -0.05, 0.03], [0.14, 0.13, 0.24]] }
  if (m === 'walk' || m === 'run') {
    const r = m === 'run', w = t * (r ? 10.5 : 6.2), a = r ? 0.85 : 0.48, s = sin(w)
    return {
      lean: r ? 0.2 : 0.06, bob: Math.abs(cos(w)) * (r ? 0.06 : 0.022) - (r ? 0.03 : 0.01), twist: s * (r ? 0.16 : 0.1), nod: 0, tilt: 0,
      arm: [[-s * a * 0.95, -0.12, r ? 1.55 : 0.45], [s * a * 0.95, 0.12, r ? 1.55 : 0.45]],
      leg: [[s * a + (r ? 0.12 : 0), -0.03, max(0, cos(w)) * (r ? 1.7 : 0.95) + 0.08], [-s * a + (r ? 0.12 : 0), 0.03, max(0, -cos(w)) * (r ? 1.7 : 0.95) + 0.08]],
    }
  }
  if (m === 'stretch') { const s = sin(t * 1.3) * 0.13; return { ...rest, bob: 0.012, tilt: s, twist: 0, lean: 0, arm: [[0.12, -2.8 + s, 0.12], [0.12, 2.8 + s, 0.12]], leg: [[0, -0.16, 0.02], [0, 0.16, 0.02]] } }
  if (m === 'drink') { const k = 0.5 + 0.5 * sin(t * 1.5); return { ...rest, nod: -0.16 - k * 0.1, arm: [rest.arm[0], [1.4 + k * 0.05, -0.32, 2.05 + k * 0.08]] } }
  if (m === 'wave') return { ...rest, arm: [rest.arm[0], [0.1, 2.05, -0.75 + sin(t * 6) * 0.3]] }
  if (m === 'sit') return { ...rest, bob: -0.41 + b * 0.005, lean: 0.03, arm: [[0.6, -0.1, 0.65], [0.6, 0.1, 0.65]], leg: [[1.5, -0.1, 1.5], [1.5, 0.1, 1.5]] }
  if (m === 'held') { const s = sin(t * 4) * 0.12; return { ...rest, bob: 0.05, tilt: s * 0.5, arm: [[0.2, -1.0 + s, 0.5], [0.2, 1.0 + s, 0.5]], leg: [[0.15 + s, -0.16, 0.45], [-0.15 + s, 0.16, 0.6]] } }
  return rest
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k
function blend(a: Angles, b: Angles, k: number): Angles {
  const l = (x: [number, number, number], y: [number, number, number]) => x.map((v, i) => mix(v, y[i], k)) as [number, number, number]
  return { lean: mix(a.lean, b.lean, k), bob: mix(a.bob, b.bob, k), twist: mix(a.twist, b.twist, k), nod: mix(a.nod, b.nod, k), tilt: mix(a.tilt, b.tilt, k), arm: a.arm.map((x, i) => l(x, b.arm[i])), leg: a.leg.map((x, i) => l(x, b.leg[i])) }
}

/** Joints in metres. x is forward, y is up, z is to the figure's side. */
function joints(a: Angles) {
  const hip: V = [0, 0.94 + a.bob, 0]
  const up = (h: number): V => add(hip, [sin(a.lean) * h, cos(a.lean) * cos(a.tilt) * h, sin(a.tilt) * h])
  const chest = up(0.36), neck = up(0.53), head = add(neck, [0.025 + sin(-a.nod) * -0.03, 0.155, sin(a.tilt) * 0.05])
  const out: V[] = [hip, chest, neck, head]
  a.arm.forEach(([f, o, bend], i) => {
    const s = i ? 1 : -1, sh = add(up(0.475), [sin(a.twist) * 0.17 * s, 0, cos(a.twist) * 0.172 * s])
    const lift = Math.abs(o) > 1.2
    const el = add(sh, dir(f + a.lean, o, 0.285)), wr = add(el, lift ? dir(f, o - s * bend, 0.26) : dir(f + a.lean + bend, o * 0.4, 0.26))
    out.push(sh, el, wr)
  })
  a.leg.forEach(([f, o, bend], i) => {
    const s = i ? 1 : -1, h = add(hip, [-sin(a.twist) * 0.09 * s, -0.03, 0.092 * s])
    const kn = add(h, dir(f, o, 0.43)), an = add(kn, dir(f - bend, o * 0.5, 0.42))
    const p = f - bend, toe = add(an, [cos(p * 0.55) * 0.15, -0.045 + sin(p * 0.55) * 0.13, 0.012 * s])
    out.push(h, kn, an, toe)
  })
  return out // 4 + 3*2 + 4*2 = 18
}

type P = { x: number; y: number }
const NEAR = ['#A9F6D0', '#3FD598', '#0E7A4E'] as const
const DEEP = ['#6FDDAF', '#23A873', '#0A5E3C'] as const
const FAR = ['#9DB5FF', '#4F7BFF', '#2D4FCC'] as const

export class Figure {
  private c: CanvasRenderingContext2D
  private from: Move = 'idle'; private to: Move = 'idle'; private k = 1
  private yaw = 0; private yawTo = 0; private last = 0; private t = 0; private bottle = 0; private ground = 1
  constructor(private canvas: HTMLCanvasElement) { this.c = canvas.getContext('2d')! }
  set move(m: Move) { if (m !== this.to) { this.from = this.to; this.to = m; this.k = 0 } }
  get move() { return this.to }
  /** 0 faces the viewer, 1 walks right, -1 walks left. */
  face(v: number, now = false) { this.yawTo = v; if (now) this.yaw = v }

  frame(now: number) {
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; this.t += dt
    this.k = Math.min(1, this.k + dt * 3.4)
    this.yaw += (this.yawTo - this.yaw) * Math.min(1, dt * 9)
    this.bottle += ((this.to === 'drink' ? 1 : 0) - this.bottle) * Math.min(1, dt * 6)
    this.ground += ((this.to === 'held' ? 0 : 1) - this.ground) * Math.min(1, dt * 8)
    this.draw(joints(blend(angles(this.from, this.t), angles(this.to, this.t), this.k * this.k * (3 - 2 * this.k))))
  }

  private draw(j: V[]) {
    const { c, canvas: { width: W, height: H } } = this
    const u = H / 2.12, a = this.yaw * 1.32, sa = sin(a), ca = cos(a)
    const p = (v: V): P => ({ x: W / 2 + (v[0] * sa - v[2] * ca) * u, y: H - 0.075 * u - v[1] * u })
    const near = (v: V) => v[0] * ca + v[2] * sa // toward the viewer
    c.clearRect(0, 0, W, H)
    const grad = (g: readonly string[]) => { const s = c.createLinearGradient(W * 0.68, H * 0.05, W * 0.36, H * 0.95); g.forEach((x, i) => s.addColorStop(i / 2, x)); return s }
    const green = grad(NEAR), far = grad(Math.abs(sa) > 0.75 ? FAR : DEEP)

    if (this.ground > 0.02) {
      c.save(); c.translate(W / 2, H - 0.045 * u); c.scale(1, 0.17)
      const s = c.createRadialGradient(0, 0, 0, 0, 0, 0.36 * u); s.addColorStop(0, `rgba(6,35,26,${0.3 * this.ground})`); s.addColorStop(1, 'rgba(6,35,26,0)')
      c.fillStyle = s; c.beginPath(); c.arc(0, 0, 0.36 * u, 0, 7); c.fill(); c.restore()
    }
    // A tapered limb is the outline around two circles.
    const limb = (A: P, B: P, ra: number, rb: number, fill: CanvasGradient | string) => {
      const d = Math.hypot(B.x - A.x, B.y - A.y) || 1e-4, th = Math.atan2(B.y - A.y, B.x - A.x), be = Math.acos(Math.max(-1, Math.min(1, (ra - rb) * u / d)))
      c.fillStyle = fill; c.beginPath()
      c.arc(A.x, A.y, ra * u, th + be, th - be + 2 * PI); c.arc(B.x, B.y, rb * u, th - be, th + be); c.closePath(); c.fill()
    }
    const [hip, , , head] = j
    const parts: { z: number; go: (fill: CanvasGradient) => void }[] = []
    for (const s of [0, 1]) {
      const [sh, el, wr] = [4, 5, 6].map(i => j[i + s * 3]), [h, kn, an, toe] = [10, 11, 12, 13].map(i => j[i + s * 4])
      parts.push({ z: near(sh) * 2, go: f => {
        limb(p(sh), p(el), 0.062, 0.05, f); limb(p(el), p(wr), 0.05, 0.036, f)
        if (s && this.bottle > 0.05) { const w = p(wr), hd = p(head), d = Math.hypot(hd.x - w.x, hd.y - w.y) || 1, q = { x: (hd.x - w.x) / d, y: (hd.y - w.y) / d }; c.globalAlpha = this.bottle
          limb({ x: w.x - q.x * 0.06 * u, y: w.y - q.y * 0.06 * u - 0.03 * u }, { x: w.x + q.x * 0.1 * u, y: w.y + q.y * 0.1 * u - 0.03 * u }, 0.046, 0.03, '#FFFFFF'); c.globalAlpha = 1 }
      } })
      parts.push({ z: near(h), go: f => { limb(p(h), p(kn), 0.08, 0.06, f); limb(p(kn), p(an), 0.06, 0.04, f); const e = p(toe), n = p(an); limb({ x: n.x, y: n.y + 0.028 * u }, { x: e.x, y: e.y + 0.012 * u }, 0.048, 0.034, f) } })
    }
    parts.sort((x, y) => x.z - y.z)
    const side = Math.abs(sa) > 0.28
    parts.filter(x => x.z < 0).forEach(x => x.go(side ? far : green))
    // torso: shoulders to waist
    const l = p(j[4]), r = p(j[7]), m = p(hip), n = p(j[1]), mid = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 }
    const w = Math.max(Math.abs(l.x - r.x) / u / 2, 0.052)
    c.fillStyle = green; c.beginPath()
    const tw = (w + 0.062) * u, ww = (0.088 + w * 0.3) * u, top = mid.y - 0.062 * u
    c.moveTo(mid.x - tw + 0.075 * u, top); c.lineTo(mid.x + tw - 0.075 * u, top)
    c.quadraticCurveTo(mid.x + tw, top, mid.x + tw, top + 0.085 * u)
    c.bezierCurveTo(mid.x + tw, n.y + 0.02 * u, m.x + ww, n.y + 0.14 * u, m.x + ww * 1.04, m.y + 0.02 * u)
    c.quadraticCurveTo(m.x, m.y + 0.2 * u, m.x - ww * 1.04, m.y + 0.02 * u)
    c.bezierCurveTo(m.x - ww, n.y + 0.14 * u, mid.x - tw, n.y + 0.02 * u, mid.x - tw, top + 0.085 * u)
    c.quadraticCurveTo(mid.x - tw, top, mid.x - tw + 0.075 * u, top); c.fill()
    // head floats just clear of the shoulders
    const q = p(head); c.fillStyle = green; c.beginPath(); c.ellipse(q.x, q.y - 0.02 * u, 0.098 * u, 0.11 * u, 0, 0, 7); c.fill()
    parts.filter(x => x.z >= 0).forEach(x => {
      if (side) { c.save(); c.shadowColor = 'rgba(6,35,26,.38)'; c.shadowBlur = 0.05 * u; x.go(green); c.restore(); c.save(); x.go(green); c.restore() } else x.go(green)
    })
  }
  start(face = 0) { this.face(face, true); let id = 0; let was = 0; const go = (n: number) => { id = requestAnimationFrame(go); if (n - was < 30 || !this.canvas.offsetParent) return; was = n; this.frame(n) }; id = requestAnimationFrame(go); return () => cancelAnimationFrame(id) }
}
