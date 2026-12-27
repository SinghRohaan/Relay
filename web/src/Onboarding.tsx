import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Goal, Lang, Profile, State } from '../../shared/api.ts'
import { ADULT, band, bmi, goalStop, HURTS, LANGS, targetLimits, weightText, type Wrong } from '../../shared/body.ts'
import { api, ApiError } from './api.ts'
import { BmiNotes, BmiPanel, BodyFields, clock, DayPick, daysText, EMPTY, EXPERIENCE, GoalIcon, GOALS, KIT, LangPick, list, Pick, readBody, readTarget, startTarget, TargetField, TimePick, unitsOf, type Slip, type Typed } from './Body.tsx'
import { PixelFigure, PixelMe } from './PixelMe.tsx'
import { Icon } from './ui.tsx'
import './onboarding.css'

const Brand = () => <span className="ob-brand"><Icon n="relay" />Relay</span>

/** Sign up and sign in. The address stays as it is, so an invite or a laptop code is still there afterwards. */
export function Welcome({ onIn }: { onIn: () => Promise<void> }) {
  const q = new URLSearchParams(location.search), link = q.has('link'), join = q.get('join')
  const [up, setUp] = useState(!link), [v, setV] = useState({ name: '', username: '', password: '' }), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState<{ error: string; field?: string } | null>(null), [from, setFrom] = useState('')
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => { if (join) api<{ name: string }>('/invites/' + encodeURIComponent(join)).then(r => setFrom(r.name), () => {}) }, [])
  useEffect(() => { if (bad?.field) form.current?.querySelector<HTMLInputElement>(`[name=${bad.field}]`)?.focus() }, [bad])
  const send = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return
    setBusy(true); setBad(null)
    try { await (up ? api('/register', { ...v, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) : api('/login', { username: v.username, password: v.password })); await onIn() }
    catch (x) { setBad({ error: (x as Error).message, field: x instanceof ApiError ? x.field : undefined }) }
    setBusy(false)
  }
  const field = (k: 'name' | 'username' | 'password', label: string, hint: string, more: object, side?: ReactNode) => <div className="ob-field"><div className={'input' + (bad?.field === k ? ' bad' : '')}><span><label htmlFor={'w-' + k}>{label}</label><input id={'w-' + k} name={k} value={v[k]} required aria-invalid={bad?.field === k || undefined} aria-describedby={`w-${k}-help`} onChange={e => { setV({ ...v, [k]: e.target.value }); if (bad?.field === k) setBad(null) }} {...more} /></span>{side}</div>
    <p id={`w-${k}-help`} className={bad?.field === k ? 'ob-bad' : 'ob-hint'} role={bad?.field === k ? 'alert' : undefined}>{bad?.field === k ? bad.error : hint}</p></div>
  return <div className="ob welcome">
    <div className="ob-side"><Brand /><div className="ob-pitch"><h1>{from ? `${from} wants to train with you` : link ? 'Connect your laptop' : 'Your friends trained. Your turn.'}</h1><p>{from ? 'Make an account, then say yes and Relay can call you both to find a time.' : link ? 'Sign in, then say yes to the laptop.' : 'Relay calls your friends in the app, in their language, and finds a time you can all do.'}</p></div><div className="ob-fig" aria-hidden="true"><PixelFigure look={null} h={380} /></div></div>
    <main className="ob-main"><form ref={form} className="ob-form" onSubmit={send} aria-busy={busy} noValidate>
      <h2>{up ? 'Create your account' : 'Welcome back'}</h2>
      {up && field('name', 'Your name', 'What your friends call you', { autoComplete: 'name', maxLength: 40 })}
      {field('username', 'Username', up ? 'Letters, numbers, dots and underscores' : '', { autoComplete: 'username', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, maxLength: 40 })}
      {field('password', 'Password', up ? 'At least 8 characters' : '', { type: show ? 'text' : 'password', autoComplete: up ? 'new-password' : 'current-password', maxLength: 200 }, <button type="button" className="text" aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>)}
      {bad && !bad.field && <p className="ob-bad wide" role="alert">{bad.error}</p>}
      <button className="cta" disabled={busy}>{busy ? <><i className="spin" aria-hidden="true" />{up ? 'Creating your account' : 'Signing you in'}</> : up ? 'Create account' : 'Sign in'}</button>
      {up && <p className="ob-hint mid">Relay is for people aged 13 and over.</p>}
      <p className="ob-swap">{up ? 'Already have an account?' : 'New here?'} <button type="button" className="text" onClick={() => { setUp(!up); setBad(null); setShow(false) }}>{up ? 'Sign in' : 'Create an account'}</button></p>
    </form></main>
  </div>
}

type Step = 'goal' | 'body' | 'bmi' | 'target' | 'experience' | 'kit' | 'hurts' | 'when' | 'lang' | 'pixel' | 'done'
type Draft = Typed & { at: Step; goal?: Goal; target?: string; experience?: Profile['experience']; kit?: Profile['kit']; hurts?: string[]; days: number[]; time: string; lang?: Lang }
const FIELD_STEP: Record<string, Step> = { goal: 'goal', age: 'body', heightCm: 'body', weightKg: 'body', units: 'body', targetKg: 'target', experience: 'experience', kit: 'kit', hurts: 'hurts', days: 'when', time: 'when', lang: 'lang' }
const mine = (): Lang | undefined => (Object.keys(LANGS) as Lang[]).find(l => l.slice(0, 2) !== 'en' && navigator.language.startsWith(l.slice(0, 2)))

/** The questions after signing up. Saves the profile last, because the app opens as soon as there is one. */
export function Onboarding({ state, onDone }: { state: State; onDone: () => Promise<void> }) {
  const key = 'relay-setup:' + state.me.id
  const [d, setD] = useState<Draft>(() => { const fresh: Draft = { ...EMPTY, at: 'goal', days: [], time: '', lang: mine() }; try { return { ...fresh, ...JSON.parse(sessionStorage.getItem(key) ?? '{}') } } catch { return fresh } })
  const [wrong, setWrong] = useState<Wrong | null>(null), [slip, setSlip] = useState<Slip | null>(null), [err, setErr] = useState<{ error: string; field?: string } | null>(null), [busy, setBusy] = useState(false), [young, setYoung] = useState(false), left = useRef(false), title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (!left.current) sessionStorage.setItem(key, JSON.stringify(d)) }, [d, key])

  const r = readBody(d), body = 'body' in r ? r.body : null, units = unitsOf(d), stop = body && d.goal ? goalStop(d.goal, body) : null
  const steps: Step[] = ['goal', 'body', 'bmi', ...(body && d.goal && targetLimits(d.goal, body) ? ['target' as const] : []), 'experience', 'kit', 'hurts', 'when', 'lang', 'pixel', 'done']
  const at: Step = steps.includes(d.at) && (body || steps.indexOf(d.at) < 2) ? d.at : 'goal', i = steps.indexOf(at)
  const put = (x: Partial<Draft>) => { setWrong(null); setSlip(null); setErr(null); setD(o => ({ ...o, ...x })) }
  /** Each step is a page in the browser's history, so the phone's back button goes to the last question. */
  const go = (to: Step, x: Partial<Draft> = {}) => { history.pushState({ setup: to, n: (history.state?.n ?? 0) + 1 }, ''); put({ ...x, at: to }) }
  const next = (x: Partial<Draft> = {}) => go(steps[i + 1], x)
  const back = () => history.state?.n ? history.back() : put({ at: steps[i - 1] })
  useEffect(() => { const pop = (e: PopStateEvent) => { if (!left.current) put({ at: e.state?.setup ?? 'goal' }) }; addEventListener('popstate', pop); return () => removeEventListener('popstate', pop) }, [])
  const first = useRef(true)
  useEffect(() => { scrollTo(0, 0); if (first.current) first.current = false; else title.current?.focus({ preventScroll: true }) }, [at])

  const leave = async (then: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await then(); left.current = true; sessionStorage.removeItem(key); if (history.state?.n) { const n = history.state.n; await new Promise<void>(ok => { addEventListener('popstate', () => ok(), { once: true }); setTimeout(ok, 500); history.go(-n) }) } await onDone() } catch (x) { setErr({ error: (x as Error).message, field: x instanceof ApiError ? x.field : undefined }); setBusy(false) } }
  const profile = (): Profile => { const t = readTarget(d.goal!, body!, d.target ?? '', units); return { goal: d.goal!, ...body!, sex: null, targetKg: 'kg' in t ? t.kg : null, experience: d.experience!, kit: d.kit!, hurts: d.hurts ?? [], days: d.days, time: d.time, lang: d.lang!, units } }
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (busy || at === 'pixel') return
    if (at === 'body') { if (d.age.trim() && Number(d.age) < 13) { put({ age: '' }); return setYoung(true) } if ('wrong' in r) { setWrong(r.wrong); return focusBad(r.wrong.field) } if ('slip' in r) return setSlip(r.slip) }
    if (at === 'target') { const t = readTarget(d.goal!, body!, d.target ?? '', units); if ('wrong' in t) return setWrong(t.wrong) }
    if (at === 'bmi' && steps[3] === 'target' && !d.target) return next({ target: startTarget(d.goal!, body!, units) })
    at === 'done' ? leave(() => api('/profile', profile(), 'PUT')) : next()
  }
  const focusBad = (f: string) => document.getElementById(f === 'age' ? 'b-age' : f === 'weightKg' ? 'b-w' : d.hu === 'cm' ? 'b-h' : 'b-ft')?.focus()

  if (young) return <TooYoung back={() => { put({}); setYoung(false) }} onDelete={password => leave(() => api('/me', { password }, 'DELETE'))} busy={busy} err={err?.error} />
  const view: Record<Step, () => { h: string; sub?: string; body: ReactNode; cta?: string | false; extra?: ReactNode }> = {
    goal: () => ({ h: `Hi ${state.me.name.split(' ')[0]}, what do you want?`, sub: 'Pick one. You can change it whenever you like.', cta: !!d.goal && 'Continue', body: <Pick label="Goal" value={d.goal} options={GOALS.map(([k, t, s, n]) => [k, t, s, <GoalIcon n={n} />])} onPick={goal => next({ goal, ...(goal === d.goal ? {} : { target: undefined }) })} /> }),
    body: () => ({ h: 'A few numbers', sub: 'Only you ever see these. Your friends never do.', body: <BodyFields t={d} wrong={wrong} slip={slip} set={x => put({ ...x, target: undefined })} /> }),
    bmi: () => ({ h: body!.age < ADULT ? 'About your numbers' : 'Where you are now', body: <><BmiPanel body={body!} units={units} compact={!!stop} />{stop ? <><div className="note green"><Icon n="heart" s="sm" /><span>{stop}</span></div><h2 className="ob-h2">Pick what fits better</h2><Pick label="Goal" options={GOALS.filter(g => g[0] !== 'lose').map(([k, t, s, n]) => [k, t, s, <GoalIcon n={n} />])} onPick={goal => { const target = startTarget(goal, body!, units); go(target ? 'target' : 'experience', { goal, target }) }} /></> : null}{body!.age >= ADULT && <BmiNotes />}</>, cta: !stop && 'Continue' }),
    target: () => ({ h: d.goal === 'gain' ? 'How far up?' : 'A first target', sub: d.goal === 'gain' ? 'Gaining slowly while you lift means more of it is muscle.' : 'Small and near works better than big and far. You can set the next one later.', body: <><TargetField goal={d.goal as 'gain' | 'lose'} body={body!} units={units} text={d.target ?? ''} set={target => put({ target })} wrong={wrong} /><p className="sub bmi-note">Dates are a rough guide, and many people take longer. {d.goal === 'lose' ? "Don't aim to lose weight while pregnant, and if food or weight has been hard for you, leave the target out." : band(bmi(body!.weightKg, body!.heightCm)) === 'above' ? "If it's muscle you want, getting stronger may be the better goal." : 'If eating is hard for you right now, a doctor or dietitian can help.'}</p></>, extra: <button type="button" className="cta light" onClick={() => next({ target: '' })}>Leave the target out</button> }),
    experience: () => ({ h: 'How long have you trained?', sub: 'So your first plan has the right number of sets.', cta: !!d.experience && 'Continue', body: <Pick label="Experience" value={d.experience} options={EXPERIENCE} onPick={experience => next({ experience })} /> }),
    kit: () => ({ h: 'What can you use?', cta: !!d.kit && 'Continue', body: <Pick label="What you can use" value={d.kit} options={KIT} onPick={kit => next({ kit })} /> }),
    hurts: () => ({ h: 'Does anything hurt?', sub: 'Relay leaves out exercises that press on it. Only you see this. Sharp pain that stays is one for a doctor.', body: <div className="chips big" role="group" aria-label="What hurts">{HURTS.map(h => <button key={h} type="button" className="chip" aria-pressed={!!d.hurts?.includes(h)} onClick={() => put({ hurts: d.hurts?.includes(h) ? d.hurts.filter(x => x !== h) : [...d.hurts ?? [], h] })}>{h}</button>)}</div>, cta: d.hurts?.length ? 'Continue' : 'Nothing hurts' }),
    when: () => ({ h: 'When do you train?', sub: "Relay has a plan ready for you on these days, and offers this time first. It's fine to move them.", cta: d.days.length > 0 && !!d.time && 'Continue', body: <><h2 className="ob-h2">Days</h2><DayPick days={d.days} set={days => put({ days })} /><h2 className="ob-h2">Time</h2><TimePick time={d.time} set={time => put({ time })} /></> }),
    lang: () => ({ h: 'Which language should Relay speak?', sub: 'For calls. You can mix in English, like you do with friends.', cta: !!d.lang && 'Continue', body: <LangPick lang={d.lang} set={lang => put({ lang })} /> }),
    pixel: () => ({ h: 'Make your pixel person', sub: 'They stand in for you here, and your friends see them too.', body: <PixelMe look={state.me.look} onSkip={() => next()} onDone={async look => { try { await api('/look', look, 'PUT'); await onDone(); next() } catch (x) { setErr({ error: (x as Error).message }) } }} />, cta: false }),
    done: () => { const p = profile(), n = (kg: number) => weightText(kg, units), what = p.targetKg ? `Get from ${n(p.weightKg).replace(/ \w+$/, '')} to ${n(p.targetKg)}` : { gain: 'Gain weight', lose: 'Lose weight', maintain: 'Stay where you are', stronger: 'Get stronger' }[p.goal]
      return { h: `You're set, ${state.me.name.split(' ')[0]}`, body: <><div className="panel ob-plan"><div><small>Your plan</small><p>{what} by training {daysText(p.days)} at {clock(p.time)} {{ gym: 'in the gym', dumbbells: 'with dumbbells', none: 'with your own body weight' }[p.kit]}.</p></div><PixelFigure look={state.me.look} h={150} /></div>
        <div className="card">{p.hurts.length > 0 && <div className="row"><span className="ico soft"><Icon n="shield" /></span><span className="t"><strong>Going easy on your {list(p.hurts.map(h => h.toLowerCase()))}</strong></span></div>}<div className="row"><span className="ico soft"><Icon n="phone" /></span><span className="t"><strong>Relay speaks {LANGS[p.lang][1]}</strong><small>In calls, once you turn on your microphone</small></span></div><div className="row"><span className="ico soft"><Icon n="user" /></span><span className="t"><strong>Change any of it in You</strong></span></div></div></>, cta: 'Open Relay' } },
  }
  const s = view[at](), cta = s.cta ?? 'Continue'
  return <div className="ob setup">
    <div className="ob-side"><Brand /><div className="ob-pitch"><h2>{i < 4 ? 'First, a bit about you' : at === 'pixel' || at === 'done' ? 'Nearly there' : 'So Relay knows when to ask'}</h2><p>{i < 4 ? 'What you want, and where you start from.' : at === 'pixel' || at === 'done' ? "Then you're in." : "A few taps, then you're nearly there."}</p></div><div className="ob-fig" aria-hidden="true"><PixelFigure look={state.me.look} h={380} /></div></div>
    <main className="ob-main"><form className="ob-form" onSubmit={submit} noValidate>
      <div className="topbar">{i > 0 && <button type="button" className="circle-btn" onClick={back} aria-label="Back"><Icon n="back" /></button>}<div className="ob-bar" role="progressbar" aria-label="Setup" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={i + 1} aria-valuetext={`Step ${i + 1} of ${steps.length}`}><i style={{ width: `${(i + 1) / steps.length * 100}%` }} /></div><span className="ob-n num" aria-hidden="true">{i + 1} of {steps.length}</span>{i === 0 && <button type="button" className="text" onClick={() => leave(() => api('/logout', {}))}>Sign out</button>}</div>
      <section className="screen" key={at}><h1 className="page-title" ref={title} tabIndex={-1}>{s.h}</h1>{s.sub && <p className="page-sub">{s.sub}</p>}<div className="pad">{s.body}{err && <p className="note sun" role="alert"><span>{err.error}{err.field && FIELD_STEP[err.field] !== at && <button type="button" className="text ob-goto" onClick={() => go(steps.includes(FIELD_STEP[err.field!]) ? FIELD_STEP[err.field!] : 'goal')}>Go back and fix it</button>}</span></p>}</div></section>
      {(cta || s.extra) && <div className="cta-bar">{cta && <button className="cta" disabled={busy}>{busy ? <><i className="spin" aria-hidden="true" />Saving</> : cta}</button>}{s.extra}</div>}
    </form></main>
  </div>
}

/** Someone under 13 can't use Relay. Nothing they typed is kept, and they can remove the account they just made. */
function TooYoung({ back, onDelete, busy, err }: { back: () => void; onDelete: (password: string) => void; busy: boolean; err?: string }) {
  const [pass, setPass] = useState('')
  return <div className="ob setup"><div className="ob-side"><Brand /></div><main className="ob-main"><form className="ob-form" onSubmit={e => { e.preventDefault(); onDelete(pass) }}>
    <section className="screen"><h1 className="page-title" style={{ paddingTop: 34 }}>Relay is for people aged 13 and over</h1><p className="page-sub">Thanks for being honest. Come back when you're 13. Your age wasn't saved, and you can remove the account you just made.</p><div className="pad">
      <div className={'input' + (err ? ' bad' : '')}><span><label htmlFor="ty-pass">Your password</label><input id="ty-pass" type="password" autoComplete="current-password" value={pass} aria-describedby="ty-err" onChange={e => setPass(e.target.value)} /></span></div><p id="ty-err" className="ob-bad" role="alert">{err}</p></div></section>
    <div className="cta-bar"><button className="cta" disabled={busy || !pass}>{busy ? 'Removing' : 'Remove my account'}</button><button type="button" className="cta light" onClick={back}>I typed my age wrong</button></div>
  </form></main></div>
}
