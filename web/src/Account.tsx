import { createPortal } from 'react-dom'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Goal, Look, Profile, Settings, State } from '../../shared/api.ts'
import { goalStop, HURTS, kgToLb, LANGS, targetLimits, weightText, type Wrong } from '../../shared/body.ts'
import { api, ApiError } from './api.ts'
import { BmiNotes, BmiPanel, BodyFields, clock, DayPick, daysText, EXPERIENCE, GoalIcon, GOALS, KIT, LangPick, list, Pick, readBody, readTarget, startTarget, TargetField, TimePick, typedFrom, unitsOf, type Slip, type Typed } from './Body.tsx'
import { PixelFigure, PixelMe } from './PixelMe.tsx'
import { Head, Icon, Row, Seg, Sheet, Switch } from './ui.tsx'

type Refresh = () => Promise<void>
/** Signing out yourself also clears the workout kept in this browser. */
const forget = (username: string) => { try { localStorage.removeItem('relay.workout.' + username) } catch { /* storage is off */ } }
const PUSH: Record<string, [Settings['push'], string]> = { 'Ask once': ['once', 'One message when a friend trains. Say no and it stops for the day.'], 'Keep asking': ['keep', 'Say no and Relay offers a shorter workout before it gives up for the day.'], 'Call me': ['call', "If you don't answer the message, Relay calls you in the app."] }
const TONE: Record<string, [Settings['tone'], string]> = { Straight: ['straight', '"Your friend trained today. Are you going at 7?"'], Friendly: ['friendly', '"Your friend trained. It\'s your turn. Shall we?"'], Savage: ['savage', '"Your friend was done by 7 am. You have had all day."'] }
const CHATTY: Record<string, [Settings['chatty'], string]> = { Quiet: ['quiet', 'Only speaks up for reminders and friends.'], 'Now and then': ['some', 'A short line once in a while.'], 'A lot': ['lots', 'Good company, if you like someone chatty.'] }
const ago = (at: number, now: number) => { const m = Math.max(0, Math.round((now - at) / 60000)); return m < 3 ? 'Connected now' : m < 60 ? `Last seen ${m} minutes ago` : m < 120 ? 'Last seen an hour ago' : m < 1440 ? `Last seen ${Math.floor(m / 60)} hours ago` : m < 2880 ? 'Last seen yesterday' : `Last seen ${Math.floor(m / 1440)} days ago` }
const nameOf = (all: Record<string, [string, string]>, v: string) => Object.keys(all).find(k => all[k][0] === v) ?? Object.keys(all).at(-1)!

/** The You tab: body numbers and BMI, goal, pixel person, settings, laptops, sign out, delete account. */
export function Account({ state, refresh }: { state: State; refresh: Refresh }) {
  const { me, devices } = state, p = me.profile!, [open, setOpen] = useState<'look' | 'body' | 'training' | 'app' | 'delete' | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  const close = () => setOpen(null), goal = GOALS.find(g => g[0] === p.goal)!
  const act = async (what: string, go: () => Promise<unknown>) => { if (busy) return; setBusy(what); setErr(''); try { await go(); await refresh() } catch (e) { setErr((e as Error).message) } setBusy('') }
  const lock = <span className="pill"><Icon n="shield" s="sm" />Only you see this</span>
  return <section className="screen wide acct">
    <div className="acct-top"><PixelFigure look={me.look} h={168} /><div><h1>{me.name}</h1><p className="sub">{state.demo ? 'Demo guest' : '@' + me.username}</p><button className="btn sm white" onClick={() => setOpen('look')}>{me.look ? 'Change pixel person' : 'Make your pixel person'}</button></div></div>
    <div className="pad cols">
      <div><Head t="Your body" right={lock} /><BmiPanel body={p} units={p.units} compact />
        <div className="card" style={{ marginTop: 10 }}><button className="row" onClick={() => setOpen('body')}><span className="ico soft"><GoalIcon n={goal[3]} /></span><span className="t"><strong>{goal[1]}</strong><small>{p.targetKg ? `From ${weightText(p.weightKg, p.units)} now to ${weightText(p.targetKg, p.units)}` : `${weightText(p.weightKg, p.units)} now`}</small></span><span className="acct-edit">Edit</span></button></div>
        <BmiNotes />
        <Head t="Your training" /><div className="card"><button className="row" onClick={() => setOpen('training')}><span className="ico soft"><Icon n="clock" /></span><span className="t"><strong>{p.days.length === 7 ? 'Every day' : list(p.days.map(d => daysText([d]).slice(0, 3)))} at {clock(p.time)}</strong><small>{KIT.find(k => k[0] === p.kit)![1]}{p.hurts.length ? `, easy on your ${list(p.hurts.map(h => h.toLowerCase()))}` : ''}. Calls in {LANGS[p.lang][1]}.</small></span><span className="acct-edit">Edit</span></button></div></div>
      <div><Prefs saved={me.settings} refresh={refresh} />
        <Head t="On your laptop" /><div className="card">{devices.map(d => <Row key={d.id} icon="laptop" title={d.label} sub={ago(d.seen, state.now)} right={<button className="btn sm soft" disabled={!!busy} aria-label={`Remove ${d.label}`} onClick={() => act(d.id, () => api('/devices/' + d.id, undefined, 'DELETE'))}>{busy === d.id ? 'Removing' : 'Remove'}</button>} />)}<Row icon="laptop" title={devices.length ? 'Add another laptop' : 'Put your pixel person on your desktop'} sub="For Windows" chev onClick={() => setOpen('app')} /></div>
        <Head t="Account" /><div className="card"><Row icon="user" title={state.demo ? 'Leave the demo' : busy === 'out' ? 'Signing out' : 'Sign out'} onClick={() => act('out', async () => { await api(state.demo ? '/demo/end' : '/logout', {}); forget(me.username); history.replaceState(null, '', location.pathname) })} />{!state.demo && <button className="row acct-del" onClick={() => setOpen('delete')}><span className="ico"><Icon n="trash" /></span><span className="t"><strong>Delete account</strong></span></button>}</div>
        {err && <p className="note sun" role="alert">{err}</p>}</div>
    </div>
    {/* In the page itself: a sheet inside a moving screen would be placed against the screen, not the window. */}
    {createPortal(<>{open === 'look' && <LookSheet look={me.look} close={close} refresh={refresh} />}
    {open === 'body' && <BodySheet p={p} close={close} refresh={refresh} />}
    {open === 'training' && <TrainingSheet p={p} close={close} refresh={refresh} />}
    {open === 'app' && <Sheet title="Relay on your laptop" sub="Your pixel person stands on your Windows desktop, tells you when a friend trained, and reminds you to move." onClose={close}><div className="acct-steps">{['Start it on your laptop with the steps on GitHub', 'Your pixel person shows a short code and opens Relay in your browser', 'Check the code is the same, and say yes'].map((x, i) => <div className="row" key={x}><span className="ico soft num">{i + 1}</span><span className="t">{x}</span></div>)}</div><a className="cta" style={{ textDecoration: 'none' }} href="https://github.com/SinghRohaan/Relay#on-your-desktop" target="_blank" rel="noreferrer">Open the steps</a></Sheet>}
    {open === 'delete' && <DeleteSheet username={me.username} close={close} refresh={refresh} />}</>, document.body)}
  </section>
}

/** Each change saves on its own. A failed one goes back to what the server has. */
function Prefs({ saved, refresh }: { saved: Settings; refresh: Refresh }) {
  const [s, setS] = useState(saved), [err, setErr] = useState(''), waiting = useRef(0), now = JSON.stringify(saved)
  useEffect(() => { if (!waiting.current) setS(saved) }, [now])
  const set = async (x: Partial<Settings>) => {
    setS(o => ({ ...o, ...x })); setErr(''); waiting.current++
    try { await api('/settings', x, 'PATCH'); if (waiting.current === 1) await refresh() } catch (e) { setErr((e as Error).message); setS(saved) }
    waiting.current--
  }
  const seg = <K extends 'push' | 'tone' | 'chatty'>(k: K, title: string, all: Record<string, [Settings[K], string]>) => <><Head t={title} /><Seg label={title} options={Object.keys(all)} value={nameOf(all, s[k])} onChange={v => set({ [k]: all[v][0] })} /><p className="sub acct-say">{all[nameOf(all, s[k])][1]}{k === 'push' && s.push === 'call' && !s.mayCall && ' Calls are switched off below, so for now it only messages.'}</p></>
  return <div className="acct-prefs">{seg('push', 'How hard Relay pushes', PUSH)}{seg('tone', 'How Relay talks to you', TONE)}{seg('chatty', 'How much your desktop figure talks', CHATTY)}
    <div className="card flat" style={{ marginTop: 16 }}><div className="field-row"><div className="t"><strong>Relay may call me</strong><small>In the app only, never your phone number</small></div><Switch label="Relay may call me" on={s.mayCall} set={mayCall => set({ mayCall })} /></div><div className="field-row"><div className="t"><strong>Tell my friends when I train</strong><small>Never your weight, BMI or what hurts</small></div><Switch label="Tell my friends when I train" on={s.tellFriends} set={tellFriends => set({ tellFriends })} /></div></div>
    {err && <p className="note sun" role="alert">{err} That setting wasn't saved.</p>}</div>
}

function LookSheet({ look, close, refresh }: { look: Look | null; close: () => void; refresh: Refresh }) {
  const [err, setErr] = useState('')
  return <Sheet title="Your pixel person" onClose={close}><PixelMe look={look} onDone={async l => { try { await api('/look', l, 'PUT'); await refresh(); close() } catch (e) { setErr((e as Error).message) } }} />{err && <p className="note sun" role="alert">{err}</p>}</Sheet>
}

/** Saves a changed profile, or shows what the server didn't like. */
function useSave(close: () => void, refresh: Refresh) {
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState<Wrong | null>(null)
  const save = async (p: Profile) => { setBusy(true); setWrong(null); try { await api('/profile', p, 'PUT'); await refresh(); close() } catch (e) { setWrong({ error: (e as Error).message, field: (e instanceof ApiError && e.field) || '' }); setBusy(false) } }
  return { busy, wrong, setWrong, save }
}
const Save = ({ busy, off }: { busy: boolean; off?: boolean }) => <div className="save-bar"><button className="cta" disabled={busy || off}>{busy ? 'Saving' : 'Save'}</button></div>
const Note = ({ children }: { children: ReactNode }) => <p className="note sun" role="alert">{children}</p>

function BodySheet({ p, close, refresh }: { p: Profile; close: () => void; refresh: Refresh }) {
  const [t, setT] = useState(() => typedFrom(p)), [goal, setGoal] = useState<Goal>(p.goal), [slip, setSlip] = useState<Slip | null>(null), { busy, wrong, setWrong, save } = useSave(close, refresh)
  const text = (kg: number | null, lb: boolean) => kg === null ? '' : String(+(lb ? kgToLb(kg) : kg).toFixed(1)), [target, setTarget] = useState(text(p.targetKg, p.units === 'imperial'))
  const r = readBody(t), units = unitsOf(t), was = typedFrom(p), kept = (...k: (keyof Typed)[]) => k.every(x => t[x] === was[x])
  // A number nobody touched keeps its exact value, so saving twice never drifts it through rounding.
  const body = 'body' in r ? { ...r.body, ...(kept('hu', 'h', 'ft', 'inch') ? { heightCm: p.heightCm } : {}), ...(kept('wu', 'w') ? { weightKg: p.weightKg } : {}) } : null, stop = body ? goalStop(goal, body) : null
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (busy) return
    if ('wrong' in r) return setWrong(r.wrong)
    if ('slip' in r) return setSlip(r.slip)
    if (stop) return
    const g = readTarget(goal, body!, target, units); if ('wrong' in g) return setWrong(g.wrong)
    save({ ...p, ...body!, goal, units, targetKg: g.kg })
  }
  return <Sheet title="Body and goal" sub="Only you see these." onClose={close}><form onSubmit={submit} noValidate>
    <BodyFields t={t} wrong={wrong} slip={slip} set={x => { setWrong(null); setSlip(null); if (x.wu && x.wu !== t.wu && Number(target) > 0) setTarget(text(x.wu === 'lb' ? Number(target) : Number(target) * 0.45359237, x.wu === 'lb')); setT({ ...t, ...x }) }} />
    <h4 className="ob-h2">Goal</h4><Pick label="Goal" value={goal} options={GOALS.map(([k, l, , n]) => [k, l, undefined, <GoalIcon n={n} />])} onPick={g => { setGoal(g); setWrong(null); if (body && g !== goal) setTarget(startTarget(g, body, units) ?? '') }} />
    {stop && <div className="note green" role="status"><Icon n="heart" s="sm" /><span>{stop}</span></div>}
    {body && !stop && targetLimits(goal, body) && <><h4 className="ob-h2">Target weight</h4><TargetField goal={goal as 'gain' | 'lose'} body={body} units={units} text={target} set={x => { setWrong(null); setTarget(x) }} wrong={wrong?.field === 'targetKg' ? wrong : null} /><p className="sub bmi-note">Clear it to go without a target.</p></>}
    {wrong && !['age', 'heightCm', 'weightKg', 'targetKg'].includes(wrong.field) && <Note>{wrong.error}</Note>}
    <Save busy={busy} off={!!stop} /></form></Sheet>
}

function TrainingSheet({ p, close, refresh }: { p: Profile; close: () => void; refresh: Refresh }) {
  const [x, setX] = useState(p), { busy, wrong, save } = useSave(close, refresh), put = (o: Partial<Profile>) => setX({ ...x, ...o })
  return <Sheet title="Your training" onClose={close}><form onSubmit={e => { e.preventDefault(); if (!busy) save(x) }} noValidate>
    <h4 className="ob-h2">Days</h4><DayPick days={x.days} set={days => put({ days })} /><h4 className="ob-h2">Time</h4><TimePick time={x.time} set={time => put({ time })} />
    <h4 className="ob-h2">What you can use</h4><Pick label="What you can use" value={x.kit} options={KIT} onPick={kit => put({ kit })} /><h4 className="ob-h2">How long you have trained</h4><Pick label="Experience" value={x.experience} options={EXPERIENCE} onPick={experience => put({ experience })} />
    <h4 className="ob-h2">What hurts</h4><div className="chips" role="group" aria-label="What hurts">{HURTS.map(h => <button key={h} type="button" className="chip" aria-pressed={x.hurts.includes(h)} onClick={() => put({ hurts: x.hurts.includes(h) ? x.hurts.filter(y => y !== h) : [...x.hurts, h] })}>{h}</button>)}</div>
    <h4 className="ob-h2">Language for calls</h4><LangPick lang={x.lang} set={lang => put({ lang })} />{wrong && <Note>{wrong.error}</Note>}<Save busy={busy} off={!x.days.length || !x.time} /></form></Sheet>
}

function DeleteSheet({ username, close, refresh }: { username: string; close: () => void; refresh: Refresh }) {
  const [pass, setPass] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const go = async (e: FormEvent) => { e.preventDefault(); if (busy || !pass) return; setBusy(true); setErr(''); try { await api('/me', { password: pass }, 'DELETE'); forget(username); history.replaceState(null, '', location.pathname); await refresh() } catch (x) { setErr((x as Error).message); setBusy(false) } }
  return <Sheet title="Delete your account?" sub="Your workouts, friends, body numbers, pixel person and connected laptops are removed for good. Nobody can bring them back." onClose={close}><form onSubmit={go}>
    <div className={'input' + (err ? ' bad' : '')}><span><label htmlFor="del-pass">Your password</label><input id="del-pass" type="password" autoComplete="current-password" value={pass} aria-invalid={!!err || undefined} aria-describedby="del-err" onChange={e => { setPass(e.target.value); setErr('') }} /></span></div><p className="ob-bad" id="del-err" role="alert">{err}</p>
    <div className="acct-two"><button className="cta danger" disabled={busy || !pass}>{busy ? 'Deleting' : 'Delete everything'}</button><button type="button" className="cta tray" onClick={close}>Keep my account</button></div></form></Sheet>
}

