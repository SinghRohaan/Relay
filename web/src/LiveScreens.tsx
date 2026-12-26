// The screens around a call: today's plan, your friends, asking them and adding them. Live.tsx holds the state.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Look, Meet, State } from '../../shared/api.ts'
import { list } from '../../shared/plan.ts'
import { api } from './api.ts'
import { PixelFigure } from './PixelMe.tsx'
import { Avatar, Head, Icon, Row, Sheet, Top } from './ui.tsx'

/** What every screen gets. `act` runs something on the server, then reloads; a failure is shown with a way to try again. */
export type Kit = { s: State; go: (v: string) => void; act: (key: string, run: () => Promise<unknown>, ok?: string) => Promise<boolean>; busy: (key: string) => boolean; call: () => void }

/** '19:00' becomes '7:00 pm' */
const timeText = (t: string) => `${+t.slice(0, 2) % 12 || 12}:${t.slice(3)} ${+t.slice(0, 2) < 12 ? 'am' : 'pm'}`
/** Your seat in today's plan, when a friend asked you. */
const seat = (s: State) => s.meet?.people.find(p => p.id === s.me.id)
/** You can start a plan when you don't have one, or can't come to the one you have. */
const canAsk = (s: State) => s.friends.length > 0 && (!s.meet || s.meet.status === 'off' || s.meet.status === 'alone' || seat(s)?.answer === 'out')
/** Answers a friend's invitation, or decides about your own. */
const settle = (k: Kit, body: Record<string, string>) => k.act('meet', () => api(`/meets/${k.s.meet!.id}/${k.s.meet!.host === k.s.me.id ? 'decide' : 'answer'}`, body))

/** The one big thing to do now. */
function hero(k: Kit): { title: string; lead: string; look?: Look | null; acts: ReactNode } {
  const { s, go, call } = k, m = s.meet, me = s.me.id, mine = seat(s), white = (t: string, f: () => void) => <button className="btn white" onClick={f}>{t}</button>, glass = (t: string, f: () => void) => <button className="btn glass" onClick={f}>{t}</button>, faceOf = (id?: string) => s.friends.find(f => f.id === id)?.look
  if (!s.friends.length) return { title: 'Train with a friend.', lead: 'Add one, and Relay calls you both to find a time that works.', acts: <>{white('Add a friend', () => go('invite'))}{glass('Call me', call)}</> }
  if (m && m.status !== 'off' && !m.closed && mine?.answer !== 'out') {
    if (m.status === 'deal' && (m.host === me || mine?.answer === 'yes')) return { title: `${m.title} at ${timeText(mine?.time ?? m.time)}.`, lead: `With ${list([...(m.host === me ? [] : [m.hostName]), ...m.people.filter(p => p.answer === 'yes' && p.id !== me).map(p => p.name)])}.`, acts: white('Talk to Relay', call) }
    if (m.host === me) { const by = m.people.find(p => p.time === m.ask)
      if (m.ask) return { look: faceOf(by?.id), title: `${by?.name ?? 'A friend'} can do ${timeText(m.ask)}. Okay?`, lead: `You asked for ${timeText(m.time)}.`, acts: <>{white(`OK, ${timeText(m.ask)}`, () => settle(k, { choice: 'accept', time: m.ask! }))}{glass(`Keep ${timeText(m.time)}`, () => settle(k, { choice: 'keep' }))}</> }
      if (m.status === 'open') return { title: `Asking ${list(m.people.map(p => p.name))}.`, lead: `${m.title}, from ${timeText(m.time)}. Relay calls you back with their answers.`, acts: white('Talk to Relay', call) }
    } else if (mine?.answer === 'counter' || mine?.answer === 'yes') return { look: faceOf(m.host), title: mine.answer === 'yes' ? `You're in at ${timeText(mine.time ?? m.time)}.` : `You suggested ${timeText(mine.time ?? m.time)}.`, lead: `Relay is checking with ${m.hostName}.`, acts: glass("Can't today", () => settle(k, { answer: 'out' })) }
    else if (mine) return { look: faceOf(m.host), title: `${m.hostName} is training at ${timeText(m.time)}.`, lead: `${m.title}. Are you coming?`, acts: <>{white("I'm in", () => settle(k, { answer: 'yes', time: m.time }))}{glass("Can't today", () => settle(k, { answer: 'out' }))}</> }
  }
  return { title: 'Who are you training with?', lead: "Tell Relay on a call, or pick a friend. It rings them and finds a time you can both do.", acts: <>{white('Call friends', () => go('ask'))}{glass('Call me', call)}</> }
}

export function Home(k: Kit) {
  const { s, go, act, busy } = k, h = hero(k), [drop, setDrop] = useState<{ id: string; name: string } | null>(null)
  return <section className="screen wide live">
    <div className="hero">
      <div className="hero-top"><button className="round" onClick={() => go('you')} aria-label="You"><Avatar who={s.me.name} look={s.me.look} /></button></div>
      <div className="from"><Icon n="relay" s="sm" />{new Date(s.day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</div>
      <h1>{h.title}</h1><p className="lead">{h.lead}</p><div className="answer" style={{ marginBottom: 36 }}>{h.acts}</div>
      <div className="hero-fig" aria-hidden="true"><PixelFigure look={h.look ?? s.me.look} h={330} /></div>
    </div>
    <div className="pad cols home">
      <div className="aside">{s.meet ? <MeetCard k={k} meet={s.meet} /> : <><Head t="Training together" /><div className="card"><Row icon="clock" title="No plan yet today" sub="Ask a friend and Relay does the calling" /></div></>}
        {!s.voice && <div className="note sun" style={{ marginTop: 12 }}><Icon n="mic" s="sm" /><span>This Relay has no Sarvam key yet, so calls work by tapping and typing. Run npm run key to give it a voice.</span></div>}</div>
      <div><Head t="Your friends" /><div className="card">{s.friends.map(f => <Row key={f.id} who={f.name} look={f.look} title={f.name} sub={s.meet?.host === s.me.id && s.meet.status !== 'off' ? SAYS[s.meet.people.find(p => p.id === f.id)?.answer ?? 'none']?.('') : undefined} right={<button className="circle-btn" aria-label={`Remove ${f.name}`} disabled={busy('drop')} onClick={() => setDrop(f)}><Icon n="x" s="sm" /></button>} />)}<Row icon="plus" title="Add a friend" sub="Send them a link" chev onClick={() => go('invite')} /></div></div>
    </div>
    {drop && <Sheet title={`Remove ${drop.name}?`} sub="Relay stops calling either of you for the other. It doesn't tell them." onClose={() => setDrop(null)}><div style={{ display: 'grid', gap: 8 }}><button className="cta danger" disabled={busy('drop')} onClick={async () => { if (await act('drop', () => api('/friends/' + drop.id, undefined, 'DELETE'), `${drop.name} is no longer your friend here.`)) setDrop(null) }}>Remove {drop.name}</button><button className="cta tray" onClick={() => setDrop(null)}>Keep them</button></div></Sheet>}
  </section>
}

/** Your link. Copying can be blocked by a browser, so the link itself is always there to select. */
export function InviteScreen({ back }: { back: () => void }) {
  const [url, setUrl] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), box = useRef<HTMLInputElement>(null)
  const get = () => { setErr(''); api<{ code: string }>('/invites', {}).then(r => setUrl(`${location.origin}/?join=${r.code}`), e => setErr(e.message)) }
  useEffect(get, [])
  const copy = () => { const no = () => { box.current?.select(); setMsg('Your browser blocked copying. The link is selected, so copy it yourself.') }; navigator.clipboard ? navigator.clipboard.writeText(url).then(() => setMsg('Copied. Send it to a friend.'), no) : no() }
  const share = () => navigator.share({ title: 'Train with me on Relay', text: 'Train with me on Relay. It calls us both and finds a time that works.', url }).catch(() => {})
  return <section className="screen live"><Top back={back} /><h1 className="page-title">Train with friends</h1><p className="page-sub">Send this link. Once a friend opens it and says yes, Relay can call you both.</p><div className="pad">
    <label className="input"><small>Your link</small><input ref={box} readOnly value={url} placeholder={err ? '' : 'Making your link'} onFocus={e => e.currentTarget.select()} /></label>
    {err && <div className="note sun" role="alert"><Icon n="link" s="sm" /><span>{err} <button className="text" onClick={get}>Try again</button></span></div>}
    <div className="card" style={{ marginTop: 12 }}><Row icon="friends" tone="" title="They see your plans together" sub="The time, who is in, and your name" /><Row icon="shield" title="They never see the rest" sub="Weight, BMI, goal, what hurts" /><Row icon="clock" title="The link works for at least a week" sub="Anyone who has it can add you, so send it to people you know" /></div></div>
    <div className="cta-bar"><p className="sub" role="status" style={{ textAlign: 'center', minHeight: 20 }}>{msg}</p>{'share' in navigator && <button className="cta" disabled={!url} onClick={share}><Icon n="up" />Share link</button>}<button className={'cta' + ('share' in navigator ? ' light' : '')} disabled={!url} onClick={copy}><Icon n="link" />Copy link</button></div></section>
}

/** Shown for /?join=CODE. */
export function Join({ code, onClose, act }: { code: string; onClose: () => void; act: Kit['act'] }) {
  const [name, setName] = useState(''), [err, setErr] = useState(''), [gone, setGone] = useState(false), [busy, setBusy] = useState(false)
  const look = () => { setErr(''); api<{ name: string }>('/invites/' + encodeURIComponent(code)).then(r => setName(r.name), e => { setErr(e.message); setGone(e.status === 404) }) }
  useEffect(look, [])
  const yes = async () => { setBusy(true); setErr(''); try { await api('/friends', { code }); onClose(); act('joined', async () => {}, `You and ${name} are friends now.`) } catch (e) { setErr((e as Error).message) } setBusy(false) }
  return <Sheet title={name ? `Train with ${name}?` : gone ? 'This link has ended' : 'Opening the invite'} sub={name ? `Relay can then call you both to find a time to train. Weight, BMI, goals and pain stay private.` : undefined} onClose={onClose}>
    {err && <p className="note sun" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
    <div style={{ display: 'grid', gap: 8 }}>{name ? <button className="cta" disabled={busy} onClick={yes}>{busy ? 'Adding' : `Add ${name}`}</button> : err && !gone ? <button className="cta" onClick={look}>Try again</button> : null}<button className="cta tray" onClick={onClose}>{gone ? 'Close' : 'Not now'}</button></div></Sheet>
}

const SAYS: Record<string, (time: string) => string> = { asking: () => 'Not reached yet', ringing: () => 'Their app is ringing', talking: () => 'Talking to Relay', yes: t => t ? `In at ${t}` : 'In', counter: t => t ? `Can do ${t}` : 'Suggested another time', out: () => "Can't today", noanswer: () => 'No answer' }
const PILL: Record<Meet['status'], [string, string]> = { open: ['wait', 'Asking'], deal: ['good', "It's on"], alone: ['', 'Going alone'], off: ['', 'Off'] }
/** Today's plan with friends, what everyone said, and your part in it. */
function MeetCard({ k, meet }: { k: Kit; meet: Meet }) {
  const [other, setOther] = useState<string | null>(null), { s, busy } = k, friends = s.friends, host = meet.host === s.me.id, mine = seat(s), [tone, word] = PILL[meet.status], b = busy('meet'), live = meet.status !== 'off' && !meet.closed, by = friends.find(f => meet.people.some(p => p.id === f.id && p.time === meet.ask))
  const put = async (body: Record<string, string>) => { if (await settle(k, body)) setOther(null) }
  return <><Head t="Training together" right={<span className={'pill ' + tone}>{word}</span>} /><div className="card">
    <Row icon="clock" tone="" title={`${meet.title} at ${timeText(meet.time)}`} sub={meet.status === 'off' ? `${host ? 'You' : meet.hostName} called it off` : !meet.people.length ? 'Just you' : host ? 'You asked' : `${meet.hostName} asked`} />
    {meet.status !== 'off' && meet.people.map(p => <Row key={p.id} who={p.name} look={p.id === s.me.id ? s.me.look : friends.find(f => f.id === p.id)?.look} title={p.id === s.me.id ? 'You' : p.name} sub={SAYS[p.answer](p.time ? timeText(p.time) : '')} />)}
    {meet.people.map(p => p.note && <div className="letter" key={'n' + p.id}><p>{p.note.text}</p><small>{p.name} left this on the call{p.note.said ? `. In their words: ${p.note.said}` : ''}</small></div>)}
    {host && meet.ask && <div className="acts3"><p className="sub">{by ? `${by.name} can do ${timeText(meet.ask)}. Okay?` : `${timeText(meet.ask)} would work. Okay?`}</p><button className="btn sm" disabled={b} onClick={() => put({ choice: 'accept', time: meet.ask! })}>OK, {timeText(meet.ask)}</button><button className="btn sm soft" disabled={b} onClick={() => put({ choice: 'keep' })}>Keep {timeText(meet.time)}</button><button className="btn sm soft" disabled={b} onClick={() => put({ choice: 'alone' })}>Go alone</button></div>}
    {!host && live && mine && <div className="acts3">{mine.answer !== 'yes' && <button className="btn sm" disabled={b} onClick={() => put({ answer: 'yes', time: meet.time })}>I'm in at {timeText(meet.time)}</button>}<button className="btn sm soft" disabled={b} aria-expanded={other !== null} onClick={() => setOther(other === null ? meet.time : null)}>Another time</button>{mine.answer !== 'out' && <button className="btn sm soft" disabled={b} onClick={() => put({ answer: 'out' })}>Can't today</button>}
      {other !== null && <form className="between" onSubmit={e => { e.preventDefault(); if (other) put({ answer: 'counter', time: other }) }}><label className="input"><small>I can do</small><input type="time" required value={other} onChange={e => setOther(e.target.value)} /></label><button className="btn" disabled={b || !other}>Suggest it</button></form>}</div>}
    {host && live && !meet.ask && <div className="acts3"><button className="btn sm soft" disabled={b} onClick={() => put({ choice: 'cancel' })}>Call it off</button></div>}
  </div></>
}

const add = (t: string, n: number) => { const m = Math.min(1439, +t.slice(0, 2) * 60 + +t.slice(3) + n); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
/** Pick friends and a time window. Relay does the calling. */
export function Ask({ k, back }: { k: Kit; back: () => void }) {
  const p = k.s.me.profile!, now = new Date(), soon = add(`${String(now.getHours()).padStart(2, '0')}:${String(Math.ceil(now.getMinutes() / 15) * 15).padStart(2, '0')}`, 15), first = p.time > soon ? p.time : soon
  const [who, setWho] = useState<string[]>([]), [from, setFrom] = useState(first), [to, setTo] = useState(add(first, 60)), [title, setTitle] = useState('Workout'), [err, setErr] = useState(''), [busy, setBusy] = useState(false), names = k.s.friends.filter(f => who.includes(f.id)).map(f => f.name)
  const send = async () => { if (busy) return; if (from > to) return setErr('The end time is before the start time.'); setBusy(true); setErr('')
    try { await api('/meets', { friends: who, from, to, title: title.trim() || 'Workout' }); k.go('home'); k.act('meet', async () => {}, `Relay is asking ${list(names)}.`) } catch (e) { setErr((e as Error).message); setBusy(false) } }
  return <section className="screen"><Top back={back} /><h1 className="page-title">Who should come?</h1><p className="page-sub">Relay calls them in the app, asks if they can make it, and settles on a time that works.</p><div className="pad">
    <div className="card">{k.s.friends.map(f => { const on = who.includes(f.id); return <button className="row" key={f.id} aria-pressed={on} onClick={() => setWho(on ? who.filter(x => x !== f.id) : [...who, f.id])}><Avatar who={f.name} look={f.look} /><span className="t"><strong>{f.name}</strong><small>{on ? 'Relay will call them' : 'Tap to add'}</small></span><span className="tick"><Icon n={on ? 'check' : 'plus'} s="sm" /></span></button> })}</div>
    <Head t="What are you training?" /><label className="input"><small>Shown to your friends</small><input value={title} maxLength={60} onChange={e => setTitle(e.target.value)} /></label>
    <Head t="When can you start?" /><div className="between"><label className="input"><small>From</small><input type="time" value={from} onChange={e => { setFrom(e.target.value); setErr('') }} /></label><label className="input"><small>Until</small><input type="time" value={to} onChange={e => { setTo(e.target.value); setErr('') }} /></label></div>
    {err && <div className="note sun" role="alert"><Icon n="clock" s="sm" /><span>{err}</span></div>}</div>
    <div className="cta-bar"><button className="cta" disabled={!who.length || !from || !to || busy} onClick={send}><Icon n="phone" s="sm" />{busy ? 'Asking' : names.length ? `Call ${list(names)}` : 'Pick a friend'}</button></div></section>
}
