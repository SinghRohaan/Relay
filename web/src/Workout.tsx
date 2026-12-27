// Logging a workout: the set you're on, the list of exercises, and the last screen where you save or share it.
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { byName, EXERCISES, type Muscle } from '../../shared/exercises.ts'
import { logged, logSaid, type Item, type Ready } from '../../shared/sets.ts'
import { BookOf, clock, line, show, type Book, type Lift } from './book.ts'
import { SaySets } from './SaySets.tsx'
import { Icon, Top } from './ui.tsx'

/** Kept in this browser until it is saved. `last` is when the newest set was logged. */
export type Session = { id: string; title: string; items: Item[]; started: number; last?: number; /** The lift logged last, for "same weight, eight reps". */ on?: string; draft?: Draft }
/** What you typed on the last screen. `withs` are friend ids. */
export type Draft = { title: string; note: string; mins: string; withs: string[] }

export const newItem = (name: string, book: Book): Item => ({ name, sets: book.start(name).map(x => ({ ...x, done: false })) })
/** Push-ups and the like: no weight needed. */
const free = (name: string) => { const e = byName(name); return !e || e.equipment === 'Bodyweight' }
export const done = (w: Session): Lift[] => logged(w.items)
export const TONE: Record<Muscle, string> = { Chest: '', Back: 'blue', Shoulders: 'sun', Legs: 'night', Arms: 'soft', Core: 'soft' }

export function Library({ onAdd, onClose, title = 'Add exercises' }: { onAdd: (names: string[]) => void; onClose: () => void; title?: string }) {
  const [q, setQ] = useState(''), [m, setM] = useState<Muscle | 'All'>('All'), [eq, setEq] = useState('Any'), [pick, setPick] = useState<string[]>([]), { log } = useContext(BookOf)
  const list = useMemo(() => EXERCISES.filter(e => (m === 'All' || e.muscle === m) && (eq === 'Any' || e.equipment === eq) && q.toLowerCase().split(' ').every(w => e.name.toLowerCase().includes(w)))
    .sort((a, b) => Number(!!log[b.name]) - Number(!!log[a.name])), [q, m, eq])
  const flip = (n: string) => setPick(p => p.includes(n) ? p.filter(x => x !== n) : [...p, n])
  const custom = q.trim().slice(0, 60), mine = Object.keys(log).filter(n => !byName(n) && m === 'All' && eq === 'Any' && n.toLowerCase().includes(q.trim().toLowerCase())), isNew = custom && !mine.some(n => n.toLowerCase() === custom.toLowerCase()) && !EXERCISES.some(e => e.name.toLowerCase() === custom.toLowerCase())
  const item = (n: string, sub: string, icon: string, tone: string) => <button className="row" key={n} aria-pressed={pick.includes(n)} onClick={() => flip(n)}>
    <span className={'ico ' + tone}><Icon n={icon} /></span><span className="t"><strong>{n}</strong><small>{sub}</small></span><span className="tick"><Icon n={pick.includes(n) ? 'check' : 'plus'} s="sm" /></span></button>
  return <section className="screen">
    <Top back={onClose} close /><h1 className="page-title">{title}</h1>
    <div className="pad">
      <label className="input" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 52 }}><Icon n="search" s="sm" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search exercises" aria-label="Search exercises" /></label>
      <div className="chips x" style={{ marginBottom: 8 }}>{(['All', 'Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core'] as const).map(x => <button key={x} className="chip" aria-pressed={m === x} onClick={() => setM(x)}>{x}</button>)}</div>
      <div className="chips x" style={{ marginBottom: 14 }}>{['Any', 'Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight'].map(x => <button key={x} className="chip" aria-pressed={eq === x} onClick={() => setEq(x)}>{x === 'Any' ? 'Any equipment' : x}</button>)}</div>
      <div className="card">
        {list.map(e => item(e.name, log[e.name] ? `${line(log[e.name].sets)}, ${log[e.name].when}` : `${e.muscle}, ${e.equipment.toLowerCase()}`, 'lift', TONE[e.muscle]))}
        {mine.map(n => item(n, `${line(log[n].sets)}, ${log[n].when}`, 'lift', 'soft'))}
        {isNew && item(custom, 'Create it. Logged without a target.', 'plus', 'soft')}
        {!list.length && !mine.length && !isNew && <p className="sub" style={{ padding: 14 }}>Nothing matches these filters.</p>}
      </div>
    </div>
    <div className="cta-bar"><button className="cta" disabled={!pick.length} onClick={() => onAdd(pick)}>{pick.length ? <>Add <span>{pick.length}</span></> : 'Pick an exercise'}</button></div>
  </section>
}

export function Workout({ w, set, voice, calling, onFinish, onHistory, onPhoto, onBack }: { w: Session; set: (w: Session) => void; /** There is a Sarvam key, so sets can be spoken. */ voice: boolean; calling: boolean; onFinish: () => void; onHistory: (n: string) => void; onPhoto: () => void; onBack: () => void }) {
  const [adding, setAdding] = useState(false), [swap, setSwap] = useState<number | null>(null)
  const tapped = useRef(0), [rest, setRest] = useState<{ left: number; of: number } | null>(null), [say, setSay] = useState(''), [, beat] = useState(0), book = useContext(BookOf), { log, target } = book
  useEffect(() => { const t = setInterval(() => { setRest(r => r && r.left > 1 ? { ...r, left: r.left - 1 } : null); beat(n => n + 1) }, 1000); return () => clearInterval(t) }, [])
  const lifts = done(w), all = w.items.reduce((a, i) => a + i.sets.length, 0), n = lifts.reduce((a, l) => a + l.sets.length, 0)
  const patch = (i: number, item: Item) => set({ ...w, items: w.items.map((x, j) => j === i ? item : x) })
  const patchSet = (i: number, k: number, p: Partial<Item['sets'][number]>) => patch(i, { ...w.items[i], sets: w.items[i].sets.map((x, j) => j === k ? { ...x, ...p } : x) })
  const tick = (i: number, k: number) => {
    const it = w.items[i], x = it.sets[k]
    if (!x.done && x.kg === '' && !free(it.name)) { setSay('Enter the weight first, then log the set.'); return }
    if (!x.done && (x.reps === '' || Number(x.reps) <= 0)) { setSay('Enter your reps first, then log the set.'); return }
    set({ ...w, last: x.done ? w.last : Date.now(), on: x.done ? w.on : it.name, items: w.items.map((y, j) => j === i ? { ...it, sets: it.sets.map((z, q) => q === k ? { ...z, done: !z.done } : !x.done && q > k && z.kg === '' ? { ...z, kg: x.kg } : z) } : y) })
    if (x.done) { setSay(''); return }
    const t = target(it.name)[k], r = byName(it.name)?.hi === 10 ? 150 : 90
    setRest({ left: r, of: r })
    setSay(t && Number(x.reps) > t ? `${x.reps}. I had you down for ${t}. Annoying.` : t && Number(x.reps) < t ? `${x.reps} today. Logged. Next one's a fresh set.` : '')
  }
  const put = (add: Ready[]) => { const last = add.at(-1)!; set({ ...w, last: Date.now(), on: last.name, items: logSaid(w.items, add) }); const r = byName(last.name)?.hi === 10 ? 150 : 90; setRest({ left: r, of: r }); setSay('') }
  const ci = w.items.findIndex(i => i.sets.some(x => !x.done)), cur = w.items[ci], ck = cur ? cur.sets.findIndex(x => !x.done) : -1, cs = cur?.sets[ck]
  const top = useRef<HTMLDivElement>(null)
  if (adding || swap !== null) return <Library title={swap !== null ? 'Swap exercise' : 'Add exercises'} onClose={() => { setAdding(false); setSwap(null) }}
    onAdd={names => { const items = names.map(x => newItem(x, book)); set({ ...w, items: swap !== null ? w.items.flatMap((x, j) => j === swap ? items : [x]) : [...w.items, ...items] }); setAdding(false); setSwap(null) }} />
  const step = cur ? byName(cur.name)?.step || 2.5 : 2.5, was = cur && log[cur.name]?.sets, t = cur ? target(cur.name)[ck] : undefined
  const mins = Math.floor((Date.now() - w.started) / 1000)
  return <section className="screen">
    <Top back={onBack}><span className="pill live num">{clock(mins)}</span><button className="btn sm" disabled={!n} onClick={onFinish}>Finish</button></Top>
    <div className="now-set panel" ref={top}>
      {cs && cur ? <>
        <small>{cur.name}, set {ck + 1} of {cur.sets.length}</small>
        <div className="amount">{cs.kg === '' || (!cs.kg && free(cur.name)) ? <>{cs.reps || 0}<em>reps</em></> : <>{cs.kg}<em>kg</em> × {cs.reps || 0}</>}</div>
        <small>{was ? `${t ? `Target ${t} reps. ` : ''}Last time ${was[ck] ? show(was[ck]) : line(was)}` : `First time logging this. ${cs.kg === '' && !free(cur.name) ? 'Set your weight below.' : 'Set your own numbers.'}`}</small>
        <div className="dials">
          <div className="dial"><button aria-label="Less weight" onClick={() => patchSet(ci, ck, { kg: Math.max(0, Number(cs.kg) - step) })}><Icon n="minus" /></button><div><b>{cs.kg === '' ? (free(cur.name) ? 0 : '?') : cs.kg}</b><small>kg</small></div><button aria-label="More weight" onClick={() => patchSet(ci, ck, { kg: Math.min(1000, Number(cs.kg) + step) })}><Icon n="plus" /></button></div>
          <div className="dial"><button aria-label="Fewer reps" onClick={() => patchSet(ci, ck, { reps: Math.max(0, Number(cs.reps) - 1) })}><Icon n="minus" /></button><div><b>{cs.reps === '' ? 0 : cs.reps}</b><small>reps</small></div><button aria-label="More reps" onClick={() => patchSet(ci, ck, { reps: Number(cs.reps) + 1 })}><Icon n="plus" /></button></div>
        </div>
        <button className="btn mint" onClick={() => { if (Date.now() - tapped.current < 600) return; tapped.current = Date.now(); tick(ci, ck) }}><Icon n="check" />Log set</button>
      </> : <><small>{w.items.length ? 'Every set logged' : 'Empty workout'}</small><div className="amount">{n}<em>sets</em></div><button className="btn mint" style={{ marginTop: 12 }} onClick={() => w.items.length ? onFinish() : setAdding(true)}>{w.items.length ? 'Finish workout' : 'Add your first exercise'}</button></>}
      {voice && <SaySets items={w.items} last={w.on} away={calling} onLog={put} />}
      {rest && <div className="restline"><span className="num">Rest {clock(rest.left)}</span><div className="track"><i style={{ width: `${rest.left / rest.of * 100}%` }} /></div><button onClick={() => setRest({ left: rest.left + 30, of: rest.of + 30 })}>+30 s</button><button onClick={() => setRest(null)}>Skip</button></div>}
    </div>
    <div className="pad">
      <div aria-live="polite">{say && <div className="note green"><Icon n="relay" s="sm" /><span>{say}</span></div>}</div>
      <div className="widgets" style={{ gridTemplateColumns: 'repeat(2,1fr)', marginTop: 12 }}>
        <div className="widget" style={{ minHeight: 0 }}><span><strong className="num">{n}<em>of {all}</em></strong><small>Sets logged</small></span></div>
        <div className="widget" style={{ minHeight: 0 }}><span><strong className="num">{w.items.filter(i => i.sets.length && i.sets.every(x => x.done)).length}<em>of {w.items.length}</em></strong><small>Exercises done</small></span></div></div>
      <div style={{ height: 12 }} />
      {w.items.map((it, i) => { const last = log[it.name], tg = target(it.name)
        return <div className="card ex" key={it.name + i}>
          <header><button onClick={() => onHistory(it.name)}><strong>{it.name}</strong><small className="num">{last ? `Last ${line(last.sets)}, ${last.when}` : 'No history yet'}</small></button><button className="circle-btn" style={{ background: 'var(--tray)' }} aria-label={`Swap ${it.name}`} onClick={() => setSwap(i)}><Icon n="swap" s="sm" /></button></header>
          <div className="set h"><span>Set</span><span>Weight, kg</span><span>Reps{tg.length ? ' (target)' : ''}</span><span /></div>
          {it.sets.map((x, k) => <div className={'set' + (x.done ? ' on' : '') + (i === ci && k === ck ? ' cur' : '')} key={k}><span>{k + 1}</span>
            <label><input inputMode="decimal" type="number" min="0" step="0.5" value={x.kg} aria-label={`${it.name} set ${k + 1} weight in kg`} onChange={e => patchSet(i, k, { kg: e.target.value === '' ? '' : Math.min(1000, Math.max(0, Number(e.target.value))) })} /></label>
            <label><input inputMode="numeric" type="number" min="0" value={x.reps} aria-label={`${it.name} set ${k + 1} reps`} onChange={e => patchSet(i, k, { reps: e.target.value === '' ? '' : Math.min(1000, Math.max(0, Math.trunc(Number(e.target.value)))) })} style={{ width: 36 }} />{tg[k] && <small className="sub">({tg[k]})</small>}</label>
            <button aria-pressed={x.done} aria-label={`${it.name} set ${k + 1} done`} onClick={() => tick(i, k)}><Icon n="check" s="sm" /></button></div>)}
          {it.sets.length < 20 && <button className="text" style={{ padding: '0 8px', height: 44 }} onClick={() => patch(i, { ...it, sets: [...it.sets, { kg: it.sets.at(-1)?.kg ?? '', reps: it.sets.at(-1)?.reps ?? '', done: false }] })}>Add set</button>}
          {!it.sets.at(-1)?.done && <button className="text quiet" style={{ padding: '0 8px', height: 44 }} onClick={() => it.sets.length > 1 ? patch(i, { ...it, sets: it.sets.slice(0, -1) }) : set({ ...w, items: w.items.filter((_, j) => j !== i) })}>{it.sets.length > 1 ? 'Remove set' : 'Remove exercise'}</button>}
        </div> })}
      <button className="cta light" style={{ marginTop: 10 }} onClick={() => setAdding(true)}><Icon n="plus" />Add exercise</button>
      {voice && <button className="cta light" style={{ marginTop: 10 }} onClick={onPhoto}><Icon n="cam" />Add from a photo of a plan</button>}
    </div>
  </section>
}

type FinishProps = { w: Session; friends: { id: string; name: string }[]; /** Relay tells friends when you post. */ tell: boolean; busy: boolean; error: string; onBack: () => void; onDraft: (d: Draft) => void; onSave: (d: Draft) => void; onPost: (d: Draft) => void }
export function Finish({ w, friends, tell, busy, error, onBack, onDraft, onSave, onPost }: FinishProps) {
  const spent = Math.max(1, Math.round(((w.last ?? Date.now()) - w.started) / 60000)), [d, setD] = useState<Draft>(w.draft ?? { title: w.title, note: '', mins: String(Math.min(600, spent)), withs: [] }), l = done(w), sets = l.reduce((a, x) => a + x.sets.length, 0)
  const put = (p: Partial<Draft>) => { const x = { ...d, ...p }; setD(x); onDraft(x) }
  return <section className="screen">
    <Top back={busy ? () => {} : onBack} /><h1 className="page-title">Nice work</h1>
    <div className="pad">
      <div className="panel"><small>{w.title}</small><div className="amount">{sets}<em>{sets === 1 ? 'set' : 'sets'}</em></div><div className="meta num"><span>{d.mins || 0} min</span><span>{l.length} {l.length === 1 ? 'exercise' : 'exercises'}</span></div></div>
      <div className="section-h"><h2>Share it</h2></div>
      <label className="input"><small>Title</small><input value={d.title} maxLength={80} onChange={e => put({ title: e.target.value })} /></label>
      <label className="input"><small>Note</small><textarea rows={2} value={d.note} maxLength={500} onChange={e => put({ note: e.target.value })} placeholder="How did it go?" /></label>
      <label className="input"><small>Minutes</small><input value={d.mins} inputMode="numeric" maxLength={3} onChange={e => put({ mins: e.target.value.replace(/\D/g, '') })} /></label>
      {friends.length > 0 && <><div className="section-h"><h2>Trained with</h2></div>
        <div className="chips">{friends.map(f => <button key={f.id} className="chip" aria-pressed={d.withs.includes(f.id)} onClick={() => put({ withs: d.withs.includes(f.id) ? d.withs.filter(y => y !== f.id) : [...d.withs, f.id] })}>{f.name}</button>)}</div></>}
      {tell && friends.length > 0 && <div className="note green"><Icon n="relay" s="sm" /><span>When you post, Relay tells the friends who haven't trained today that it's their turn.</span></div>}
    </div>
    <div className="cta-bar" style={{ gridTemplateColumns: '1fr 1.4fr' }}>{error && <div className="note sun" role="alert" style={{ gridColumn: '1 / -1', margin: 0 }}><Icon n="shield" s="sm" /><span>{error} Your workout is still here. Try again when you're ready.</span></div>}<button className="cta light" disabled={busy} onClick={() => onSave(d)}>Save privately</button><button className="cta" disabled={busy} onClick={() => onPost(d)}>{busy ? 'Saving' : 'Post'}</button></div>
  </section>
}
