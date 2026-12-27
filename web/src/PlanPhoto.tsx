// A photo of a gym plan becomes a workout. You see what was read, line by line, before it starts.
import { useEffect, useRef, useState } from 'react'
import { byName, type Joint } from '../../shared/exercises.ts'
import { list } from '../../shared/plan.ts'
import type { Written } from '../../shared/sets.ts'
import { api } from './api.ts'
import { Icon, Top } from './ui.tsx'
import { TONE } from './Workout.tsx'

/** Smaller, and always a JPEG, so a phone photo uploads fast. */
async function shrinkPhoto(f: File): Promise<Blob> {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k)
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close(); return new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(new Error()), 'image/jpeg', 0.85))
}
export function PlanPhoto({ hurts, adding, back, onUse }: { hurts: string[]; /** A workout is already open. */ adding: boolean; back: () => void; onUse: (title: string, lifts: Written[]) => void }) {
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [got, setGot] = useState<{ title: string; lifts: Written[] } | null>(null), [off, setOff] = useState<number[]>([]), run = useRef(0), shown = useRef('')
  useEffect(() => () => { run.current++; URL.revokeObjectURL(shown.current) }, [])
  const read = async (f?: File, asIs = false) => {
    if (!f) return; const me = ++run.current; URL.revokeObjectURL(shown.current); setUrl(shown.current = URL.createObjectURL(f)); setGot(null); setOff([]); setErr(''); setBusy(true)
    try { let small: Blob; try { small = asIs ? f : await shrinkPhoto(f) } catch { throw new Error("That file isn't a photo I can open. Try a JPEG or PNG.") }
      const b = new FormData(); b.set('photo', small, 'plan.jpg'); const r = await api<{ title: string; lifts: Written[] }>('/plans/photo', b); if (me === run.current) setGot(r)
    } catch (e) { if (me === run.current) setErr((e as Error).message) }
    if (me === run.current) setBusy(false)
  }
  const sample = () => fetch('/sample-plan.jpg').then(r => r.blob()).then(b => read(new File([b], 'sample-plan.jpg', { type: 'image/jpeg' }), true), () => setErr('The sample is missing.'))
  const use = got?.lifts.filter((_, i) => !off.includes(i)) ?? [], sore = (n: string) => byName(n)?.loads.filter((j: Joint) => hurts.includes(j)) ?? []
  const pick = (label: string, light = false) => <label className={'cta' + (light ? ' light' : '')} style={{ cursor: 'pointer' }}><Icon n="cam" s="sm" />{label}<input className="sr" type="file" accept="image/*" onChange={e => { read(e.target.files?.[0]); e.target.value = '' }} /></label>
  return <section className="screen"><Top back={back} /><h1 className="page-title">{got ? got.title || 'Your plan' : 'Got a plan on paper?'}</h1><p className="page-sub">{got ? 'This is what I read. Tap a line to leave it out. Lines without numbers can go missing, and you can add those later.' : "Take a photo of it. Your trainer's handwriting is fine. Relay turns it into a workout you can log."}</p>
    <div className="pad">
      {url && <div className={'planphoto' + (busy ? ' reading' : '')}><img src={url} alt="Your plan" />{busy && <span role="status">Reading your plan</span>}</div>}
      {err && <div className="note sun" role="alert"><Icon n="cam" s="sm" /><span>{err}</span></div>}
      {got && <div className="card" style={{ marginTop: 12 }}>{got.lifts.map((l, i) => { const on = !off.includes(i), bad = sore(l.name), known = byName(l.name)
        return <button className="row" key={i} aria-pressed={on} onClick={() => setOff(on ? [...off, i] : off.filter(x => x !== i))} style={{ opacity: on ? 1 : 0.45 }}><span className={'ico ' + (known ? TONE[known.muscle] : 'soft')}><Icon n="lift" /></span>
          <span className="t"><strong>{l.name}</strong><small>{[l.sets ? `${l.sets} ${l.sets === 1 ? 'set' : 'sets'}` : '', l.reps ? `${l.reps} reps` : '', l.kg ? `${l.kg} kg` : ''].filter(Boolean).join(', ') || 'No numbers written, fill them in as you go'}{l.check ? '. Hard to read, check this one' : ''}{bad.length ? `. Loads your ${list(bad).toLowerCase()}, which you said hurts` : ''}</small></span><span className="tick"><Icon n={on ? 'check' : 'plus'} s="sm" /></span></button> })}</div>}
      {!got && !busy && <div className="note" style={{ marginTop: 12 }}><Icon n="shield" s="sm" /><span>Sarvam reads the photo. Relay doesn't keep it.</span></div>}
    </div>
    <div className="cta-bar">{got ? <><button className="cta" disabled={!use.length} onClick={() => onUse(got.title || 'Workout', use)}>{adding ? 'Add to my workout' : 'Start this workout'}</button>{pick('Another photo', true)}</> : !busy && <>{pick(url ? 'Try another photo' : 'Choose a photo')}{!url && <button className="cta light" onClick={sample}>Try a sample plan</button>}</>}</div>
  </section>
}
