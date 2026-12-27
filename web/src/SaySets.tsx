// Say your sets instead of typing them. Relay shows what it understood, and nothing is logged until you say so.
import { useEffect, useRef, useState } from 'react'
import { byName, EXERCISES } from '../../shared/exercises.ts'
import { ready, rename, room, type Item, type Ready, type Said } from '../../shared/sets.ts'
import { api } from './api.ts'
import { MicError, openMic, unlock, type Mic } from './mic.ts'
import { Icon } from './ui.tsx'

const MIC = { denied: 'The microphone is blocked. Allow it for this page in your browser, or type your sets.', missing: "There's no microphone here. Type your sets instead.", busy: 'Another app is using the microphone.' }
/** No weight needed. A lift Relay doesn't know gets an empty box instead, so nothing is logged as 0 kg by accident. */
const free = (name: string) => byName(name)?.equipment === 'Bodyweight'
export function SaySets({ items, last, away, onLog }: { items: Item[]; last?: string; /** A call is open, which needs the microphone. */ away: boolean; onLog: (add: Ready[]) => void }) {
  const [at, setAt] = useState<'off' | 'opening' | 'listening' | 'writing'>('off'), [got, setGot] = useState<{ heard: string; add: Ready[] } | null>(null), [err, setErr] = useState(''), mic = useRef<Mic | null>(null), run = useRef(0), bars = useRef<HTMLSpanElement>(null), live = useRef({ items, last }); live.current = { items, last }
  const close = () => { run.current++; mic.current?.close(); mic.current = null }
  useEffect(() => close, [])
  useEffect(() => { if (away) { close(); setAt('off') } }, [away])
  useEffect(() => { if (at !== 'listening') return; let f = 0; const draw = () => { const l = Math.min(1, (mic.current?.level() ?? 0) * 9); bars.current?.style.setProperty('--l', String(l)); f = requestAnimationFrame(draw) }; draw(); return () => cancelAnimationFrame(f) }, [at])
  const listen = async () => {
    close(); const me = run.current; unlock(); setErr(''); setGot(null); setAt('opening')
    try {
      const m = await openMic(); if (me !== run.current) return m.close()
      mic.current = m; m.onLost = () => { if (me === run.current) { close(); setAt('off'); setErr('The microphone stopped. Try again.') } }
      setAt('listening'); const wav = await m.listen({ slow: true }); if (me !== run.current) return
      m.close(); mic.current = null
      if (!wav) { setAt('off'); setErr("I didn't hear anything."); return }
      setAt('writing'); const f = new FormData(); f.set('audio', new Blob([wav], { type: 'audio/wav' }), 'sets.wav'); f.set('here', JSON.stringify(live.current.items.map(i => i.name)))
      const r = await api<{ heard: string; sets: Said[] }>('/sets/say', f); if (me !== run.current) return
      const add = ready(live.current.items, r.sets, free, live.current.last, /\bsame\b|वही|उतना|उतने|इतना ही/i.test(r.heard)); setAt('off')
      if (add.length) setGot({ heard: r.heard, add }); else setErr('Which exercise was that? Say its name too.')
    } catch (e) { if (me === run.current) { close(); setAt('off'); setErr(e instanceof MicError ? MIC[e.kind] : (e as Error).message) } }
  }
  const put = (i: number, k: number, p: Partial<Ready['sets'][number]>) => setGot(g => g && { ...g, add: g.add.map((a, j) => j === i ? { ...a, sets: a.sets.map((s, q) => q === k ? { ...s, ...p } : s) } : a) })
  const num = (v: string, whole: boolean) => { const n = Math.min(1000, Math.max(0, Number(v))); return whole ? Math.trunc(n) : n }, total = got?.add.reduce((n, a) => n + a.sets.length, 0) ?? 0, open = !!got?.add.some(a => a.sets.some(s => s.kg === '' || !s.reps)), over = got?.add.find(a => a.sets.length > room(items, a.name))
  return <div className="saysets" aria-live="polite">
    {got ? <div className="heard"><p>"{got.heard}"</p>
      {got.add.map((a, i) => <div className="got" key={i}><label className="which"><span className="sr">Exercise</span><select value={a.name} onChange={e => setGot(g => g && { ...g, add: g.add.map((x, j) => j === i ? rename(items, x, e.target.value, free) : x) })}>{[...new Set([a.name, ...items.map(x => x.name), ...EXERCISES.map(x => x.name)])].map(n => <option key={n}>{n}</option>)}</select></label>{!byName(a.name) && !items.some(x => x.name === a.name) && <small className="new">I don't know this one. Pick the right exercise, or log it under this name.</small>}{a.sets.map((s, k) => <span className="pair" key={k}><input type="number" inputMode="decimal" min="0" step="0.5" value={s.kg} placeholder="?" aria-label={`${a.name}, set ${k + 1}, weight in kg`} onChange={e => put(i, k, { own: true, kg: e.target.value === '' ? '' : num(e.target.value, false) })} /><em>kg ×</em><input type="number" inputMode="numeric" min="1" value={s.reps || ''} placeholder="?" aria-label={`${a.name}, set ${k + 1}, reps`} onChange={e => put(i, k, { reps: num(e.target.value, true) })} /></span>)}</div>)}
      {open ? <small>Fill in the empty box first.</small> : over && <small>{over.name} is full: twenty sets is the most Relay keeps.</small>}
      <div className="two"><button className="btn mint" disabled={open || !!over} onClick={() => { onLog(got.add); setGot(null) }}><Icon n="check" />Log {total === 1 ? 'this set' : `${total} sets`}</button><button className="btn glass" onClick={listen}>Say it again</button></div></div>
      : at === 'off' ? <button className="btn glass say-it" onClick={listen}><Icon n="mic" s="sm" />Say your sets</button>
      : <div className="hearing"><span className={'bars ' + at} ref={bars} aria-hidden="true"><i /><i /><i /><i /><i /></span><span className="t"><strong>{at === 'writing' ? 'Writing it down' : at === 'opening' ? 'Opening the microphone' : 'Listening'}</strong><small>{at === 'writing' ? 'One second' : 'Like "bench, 60 kilos, 8, 8, 7"'}</small></span>{at === 'listening' && <button className="btn sm white" onClick={() => mic.current?.done()}>Done</button>}{at !== 'writing' && <button className="x" aria-label="Stop listening" onClick={() => { close(); setAt('off') }}><Icon n="x" s="sm" /></button>}</div>}
    {err && <p className="oops" role="alert">{err}</p>}
  </div>
}
