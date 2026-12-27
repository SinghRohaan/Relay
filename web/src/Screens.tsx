// Pieces used by more than one screen: the week, the month, a plan, a lift's history, the chat, and what to do when something is wrong.
import { useEffect, useRef, useState } from 'react'
import type { Look } from '../../shared/api.ts'
import { byName } from '../../shared/exercises.ts'
import { best } from '../../shared/plan.ts'
import { line, type SetRow } from './book.ts'
import { Avatar, Icon, Row, Sheet, Top } from './ui.tsx'
import { TONE } from './Workout.tsx'

export function WeekBoard({ rows, now }: { rows: { id: string; name: string; who?: string; look?: Look | null; days: number[]; onClick?: () => void }[]; now: number }) {
  return <div className="card week"><div className="row days-h" aria-hidden="true"><span className="t" /><span className="days">{[...'MTWTFSS'].map((d, i) => <b key={i} className={i === now ? 'now' : ''}>{d}</b>)}</span><span className="r" /></div>
    {rows.map(({ id, name, who = name, look, days: d, onClick }) => { const body = <><Avatar who={who} look={look} /><span className="t"><strong>{name}</strong></span><span className="days" role="img" aria-label={d.length ? `Trained on ${d.map(i => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]).join(', ')}` : 'Nothing yet this week'}>{Array.from({ length: 7 }, (_, i) => <i key={i} className={d.includes(i) ? 'on' : ''} />)}</span><span className="r">{d.length} {d.length === 1 ? 'day' : 'days'}</span></>
      return onClick ? <button className="row" key={id} onClick={onClick}>{body}</button> : <div className="row" key={id}>{body}</div> })}</div>
}
export const Month = ({ grid, days, today }: { grid: string[]; days: string[]; today: string }) => <div className="card p"><div className="cal">{[...'MTWTFSS'].map((d, i) => <b key={i} aria-hidden="true">{d}</b>)}{grid.map(d => { const on = days.includes(d); return <span key={d} className={(on ? 'on' : '') + (d === today ? ' now' : '') + (d > today ? ' later' : '')} role="img" aria-label={`${+d.slice(8)}${on ? ', trained' : ''}`}>{+d.slice(8)}</span> })}</div></div>

export function PlanList({ rows }: { rows: { name: string; sub?: string; kg: string; reps: string; why: string }[] }) {
  const [open, setOpen] = useState(0)
  return <ul className="card">{rows.map((r, k) => <li key={r.name}><button type="button" className="row" aria-expanded={open === k} onClick={() => setOpen(open === k ? -1 : k)}><span className={'ico ' + TONE[byName(r.name)?.muscle ?? 'Core']}><Icon n="lift" /></span>
    <span className="t"><strong>{r.name}</strong><small>{r.sub}</small></span><span className="r">{r.kg}<small>{r.reps}</small></span></button>
    {open === k && <p className="sub" style={{ padding: '0 14px 14px 70px' }}>{r.why}</p>}</li>)}</ul>
}

export function Safety({ onPause, back }: { onPause: () => void; back: () => void }) {
  return <section className="screen"><Top back={back} /><h1 className="page-title">Stop training for now</h1><div className="pad"><div className="note sun" style={{ marginTop: 0, fontSize: 16 }}><Icon n="shield" /><span>If you have chest pain, trouble breathing, or you feel faint, get medical help right away. In India, call 112. Elsewhere, call your local emergency number.</span></div>
    <div className="card" style={{ marginTop: 12 }}><Row icon="shield" title="Sharp pain in a joint or muscle" sub="Stop using it and see a doctor or physio" /><Row icon="friends" title="Your friends" sub="Relay tells them nothing about this" /></div></div><div className="cta-bar"><a className="cta" href="tel:112"><Icon n="phone" s="sm" />Call 112</a><button className="cta light" onClick={onPause}>Pause today</button></div></section>
}

export function ChatView({ msgs, reply, chips, stamp }: { msgs: { from: 'b' | 'me'; text: string }[]; reply: (t: string) => void; chips: string[]; stamp: string }) {
  const [t, setT] = useState(''), first = useRef(true)
  useEffect(() => { requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight, behavior: first.current ? 'auto' : 'smooth' })); first.current = false }, [msgs.length])
  return <section className="screen chat">
    <div className="topbar"><Avatar who="Relay" /><div className="grow"><strong>Relay</strong><small>AI training partner</small></div></div>
    <div className="thread" aria-live="polite"><span className="stamp">{stamp}</span>{msgs.map((m, i) => <p key={i} className={'msg ' + (m.from === 'b' ? 'them' : 'me')}>{m.text}</p>)}</div>
    <div className="composer"><div className="chips x">{chips.map(q => <button className="chip" key={q} onClick={() => reply(q)}>{q}</button>)}</div>
      <form className="field" onSubmit={e => { e.preventDefault(); if (t.trim()) { reply(t.trim()); setT('') } }}><input value={t} maxLength={300} onChange={e => setT(e.target.value)} aria-label="Message Relay" placeholder="Message Relay" /><button className="send" aria-label="Send"><Icon n="up" /></button></form></div>
  </section>
}

export function History({ name, rows, onClose }: { name: string; rows: { when: string; sets: SetRow[] }[]; onClose: () => void }) {
  const top = rows.length ? best(rows.flatMap(r => r.sets)) : null
  return <Sheet title={name} sub={rows.length ? `Last trained ${rows[0].when === 'Today' || rows[0].when === 'Yesterday' ? rows[0].when.toLowerCase() : rows[0].when}` : undefined} onClose={onClose}>{top ? <><div className="panel" style={{ marginBottom: 10 }}><small>Best set</small><div className="amount">{top.kg ? <>{top.kg}<em>kg</em> × {top.reps}</> : <>{top.reps}<em>reps</em></>}</div><small>{rows.findLast(r => r.sets.some(x => x.kg === top.kg && x.reps === top.reps))!.when}</small></div><div className="card flat" style={{ marginBottom: 10 }}>{rows.map((r, i) => <Row key={i} title={r.when} right={<span className="r">{line(r.sets)}</span>} />)}</div></> : <p className="sub" style={{ marginBottom: 14 }}>You haven't logged this yet.</p>}<button className="cta" onClick={onClose}>Close</button></Sheet>
}
