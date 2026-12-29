import { useEffect, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react'
import type { Goal, Lang, Look, Profile, State } from '../../shared/api.ts'
import { ADULT, band, bmi, goalStop, HURTS, LANGS, targetLimits, weightText, type Wrong } from '../../shared/body.ts'
import { makePlan } from '../../shared/plan.ts'
import { api, ApiError } from './api.ts'
import { BmiNotes, BmiPanel, BodyFields, clock, DayPick, daysText, EMPTY, EXPERIENCE, GoalIcon, GOALS, KIT, LangPick, list, Pick, readBody, readTarget, startTarget, TargetField, TimePick, unitsOf, type Slip, type Typed } from './Body.tsx'
import { planRows } from './LiveScreens.tsx'
import { PixelFigure, PixelMe } from './PixelMe.tsx'
import { PlanList } from './Screens.tsx'
import { Icon } from './ui.tsx'
import './onboarding.css'

const Brand = () => <span className="ob-brand"><Icon n="relay" />Relay</span>

type Acc = { name: string; username: string; password: string }
type Bad = { error: string; field?: string }
const ACC = ['name', 'username', 'password']
/** Name, username and password, with what went wrong next to the field it is about. */
function AccountFields({ up, v, set, bad }: { up: boolean; v: Acc; set: (v: Acc) => void; bad: Bad | null }) {
  const [show, setShow] = useState(false), box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (bad?.field && ACC.includes(bad.field)) box.current?.querySelector<HTMLInputElement>(`[name=${bad.field}]`)?.focus() }, [bad])
  const field = (k: keyof Acc, label: string, hint: string, more: object, side?: ReactNode) => <div className="ob-field"><div className={'input' + (bad?.field === k ? ' bad' : '')}><span><label htmlFor={'w-' + k}>{label}</label><input id={'w-' + k} name={k} value={v[k]} required aria-invalid={bad?.field === k || undefined} aria-describedby={`w-${k}-help`} onChange={e => set({ ...v, [k]: e.target.value })} {...more} /></span>{side}</div>
    <p id={`w-${k}-help`} className={bad?.field === k ? 'ob-bad' : 'ob-hint'} role={bad?.field === k ? 'alert' : undefined}>{bad?.field === k ? bad.error : hint}</p></div>
  return <div ref={box}>
    {up && field('name', 'Your name', 'What your friends call you', { autoComplete: 'name', maxLength: 40 })}
    {field('username', 'Username', up ? 'Letters, numbers, dots and underscores' : '', { autoComplete: 'username', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, maxLength: 40 })}
    {field('password', 'Password', up ? 'At least 8 characters' : '', { type: show ? 'text' : 'password', autoComplete: up ? 'new-password' : 'current-password', maxLength: 200 }, <button type="button" className="text" aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>)}
  </div>
}

/** Everyone who isn't signed in. New people see what Relay does and get their first workout before it asks for an account. The address stays as it is, so an invite or a laptop code is still there afterwards. */
export function Welcome({ onIn }: { onIn: () => Promise<void> }) {
  const q = new URLSearchParams(location.search), link = q.has('link'), join = q.get('join'), [old, setOld] = useState<boolean>(history.state ? !!history.state.signin : link), [from, setFrom] = useState(''), [run, setRun] = useState(0), moved = useRef(false), left = useRef(false)
  const show = (x: boolean) => { moved.current = true; setOld(x) }
  // Signing in is a page in the browser's history too, so the back button returns to the question you were on
  useEffect(() => { const pop = (e: PopStateEvent) => { if (!left.current) show(!!e.state?.signin) }; addEventListener('popstate', pop); return () => removeEventListener('popstate', pop) }, [])
  useEffect(() => { if (join) api<{ name: string }>('/invites/' + encodeURIComponent(join)).then(r => setFrom(r.name), () => {}) }, [])
  return old ? <SignIn onIn={async () => { left.current = true; await unwind(); await onIn() }} onNew={() => history.state?.signin ? history.back() : show(false)} from={from} link={link} focus={moved.current} />
    : <Onboarding key={run} state={null} onDone={async () => { await onIn(); setRun(run + 1) }} from={from} focus={moved.current} onSignIn={() => { history.pushState({ ...history.state, signin: true, n: (history.state?.n ?? 0) + 1 }, ''); show(true) }} />
}
/** Back to the page the questions started from, so the back button doesn't walk through them again later. */
const unwind = async () => { const n = history.state?.n; if (n) await new Promise<void>(ok => { addEventListener('popstate', () => ok(), { once: true }); setTimeout(ok, 500); history.go(-n) }) }
const Side = ({ h, p, title }: { h: string; p: string; title?: Ref<HTMLHeadingElement> }) => <div className="ob-side"><Brand /><div className="ob-pitch"><h1 ref={title} tabIndex={title ? -1 : undefined}>{h}</h1><p>{p}</p></div><div className="ob-fig" aria-hidden="true"><PixelFigure look={null} h={380} /></div></div>

function SignIn({ onIn, onNew, from, link, focus }: { onIn: () => Promise<void>; onNew: () => void; from: string; link: boolean; focus: boolean }) {
  const title = useRef<HTMLHeadingElement>(null); useEffect(() => { if (focus) title.current?.focus() }, [])
  const [v, setV] = useState<Acc>({ name: '', username: '', password: '' }), [busy, setBusy] = useState(false), [bad, setBad] = useState<Bad | null>(null)
  const send = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return
    setBusy(true); setBad(null)
    try { await api('/login', { username: v.username, password: v.password }); await onIn() }
    catch (x) { setBad({ error: (x as Error).message, field: x instanceof ApiError ? x.field : undefined }) }
    setBusy(false)
  }
  return <div className="ob welcome">
    <Side h={from ? `${from} wants to train with you` : link ? 'Connect your laptop' : 'Your friends trained. Your turn.'} p={from ? 'Sign in, then say yes and Relay can call you both to find a time.' : link ? 'Sign in, then say yes to the laptop.' : 'Relay calls your friends in the app, in their language, and finds a time you can all do.'} />
    <main className="ob-main"><form className="ob-form" onSubmit={send} aria-busy={busy} noValidate>
      <h2 ref={title} tabIndex={-1}>Welcome back</h2>
      <AccountFields up={false} v={v} set={x => { setV(x); setBad(null) }} bad={bad} />
      {bad && !bad.field && <p className="ob-bad wide" role="alert">{bad.error}</p>}
      <button className="cta" disabled={busy}>{busy ? <><i className="spin" aria-hidden="true" />Signing you in</> : 'Sign in'}</button>
      <p className="ob-swap">New here? <button type="button" className="text" onClick={onNew}>Get started</button></p>
    </form></main>
  </div>
}

type Step = 'hello' | 'goal' | 'body' | 'bmi' | 'target' | 'experience' | 'kit' | 'hurts' | 'when' | 'lang' | 'pixel' | 'done' | 'account'
type Draft = Typed & { at: Step; goal?: Goal; target?: string; experience?: Profile['experience']; kit?: Profile['kit']; hurts?: string[]; days: number[]; time: string; lang?: Lang; look?: Look }
const FIELD_STEP: Record<string, Step> = { goal: 'goal', age: 'body', heightCm: 'body', weightKg: 'body', units: 'body', targetKg: 'target', experience: 'experience', kit: 'kit', hurts: 'hurts', days: 'when', time: 'when', lang: 'lang', head: 'pixel', name: 'account', username: 'account', password: 'account' }
const mine = (): Lang | undefined => (Object.keys(LANGS) as Lang[]).find(l => l.slice(0, 2) !== 'en' && navigator.language.startsWith(l.slice(0, 2)))

/** Where the answers of someone without an account wait, in this tab only. */
export const DRAFT = 'relay-setup'
const blank = (at: Step): Draft => ({ ...EMPTY, at, days: [], time: '', lang: mine() })
const localDay = () => { const n = new Date(); return new Date(n.getTime() - n.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }

/** The questions, ending in a first workout. Without an account (`state` is null) they start by showing what Relay does, and end by asking for one to keep it all. Saves the profile last, because the app opens as soon as there is one. */
export function Onboarding({ state, onDone, from, focus, onSignIn }: { state: State | null; onDone: () => Promise<void>; from?: string; focus?: boolean; onSignIn?: () => void }) {
  const key = state ? DRAFT + ':' + state.me.id : DRAFT, top: Step = state ? 'goal' : 'hello'
  const [d, setD] = useState<Draft>(() => { const fresh = blank(top); try { const kept = (k: string): Partial<Draft> => JSON.parse(sessionStorage.getItem(k) ?? '{}'), last = kept(DRAFT), d: Draft = { ...fresh, ...(last.goal ? last : kept(key)) }; // answers given just now, signed out, are the newest
     return state && d.at === 'account' ? { ...d, at: 'done' } : d } catch { return fresh } })
  const [acc, setAcc] = useState<Acc>({ name: '', username: '', password: '' }), made = useRef(false)
  const [wrong, setWrong] = useState<Wrong | null>(null), [slip, setSlip] = useState<Slip | null>(null), [err, setErr] = useState<{ error: string; field?: string } | null>(null), [busy, setBusy] = useState(false), [young, setYoung] = useState(false), left = useRef(false), title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (!left.current) try { sessionStorage.setItem(key, JSON.stringify(d)); if (state) sessionStorage.removeItem(DRAFT) } catch { /* storage is off or full: it still works until a reload */ } }, [d, key])

  const r = readBody(d), body = 'body' in r ? r.body : null, units = unitsOf(d), stop = body && d.goal ? goalStop(d.goal, body) : null
  const steps: Step[] = [...(state ? [] : ['hello' as const]), 'goal', 'body', 'bmi', ...(body && d.goal && targetLimits(d.goal, body) ? ['target' as const] : []), 'experience', 'kit', 'hurts', 'when', 'lang', 'pixel', 'done', ...(state ? [] : ['account' as const])]
  const at: Step = steps.includes(d.at) && (body || steps.indexOf(d.at) < steps.indexOf('bmi')) ? d.at : top, i = steps.indexOf(at), asks = steps.filter(x => x !== 'hello'), n = (asks as Step[]).indexOf(at)
  const put = (x: Partial<Draft>) => { setWrong(null); setSlip(null); setErr(null); setD(o => ({ ...o, ...x })) }
  /** Each step is a page in the browser's history, so the phone's back button goes to the last question. */
  const go = (to: Step, x: Partial<Draft> = {}) => { history.pushState({ setup: to, n: (history.state?.n ?? 0) + 1 }, ''); put({ ...x, at: to }) }
  const next = (x: Partial<Draft> = {}) => go(steps[i + 1], x)
  const back = () => history.state?.n ? history.back() : put({ at: steps[i - 1] })
  useEffect(() => { const pop = (e: PopStateEvent) => { if (!left.current) put({ at: e.state?.setup ?? top }) }; addEventListener('popstate', pop); return () => removeEventListener('popstate', pop) }, [])
  const first = useRef(!focus)
  useEffect(() => { scrollTo(0, 0); if (first.current) first.current = false; else title.current?.focus({ preventScroll: true }) }, [at])

  const leave = async (then: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await then(); sessionStorage.removeItem(key); sessionStorage.removeItem(DRAFT); left.current = true; await unwind(); await onDone() } catch (x) { setErr({ error: (x as Error).message, field: x instanceof ApiError ? x.field : undefined }); setBusy(false) } }
  const profile = (): Profile => { const t = readTarget(d.goal!, body!, d.target ?? '', units); return { goal: d.goal!, ...body!, sex: null, targetKg: 'kg' in t ? t.kg : null, experience: d.experience!, kit: d.kit!, hurts: d.hurts ?? [], days: d.days, time: d.time, lang: d.lang!, units } }
  const face = d.look ?? state?.me.look ?? null
  const save = async () => { if (d.look) await api('/look', d.look, 'PUT'); await api('/profile', profile(), 'PUT') }
  /** Trying again after the account was made only sends what is still missing. */
  const join = async () => { if (!made.current) { await api('/register', { ...acc, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }); made.current = true } await save() }
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (busy || at === 'pixel') return
    if (at === 'body') { if (d.age.trim() && Number(d.age) < 13) { state ? put({ age: '' }) : setD(blank('goal')); return setYoung(true) } if ('wrong' in r) { setWrong(r.wrong); return focusBad(r.wrong.field) } if ('slip' in r) return setSlip(r.slip) }
    if (at === 'target') { const t = readTarget(d.goal!, body!, d.target ?? '', units); if ('wrong' in t) return setWrong(t.wrong) }
    if (at === 'bmi' && steps[3] === 'target' && !d.target) return next({ target: startTarget(d.goal!, body!, units) })
    at === 'account' ? leave(join) : at === 'done' && state ? leave(save) : next()
  }
  const focusBad = (f: string) => document.getElementById(f === 'age' ? 'b-age' : f === 'weightKg' ? 'b-w' : d.hu === 'cm' ? 'b-h' : 'b-ft')?.focus()

  if (at === 'hello') return <div className="ob welcome hello">
    <Side h={from ? `${from} wants to train with you` : 'Your friends trained. Your turn.'} p={from ? 'Answer a few questions, see your first workout, then say yes.' : 'The gym app that gets your friends there too.'} title={title} />
    <main className="ob-main"><form className="ob-form" onSubmit={submit}>
      <div className="card">{([['phone', 'Relay calls your friends', 'In the app, in their language, and finds a time you can all do'], ['mic', 'Say your sets', '"Bench saath kilo, aath, aath, saat" becomes three logged sets'], ['cam', 'Bring your own plan', 'Take a photo of it and start lifting']] as const).map(([icon, t, sub]) => <div className="row" key={icon}><span className="ico soft"><Icon n={icon} /></span><span className="t"><strong>{t}</strong><small>{sub}</small></span></div>)}</div>
      <button className="cta">Get my first workout</button>
      <p className="ob-hint mid">No account needed yet.</p>
      {!from && !new URLSearchParams(location.search).has('link') && <><button type="button" className="cta light" disabled={busy} onClick={() => leave(() => api('/demo', { tz: Intl.DateTimeFormat().resolvedOptions().timeZone }))}>{busy ? <><i className="spin" aria-hidden="true" />Getting your friends ready</> : 'Try the demo'}</button>
      <p className="ob-hint mid">One tap. Two made-up friends, and Relay calls you. <a className="text" href="https://cdn.jsdelivr.net/gh/SinghRohaan/Relay@main/docs/relay-film.mp4" target="_blank" rel="noopener">Watch the film</a></p>{err && <p className="ob-bad wide" role="alert">{err.error}</p>}</>}
      <p className="ob-swap">Already have an account? <button type="button" className="text" onClick={onSignIn}>Sign in</button></p>
    </form></main></div>
  if (young) return <TooYoung back={() => { put({}); setYoung(false) }} onDelete={state || made.current ? password => leave(() => api('/me', { password }, 'DELETE')) : undefined} busy={busy} err={err?.error} />
  const view: Record<Exclude<Step, 'hello'>, () => { h: string; sub?: string; body: ReactNode; cta?: string | false; extra?: ReactNode }> = {
    goal: () => ({ h: state ? `Hi ${state.me.name.split(' ')[0]}, what do you want?` : 'What are you training for?', sub: 'Pick one. You can change it whenever you like.', cta: !!d.goal && 'Continue', body: <Pick label="Goal" value={d.goal} options={GOALS.map(([k, t, s, n]) => [k, t, s, <GoalIcon n={n} />])} onPick={goal => next({ goal, ...(goal === d.goal ? {} : { target: undefined }) })} /> }),
    body: () => ({ h: 'A few numbers', sub: 'Only you ever see these. Your friends never do.', body: <BodyFields t={d} wrong={wrong} slip={slip} set={x => put({ ...x, target: undefined })} /> }),
    bmi: () => ({ h: body!.age < ADULT ? 'About your numbers' : 'Where you are now', body: <><BmiPanel body={body!} units={units} compact={!!stop} />{stop ? <><div className="note green"><Icon n="heart" s="sm" /><span>{stop}</span></div><h2 className="ob-h2">Pick what fits better</h2><Pick label="Goal" options={GOALS.filter(g => g[0] !== 'lose').map(([k, t, s, n]) => [k, t, s, <GoalIcon n={n} />])} onPick={goal => { const target = startTarget(goal, body!, units); go(target ? 'target' : 'experience', { goal, target }) }} /></> : null}{body!.age >= ADULT && <BmiNotes />}</>, cta: !stop && 'Continue' }),
    target: () => ({ h: d.goal === 'gain' ? 'How far up?' : 'A first target', sub: d.goal === 'gain' ? 'Gaining slowly while you lift means more of it is muscle.' : 'Small and near works better than big and far. You can set the next one later.', body: <><TargetField goal={d.goal as 'gain' | 'lose'} body={body!} units={units} text={d.target ?? ''} set={target => put({ target })} wrong={wrong} /><p className="sub bmi-note">Dates are a rough guide, and many people take longer. {d.goal === 'lose' ? "Don't aim to lose weight while pregnant, and if food or weight has been hard for you, leave the target out." : band(bmi(body!.weightKg, body!.heightCm)) === 'above' ? "If it's muscle you want, getting stronger may be the better goal." : 'If eating is hard for you right now, a doctor or dietitian can help.'}</p></>, extra: <button type="button" className="cta light" onClick={() => next({ target: '' })}>Leave the target out</button> }),
    experience: () => ({ h: 'How long have you trained?', sub: 'So your first plan has the right number of sets.', cta: !!d.experience && 'Continue', body: <Pick label="Experience" value={d.experience} options={EXPERIENCE} onPick={experience => next({ experience })} /> }),
    kit: () => ({ h: 'What can you use?', cta: !!d.kit && 'Continue', body: <Pick label="What you can use" value={d.kit} options={KIT} onPick={kit => next({ kit })} /> }),
    hurts: () => ({ h: 'Does anything hurt?', sub: 'Relay leaves out exercises that press on it. Only you see this. Sharp pain that stays is one for a doctor.', body: <div className="chips big" role="group" aria-label="What hurts">{HURTS.map(h => <button key={h} type="button" className="chip" aria-pressed={!!d.hurts?.includes(h)} onClick={() => put({ hurts: d.hurts?.includes(h) ? d.hurts.filter(x => x !== h) : [...d.hurts ?? [], h] })}>{h}</button>)}</div>, cta: d.hurts?.length ? 'Continue' : 'Nothing hurts' }),
    when: () => ({ h: 'When do you train?', sub: "Relay has a plan ready for you on these days, and offers this time first. It's fine to move them.", cta: d.days.length > 0 && !!d.time && 'Continue', body: <><h2 className="ob-h2">Days</h2><DayPick days={d.days} set={days => put({ days })} /><h2 className="ob-h2">Time</h2><TimePick time={d.time} set={time => put({ time })} /></> }),
    lang: () => ({ h: 'Which language should Relay speak?', sub: 'For calls. You can mix in English, like you do with friends.', cta: !!d.lang && 'Continue', body: <LangPick lang={d.lang} set={lang => put({ lang })} /> }),
    pixel: () => ({ h: 'Make your pixel person', sub: 'They stand in for you here, and your friends see them too.', body: <PixelMe look={face} onSkip={() => next()} onDone={look => next({ look })} />, cta: false }),
    done: () => { const p = profile(), n = (kg: number) => weightText(kg, units), what = p.targetKg ? `Get from ${n(p.weightKg).replace(/ \w+$/, '')} to ${n(p.targetKg)}` : { gain: 'Gain weight', lose: 'Lose weight', maintain: 'Stay where you are', stronger: 'Get stronger' }[p.goal]
      const plan = makePlan([], p, localDay())
      return { h: state ? `You're set, ${state.me.name.split(' ')[0]}` : 'Your first workout', sub: state ? undefined : 'Made from your answers. Relay changes it as you train.', body: <><div className="panel ob-plan"><div><small>Your plan</small><p>{what} by training {daysText(p.days)} at {clock(p.time)} {{ gym: 'in the gym', dumbbells: 'with dumbbells', none: 'with your own body weight' }[p.kit]}.</p></div><PixelFigure look={face} h={150} /></div>
        {plan.lifts.length > 0 && <div style={{ marginBottom: 10 }}><h2 className="ob-h2">{plan.title}</h2><PlanList rows={planRows(plan)} /></div>}
        <div className="card">{p.hurts.length > 0 && <div className="row"><span className="ico soft"><Icon n="shield" /></span><span className="t"><strong>Going easy on your {list(p.hurts.map(h => h.toLowerCase()))}</strong></span></div>}<div className="row"><span className="ico soft"><Icon n="phone" /></span><span className="t"><strong>Relay speaks {LANGS[p.lang][1]}</strong><small>In calls, once you turn on your microphone</small></span></div><div className="row"><span className="ico soft"><Icon n="user" /></span><span className="t"><strong>Change any of it in You</strong></span></div></div></>, cta: state ? 'Open Relay' : 'Keep this plan' } },
    account: () => ({ h: 'Keep your plan', sub: "Make an account so it's here next time and you can add friends.", cta: made.current ? 'Try again' : 'Create account',
      body: <>{made.current ? null : <AccountFields up v={acc} set={x => { setAcc(x); setErr(null) }} bad={err} />}<div className="note green"><Icon n="shield" s="sm" /><span>Friends see your name, your pixel person and the workouts you share. Never your weight, your goal or what hurts.</span></div></>,
      extra: made.current ? undefined : <p className="ob-swap">Already have an account? <button type="button" className="text" onClick={onSignIn}>Sign in</button></p> }),
  }
  const s = view[at](), cta = s.cta ?? 'Continue'
  return <div className="ob setup">
    <div className="ob-side"><Brand /><div className="ob-pitch"><h2>{n < 4 ? 'First, a bit about you' : ['pixel', 'done', 'account'].includes(at) ? 'Nearly there' : 'So Relay knows when to ask'}</h2><p>{n < 4 ? 'What you want, and where you start from.' : ['pixel', 'done', 'account'].includes(at) ? "Then you're in." : "A few taps, then you're nearly there."}</p></div><div className="ob-fig" aria-hidden="true"><PixelFigure look={face} h={380} /></div></div>
    <main className="ob-main"><form className="ob-form" onSubmit={submit} noValidate>
      <div className="topbar">{i > 0 && <button type="button" className="circle-btn" onClick={back} aria-label="Back"><Icon n="back" /></button>}<div className="ob-bar" role="progressbar" aria-label="Setup" aria-valuemin={1} aria-valuemax={asks.length} aria-valuenow={n + 1} aria-valuetext={`Step ${n + 1} of ${asks.length}`}><i style={{ width: `${(n + 1) / asks.length * 100}%` }} /></div><span className="ob-n num" aria-hidden="true">{n + 1} of {asks.length}</span>{state && i === 0 && <button type="button" className="text" onClick={() => leave(() => api('/logout', {}))}>Sign out</button>}</div>
      <section className="screen" key={at}><h1 className="page-title" ref={title} tabIndex={-1}>{s.h}</h1>{s.sub && <p className="page-sub">{s.sub}</p>}<div className="pad">{s.body}{err && !(at === 'account' && ACC.includes(err.field ?? '')) && <p className="note sun" role="alert"><span>{err.error}{err.field && FIELD_STEP[err.field] !== at && <button type="button" className="text ob-goto" onClick={() => go(steps.includes(FIELD_STEP[err.field!]) ? FIELD_STEP[err.field!] : 'goal')}>Go back and fix it</button>}</span></p>}</div></section>
      {(cta || s.extra) && <div className="cta-bar">{cta && <button className="cta" disabled={busy}>{busy ? <><i className="spin" aria-hidden="true" />{at === 'account' ? 'Creating your account' : 'Saving'}</> : cta}</button>}{s.extra}</div>}
    </form></main>
  </div>
}

/** Someone under 13 can't use Relay. Nothing they typed is kept, and if they already made an account they can remove it. */
function TooYoung({ back, onDelete, busy, err }: { back: () => void; onDelete?: (password: string) => void; busy: boolean; err?: string }) {
  const [pass, setPass] = useState('')
  return <div className="ob setup"><div className="ob-side"><Brand /></div><main className="ob-main"><form className="ob-form" onSubmit={e => { e.preventDefault(); onDelete?.(pass) }}>
    <section className="screen"><h1 className="page-title" style={{ paddingTop: 34 }}>Relay is for people aged 13 and over</h1><p className="page-sub">Thanks for being honest. Come back when you're 13. {onDelete ? "Your age wasn't saved, and you can remove the account you just made." : 'Nothing you typed was saved.'}</p>{onDelete && <div className="pad">
      <div className={'input' + (err ? ' bad' : '')}><span><label htmlFor="ty-pass">Your password</label><input id="ty-pass" type="password" autoComplete="current-password" value={pass} aria-describedby="ty-err" onChange={e => setPass(e.target.value)} /></span></div><p id="ty-err" className="ob-bad" role="alert">{err}</p></div>}</section>
    <div className="cta-bar">{onDelete && <button className="cta" disabled={busy || !pass}>{busy ? 'Removing' : 'Remove my account'}</button>}<button type="button" className="cta light" onClick={back}>I typed my age wrong</button></div>
  </form></main></div>
}
