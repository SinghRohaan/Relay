import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Look } from '../../shared/api.ts'
import { buildHead, bytes, PLAIN, readHead, type Build, type Hair, type Mood, type PixelMove, type Px } from '../../shared/pixel.ts'
import { Pixel, useLife } from './Buddy.tsx'
import { makeHead, openPhoto, picture, shrink, study, type Fit, type Photo } from './pixel-photo.ts'
import { Icon, Switch } from './ui.tsx'
import './pixel.css'

const SHIRTS = ['#19b97a', '#4f7bff', '#ffb020', '#ef5a4c', '#8a5cf0', '#f3f1ea', '#23262e'], SHORTS = ['#27406e', '#23262e', '#0e7a4e', '#8f2f3a', '#7b8794', '#c9b18a']
const SKINS = ['#f6d5bd', '#e8b591', '#d29a6e', '#b97a4e', '#8f5836', '#6a3f28', '#4a2b1c'], HAIRS = ['#17120f', '#3a2418', '#6b4226', '#a8672f', '#dba94f', '#c14a28', '#9a9ca0', '#5b6fe0'], CLOTHS = ['#e0672f', '#3f7f8c', '#5b6fc4', '#b23a55', '#2d2f38', '#efe9dc', '#e3b23c']
const NAMES: Record<string, string> = { '#19b97a': 'Green', '#4f7bff': 'Blue', '#ffb020': 'Yellow', '#ef5a4c': 'Red', '#8a5cf0': 'Purple', '#f3f1ea': 'White', '#23262e': 'Black', '#27406e': 'Navy', '#0e7a4e': 'Dark green', '#8f2f3a': 'Maroon', '#7b8794': 'Grey', '#c9b18a': 'Sand', '#17120f': 'Black', '#3a2418': 'Dark brown', '#6b4226': 'Brown', '#a8672f': 'Light brown', '#dba94f': 'Blonde', '#c14a28': 'Red', '#9a9ca0': 'Grey', '#5b6fe0': 'Blue', '#e0672f': 'Orange', '#3f7f8c': 'Teal', '#5b6fc4': 'Blue', '#b23a55': 'Pink', '#2d2f38': 'Black', '#efe9dc': 'Cream', '#e3b23c': 'Yellow' }
const STYLES: [Hair, string][] = [['short', 'Short'], ['curly', 'Curly'], ['long', 'Long'], ['bun', 'Bun'], ['buzz', 'Buzz cut'], ['none', 'None'], ['turban', 'Turban'], ['hijab', 'Hijab']]
const MOODS: Mood[] = ['smile', 'grin', 'cheeky', 'smirk'], SHAPES = ['wide', 'egg', 'long'] as const, TRICKS: PixelMove[] = ['hop', 'wave', 'flex', 'dance']

/** A live drawing of the pixel person, for the app. */
export function PixelFigure({ look, h = 168 }: { look: Look | null; h?: number }) { const s = useLife({ on: true }); return <Pixel look={look} move={s.move} face={s.face} h={h} /> }

const Safe = () => <p className="pm-safe"><Icon n="shield" s="sm" />Your photo stays on this device. Only the tiny pixel drawing is saved.</p>
const HeadPic = ({ px }: { px: Px }) => { const ref = useRef<HTMLCanvasElement>(null); useEffect(() => { ref.current!.getContext('2d')!.putImageData(new ImageData(bytes(px), px.w, px.h), 0, 0) }, [px]); return <canvas ref={ref} width={px.w} height={px.h} style={{ width: px.w * 2, height: px.h * 2 }} aria-hidden="true" /> }
function Swatches({ label, colours, value, onPick }: { label: string; colours: string[]; value: string; onPick: (c: string) => void }) {
  const all = colours.includes(value) ? colours : [value, ...colours]
  return <div className="pm-field"><span>{label}</span><div className="pm-swatches" role="group" aria-label={label}>{all.map((c, i) => <button key={c} type="button" style={{ background: c }} aria-pressed={c === value} aria-label={NAMES[c] ?? (i ? 'Shade ' + (i + 1) : 'From your photo')} onClick={() => onPick(c)} />)}</div></div>
}

/** The photo under an outline of a face. Drag to move, slide to zoom and straighten. */
function Fitting({ photo, onUse, onBack }: { photo: Photo; onUse: (f: Fit) => void; onBack: () => void }) {
  const W = 300, H = 340, EYES = 62, EX = W / 2, EY = 150, ref = useRef<HTMLCanvasElement>(null), most = Math.max(3, 3 * EYES / photo.fit.eyes), least = Math.min(W / photo.canvas.width, H / photo.canvas.height) * 0.8
  const [f, set] = useState(() => ({ x: photo.fit.x, y: photo.fit.y, zoom: EYES / photo.fit.eyes, lean: photo.fit.lean })), pointers = useRef(new Map<number, { x: number; y: number }>())
  const zoomTo = (z: number) => Math.max(least, Math.min(most, z))
  const move = (dx: number, dy: number) => set(v => { const c = Math.cos(v.lean) / v.zoom, s = Math.sin(v.lean) / v.zoom; return { ...v, x: Math.max(0, Math.min(photo.canvas.width, v.x - dx * c + dy * s)), y: Math.max(0, Math.min(photo.canvas.height, v.y - dx * s - dy * c)) } })
  useEffect(() => { const g = ref.current!.getContext('2d')!; g.setTransform(2, 0, 0, 2, 0, 0); g.fillStyle = '#0c1a14'; g.fillRect(0, 0, W, H); g.translate(EX, EY); g.rotate(-f.lean); g.scale(f.zoom, f.zoom); g.drawImage(photo.canvas, -f.x, -f.y) }, [f, photo])
  const drag = (e: React.PointerEvent) => {
    const p = pointers.current, was = p.get(e.pointerId); if (!was) return
    const k = W / ref.current!.clientWidth, now = { x: e.clientX, y: e.clientY }, other = [...p].find(([id]) => id !== e.pointerId)?.[1]
    if (other) { const a = Math.hypot(was.x - other.x, was.y - other.y), b = Math.hypot(now.x - other.x, now.y - other.y); if (a > 10) set(v => ({ ...v, zoom: zoomTo(v.zoom * b / a) })) }
    move((now.x - was.x) * k / (other ? 2 : 1), (now.y - was.y) * k / (other ? 2 : 1)); p.set(e.pointerId, now)
  }
  const key = (e: React.KeyboardEvent) => { const d = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key]; if (d) { e.preventDefault(); move(d[0], d[1]) } }
  return <>
    <p className="pm-say" role="status">{photo.found ? 'Put the eyes on the two marks and the chin at the bottom of the outline.' : 'No face found. Move and zoom the photo until the face fits the outline.'}</p>
    <div className="pm-frame" tabIndex={0} role="application" aria-label="Photo position. Use the arrow keys to move it." onKeyDown={key} onWheel={e => set(v => ({ ...v, zoom: zoomTo(v.zoom * (e.deltaY > 0 ? 0.94 : 1.06)) }))}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }} onPointerMove={drag} onPointerUp={e => pointers.current.delete(e.pointerId)} onPointerCancel={e => pointers.current.delete(e.pointerId)}>
      <canvas ref={ref} width={W * 2} height={H * 2} /><Guide /></div>
    <label className="pm-slide"><span>Zoom</span><input type="range" min={Math.log(least)} max={Math.log(most)} step="0.01" value={Math.log(f.zoom)} onChange={e => set({ ...f, zoom: Math.exp(+e.target.value) })} /></label>
    <label className="pm-slide"><span>Straighten</span><input type="range" min="-0.6" max="0.6" step="0.01" value={f.lean} onChange={e => set({ ...f, lean: +e.target.value })} /></label>
    <div className="pm-acts"><button type="button" className="btn soft" onClick={onBack}>Other photo</button><button type="button" className="btn" onClick={() => onUse({ x: f.x, y: f.y, eyes: EYES / f.zoom, lean: f.lean })}>Make it pixels</button></div>
  </>
}
const Guide = () => <svg viewBox="0 0 300 340" className="pm-guide" aria-hidden="true"><path fillRule="evenodd" d="M0 0h300v340H0zM150 34c62 0 84 48 84 112 0 74-38 124-84 124s-84-50-84-124c0-64 22-112 84-112z" /><path className="line" d="M150 34c62 0 84 48 84 112 0 74-38 124-84 124s-84-50-84-124c0-64 22-112 84-112z" /><path className="line thin" d="M107 150h24M169 150h24" /></svg>

const TROUBLE: Record<string, string> = { NotAllowedError: 'The camera is blocked. Allow it next to the page address, or choose a photo instead.', NotFoundError: 'No camera found. Choose a photo instead.', OverconstrainedError: 'No camera found. Choose a photo instead.', NotReadableError: 'Another app is using the camera. Close it and try again, or choose a photo.', none: 'This page can\'t use the camera. Choose a photo instead.' }
/** Live camera with a three second countdown. The camera is off the moment this leaves the screen. */
function Camera({ onShot, onTrouble, onBack }: { onShot: (c: HTMLCanvasElement) => void; onTrouble: (m: string) => void; onBack: () => void }) {
  const video = useRef<HTMLVideoElement>(null), [live, setLive] = useState(false), [left, setLeft] = useState(0)
  useEffect(() => {
    let over = false, stream: MediaStream | null = null; const stop = () => stream?.getTracks().forEach(t => t.stop())
    if (!navigator.mediaDevices?.getUserMedia) { onTrouble(TROUBLE.none); return }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } }).then(s => {
      stream = s; if (over) return stop()
      s.getVideoTracks()[0].addEventListener('ended', () => { if (!over) onTrouble('The camera stopped. Try again, or choose a photo.') })
      video.current!.srcObject = s; return video.current!.play()
    }).catch(e => { if (!over) onTrouble(TROUBLE[(e as Error).name] ?? TROUBLE.none) })
    return () => { over = true; stop() }
  }, [])
  useEffect(() => {
    if (!left) return
    const t = setTimeout(() => { if (left > 1) return setLeft(left - 1); const v = video.current!; if (v.videoWidth) onShot(shrink(v, v.videoWidth, v.videoHeight, true)); else setLeft(0) }, 1000)
    return () => clearTimeout(t)
  }, [left])
  return <>
    <p className="pm-say" role="status">{live ? 'Fit your face in the outline and look at the camera.' : 'Turning on the camera. Your browser may ask first.'}</p>
    <div className="pm-frame"><video ref={video} playsInline muted onPlaying={() => setLive(true)} /><Guide />{left > 0 && <b className="pm-count" key={left} role="status">{left}</b>}</div>
    <div className="pm-acts"><button type="button" className="btn soft" onClick={onBack}>Back</button><button type="button" className="btn" disabled={!live || left > 0} onClick={() => setLeft(3)}><Icon n="cam" />{left > 0 ? 'Hold still' : 'Take photo'}</button></div>
    <Safe />
  </>
}

type Step = 'start' | 'camera' | 'work' | 'fit' | 'edit'
/** Take or pick a photo, or build one by hand, and get a pixel person back. Used in onboarding and in the You tab. */
export function PixelMe({ look, onDone, onSkip }: { look: Look | null; onDone: (l: Look) => void | Promise<void>; onSkip?: () => void }) {
  const [step, go] = useState<Step>('start'), [from, setFrom] = useState<'photo' | 'build' | 'clothes'>('build'), [photo, setPhoto] = useState<Photo | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const [seed, setSeed] = useState(0), [at, setAt] = useState(0), [glasses, setGlasses] = useState<boolean | null>(null), [act, setAct] = useState<{ move: PixelMove; n: number } | null>(null)
  const [wear, setWear] = useState<{ shirt: string | null; shorts: string }>({ shirt: look?.shirt ?? null, shorts: look?.shorts ?? PLAIN.shorts }), [b, setB] = useState<Build>({ skin: SKINS[2], hair: HAIRS[0], style: 'short', beard: false, glasses: false })
  const file = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null), run = useRef(0), first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } box.current?.focus({ preventScroll: true }) }, [step])
  useEffect(() => () => { run.current++ }, [])

  const three = useMemo(() => {
    if (step !== 'edit' || from === 'clothes') return []
    return [0, 1, 2].map(i => { const n = seed * 3 + i, mood = MOODS[(n + seed) % 4]
      if (from === 'photo') return makeHead(photo!, { seed: n + 1, mood, shape: SHAPES[(n + seed) % 3], glasses })
      return { px: buildHead({ ...b, mood, odd: n }), skin: b.skin, hair: b.hair, shirt: null, glasses: !!b.glasses } })
  }, [step, from, photo, seed, glasses, b])
  const made = three[at], shirt = wear.shirt ?? made?.shirt ?? PLAIN.shirt
  const mine: Look = useMemo(() => ({ v: 1, head: made ? picture(made.px) : look?.head ?? null, skin: made?.skin ?? look?.skin ?? PLAIN.skin, hair: made?.hair ?? look?.hair ?? PLAIN.hair, shirt, shorts: wear.shorts }), [made, shirt, wear.shorts, look])
  const life = useLife({ on: step === 'edit' || step === 'start', act }), trick = () => setAct(a => ({ move: TRICKS[(a?.n ?? 0) % TRICKS.length], n: (a?.n ?? 0) + 1 }))
  const eyeless = from === 'photo' && !!made && !readHead(made.px).eyes.length // sunglasses in the photo already cover the eyes

  const use = async (get: () => Promise<HTMLCanvasElement> | HTMLCanvasElement) => {
    const n = ++run.current; setErr(''); go('work')
    try { const canvas = await get(), p = await study(canvas); if (n !== run.current) return; setPhoto(p); setFrom('photo'); setGlasses(null); setAt(0); setSeed(0); setWear(w => ({ ...w, shirt: null })); go(p.found ? 'edit' : 'fit') }
    catch (e) { if (n !== run.current) return; setErr((e as Error).message === 'too small' ? 'That picture is too small. Try a larger one.' : "This browser can't open that picture. Try a JPG or PNG."); go('start') }
  }
  const restart = () => { run.current++; setErr(''); go('start') }
  const build = () => { setErr(''); setFrom('build'); setAt(0); setWear(w => ({ ...w, shirt: w.shirt ?? PLAIN.shirt })); go('edit') }
  const save = async () => { setBusy(true); try { await onDone(mine) } finally { setBusy(false) } }
  const choose = <button type="button" className="btn soft" onClick={() => file.current!.click()}><Icon n="plus" />Choose a photo</button>

  let view: ReactNode
  if (step === 'camera') view = <Camera onShot={c => use(() => c)} onTrouble={m => { setErr(m); go('start') }} onBack={restart} />
  else if (step === 'fit') view = <Fitting photo={photo!} onBack={restart} onUse={fit => { setPhoto({ ...photo!, fit }); setAt(0); go('edit') }} />
  else if (step === 'work') view = <div className="pm-stage" role="status"><span className="pm-work" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 7 % 16) * 70}ms` }} />)}</span><p>Turning you into pixels</p></div>
  else if (step === 'start') view = <>
    <div className="pm-stage"><Pixel look={look} move={life.move} face={life.face} h={168} /></div>
    <div className="pm-list">
      <button type="button" className="btn" onClick={() => { setErr(''); go('camera') }}><Icon n="cam" />Take a photo</button>
      {choose}
      <button type="button" className="btn soft" onClick={build}><Icon n="user" />Build one without a photo</button>
      {look && <button type="button" className="btn soft" onClick={() => { setErr(''); setFrom('clothes'); setWear({ shirt: look.shirt, shorts: look.shorts }); go('edit') }}><Icon n="swap" />Only change the clothes</button>}
      {onSkip && <button type="button" className="text pm-skip" onClick={onSkip}>Skip for now</button>}</div>
    <Safe />
  </>
  else view = <>
    <button type="button" className="pm-stage tap" onClick={trick} aria-label="Your pixel person. Press for a trick."><Pixel look={mine} move={life.move} face={life.face} h={224} /></button>
    {three.length > 0 && <div className="pm-heads"><div role="group" aria-label="Versions">{three.map((m, i) => <button key={i} type="button" aria-pressed={i === at} aria-label={`Version ${i + 1}`} onClick={() => { setAt(i); trick() }}><HeadPic px={m.px} /></button>)}</div><button type="button" className="btn soft sm" onClick={() => { setSeed(seed + 1); trick() }}><Icon n="swap" s="sm" />Shuffle</button></div>}
    {from === 'build' && <>
      <div className="pm-field"><span>Hair</span><div className="chips" role="group" aria-label="Hair">{STYLES.map(([s, l]) => <button key={s} type="button" className="chip" aria-pressed={b.style === s} onClick={() => setB(v => { const cloth = (x: Hair) => x === 'turban' || x === 'hijab'; return { ...v, style: s, hair: cloth(s) === cloth(v.style) ? v.hair : cloth(s) ? CLOTHS[0] : HAIRS[0] } })}>{l}</button>)}</div></div>
      <Swatches label="Skin" colours={SKINS} value={b.skin} onPick={skin => setB({ ...b, skin })} />
      <Swatches label={b.style === 'turban' || b.style === 'hijab' ? 'Cloth colour' : 'Hair colour'} colours={b.style === 'turban' || b.style === 'hijab' ? CLOTHS : HAIRS} value={b.hair} onPick={hair => setB({ ...b, hair })} />
      <div className="pm-switch"><span>Beard</span><Switch on={!!b.beard} label="Beard" set={beard => setB({ ...b, beard })} /></div></>}
    {from !== 'clothes' && !eyeless && <div className="pm-switch"><span>Glasses</span><Switch on={!!made?.glasses} label="Glasses" set={on => from === 'photo' ? setGlasses(on) : setB({ ...b, glasses: on })} /></div>}
    <Swatches label="Shirt" colours={SHIRTS} value={shirt} onPick={s => setWear({ ...wear, shirt: s })} />
    <Swatches label="Shorts" colours={SHORTS} value={wear.shorts} onPick={s => setWear({ ...wear, shorts: s })} />
    <button type="button" className="cta pm-save" disabled={busy} onClick={save}>{busy ? 'Saving' : 'Use this one'}</button>
    <div className="pm-acts"><button type="button" className="text" onClick={restart}>Start over</button>{from === 'photo' && <button type="button" className="text" onClick={() => go('fit')}>Adjust the photo</button>}</div>
  </>
  return <div className="pixelme" ref={box} tabIndex={-1}>
    {err && <p className="note sun" role="alert">{err}</p>}
    <input ref={file} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) use(() => openPhoto(f)) }} />
    {view}
  </div>
}
