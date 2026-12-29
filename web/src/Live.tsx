import { useEffect, useMemo, useRef, useState } from 'react'
import type { Ring, State, Today } from '../../shared/api.ts'
import { answer, byLift, list, makePlan, next, past, when } from '../../shared/plan.ts'
import { fromPlan } from '../../shared/sets.ts'
import { Account } from './Account.tsx'
import { api, ApiError } from './api.ts'
import { BookOf, type Book } from './book.ts'
import { Ask, count, FriendSheet, Home, involved, InviteScreen, Join, Log, Mates, TodaysPlan, WorkoutSheet, type Kit, type Mate } from './LiveScreens.tsx'
import { PlanPhoto } from './PlanPhoto.tsx'
import { LinkLaptop } from './LinkLaptop.tsx'
import { ChatView, History, Safety } from './Screens.tsx'
import { Icon, Sheet, Tab } from './ui.tsx'
import { Ringing, VoiceCall } from './VoiceCall.tsx'
import { done, Finish, Library, newItem, Workout, type Draft, type Session } from './Workout.tsx'
import './live.css'

/** State that survives a reload, kept in this browser until it's saved or you sign out yourself. Another tab's change shows here too. */
function useKept<T>(key: string): [T | null, (v: T | null) => void] {
  const read = () => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null } catch { return null } }, [v, set] = useState(read)
  useEffect(() => { const h = (e: StorageEvent) => { if (e.key === key) set(read()) }; addEventListener('storage', h); return () => { removeEventListener('storage', h) } }, [])
  return [v, x => { set(x); try { x === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(x)) } catch { /* storage is off or full: it still works until a reload */ } }]
}
/** By username: a server that forgot its accounts gives you a new id when you sign up again, and the workout you were in is still here. */
const KEPT = 'relay.workout.'
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('')
const TABS: [string, string, string][] = [['home', 'Home', 'home'], ['chat', 'Relay', 'chat'], ['friends', 'Friends', 'friends'], ['progress', 'Progress', 'chart']]
const FULL = ['workout', 'finish', 'library', 'plan', 'photo', 'invite', 'ask', 'safety'], VIEWS = [...TABS.map(t => t[0]), 'you', ...FULL]
const fromHash = () => { const v = location.hash.slice(1); return VIEWS.includes(v) ? v : 'home' }
const clean = () => history.replaceState(null, '', location.pathname + location.hash)
const ringKey = (r: Ring) => `${r.kind} ${r.meet} ${r.at}`

/** The signed-in app. `refresh` reloads the state from the server right now. */
export function Live({ state: s, refresh }: { state: State; refresh: () => Promise<void> }) {
  const me = s.me, p = me.profile!, friends = s.friends as Mate[], [view, setView] = useState(fromHash), [run, setRun] = useState(0), [boot, setBoot] = useState(true), main = useRef<HTMLElement>(null)
  const [w, setW] = useKept<Session>(KEPT + me.username), [soon, setSoon] = useState<Today | null>(null) // an answer on its way to the server shows at once
  const today = soon ?? s.today, trained = s.mine.some(x => x.day === s.day)
  const plan = useMemo(() => makePlan(s.mine, p, s.day, today.short), [s, today.short]), setsDone = w ? done(w).reduce((n, l) => n + l.sets.length, 0) : 0
  const book = useMemo<Book>(() => ({ log: Object.fromEntries(byLift(s.mine).map(([n, x]) => [n, { when: when(x.day, s.day), sets: x.sets }])), target: n => past(s.mine, n).length ? next(n, s.mine, p, s.day).sets.map(x => x.reps) : [], start: n => next(n, s.mine, p, s.day).sets }), [s])
  const [toast, setToast] = useState<{ text: string; again?: () => void } | null>(null), [going, setGoing] = useState<string[]>([]), [hist, setHist] = useState<string | null>(null), [friend, setFriend] = useState<string | null>(null), [workout, setWorkout] = useState<string | null>(null), [drop, setDrop] = useState(false)
  // ?join is a friend's link, ?link comes from a laptop, and ?answer means Answer was pressed on one. That only brings you here: the ring itself waits for a tap, because a link must never start a call.
  const [url] = useState(() => new URLSearchParams(location.search)), [join, setJoin] = useState(url.get('join')), [link, setLink] = useState(url.get('link')), [call, setCall] = useState<{ ring: Ring | null } | null>(null), [declined, setDeclined] = useState('')
  const [msgs, setMsgs] = useState<{ from: 'b' | 'me'; text: string }[]>([]), [sending, setSending] = useState(false), [sendErr, setSendErr] = useState(''), locked = useRef(false), sent = useRef<Promise<void>>(Promise.resolve())

  const go = (v: string) => { if (v !== view) history.pushState(null, '', location.pathname + location.search + (v === 'home' ? '' : '#' + v)); setBoot(false); setToast(null); setView(v); setRun(n => n + 1) }
  useEffect(() => { const h = () => { setBoot(false); setView(fromHash()); setRun(n => n + 1) }; addEventListener('popstate', h); if (url.has('answer')) { clean(); if (!s.ring) setToast({ text: 'That call has ended.' }) } return () => removeEventListener('popstate', h) }, [])
  useEffect(() => { scrollTo(0, 0); if (!boot) main.current?.focus({ preventScroll: true }) }, [run])
  useEffect(() => { if (!toast || toast.again) return; const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t) }, [toast])

  // In the demo, the page asks the server to move the made-up friend along while a plan waits for him. Not in a hidden tab, or his call back would ring there unheard.
  const expecting = s.demo && !!s.meet && s.meet.host === me.id && !s.meet.closed && s.meet.people.some(x => ['asking', 'ringing', 'talking'].includes(x.answer))
  useEffect(() => { if (!expecting) return; let busy = false; const t = setInterval(() => { if (busy || document.hidden) return; busy = true; api('/demo/friend', {}).then(refresh).catch(() => {}).finally(() => { busy = false }) }, 2000); return () => clearInterval(t) }, [expecting, refresh])

  const act: Kit['act'] = async (key, f, ok) => {
    setGoing(x => [...x, key]); setToast(null)
    try { await f(); await refresh(); if (ok) setToast({ text: ok }); return true }
    catch (e) { const s = e instanceof ApiError ? e.status : 0; setToast({ text: (e as Error).message, again: s && s < 500 ? undefined : () => act(key, f, ok) }); return false } // trying again only helps when the server wasn't reached
    finally { setGoing(x => x.filter(y => y !== key)) }
  }
  /** Your answer for today lives on the server, so your friends, your laptop and your other browsers go by the same one. */
  const said = async (x: Today['said'], short = today.short, ok?: string) => {
    setSoon({ said: x, short }); const seen = x ? s.nudges : [], before = sent.current; let free = () => {}; sent.current = new Promise<void>(r => { free = r }); await before // one after the other, so the last answer is the one that counts
    const good = await act('today', () => Promise.all([api('/today', { said: x, short }, 'PUT'), ...seen.map(n => api(`/nudges/${n.id}/seen`, {}).catch(e => { if (e.status !== 404) throw e }))]), ok); free(); if (!good) setSoon(null)
  }
  useEffect(() => { if (soon && soon.said === s.today.said && soon.short === s.today.short) setSoon(null) }, [s])
  /** Answers today's question. "Not today" gets one offer of 30 minutes, unless you asked Relay to ask once. */
  const im: Kit['im'] = (x, short = false) => {
    const out = involved(s), others = !out ? [] : out.host === me.id ? out.people.filter(p => p.answer !== 'out').map(p => p.name) : [out.hostName]
    if (x === 'no' && (out || me.settings.push === 'once' || today.said === 'no')) x = 'out'
    if (x === 'in') go('plan'); else if (view !== 'home') go('home'); else scrollTo({ top: 0, behavior: 'smooth' })
    said(x, short, x === 'out' && others.length ? `Relay is telling ${list(others)} you can't make it.` : undefined)
  }
  const open = (items: Session['items'], title: string): Session => ({ id: newId(), items, started: Date.now(), title })
  const start = (empty = false) => { if (!w) setW(empty ? open([], 'Workout') : open(plan.lifts.map(l => ({ name: l.name, sets: l.sets.map(x => ({ ...x, done: false })) })), plan.title)); if (!empty && !trained && today.said !== 'in') said('in'); go('workout') }
  const send = async (d: Draft, shared: boolean) => {
    if (locked.current || !w) return
    locked.current = true; setSending(true); setSendErr('')
    try {
      await api('/workouts', { id: w.id, title: d.title.trim() || w.title, note: d.note, mins: Number(d.mins), lifts: done(w), shared, with: d.withs, at: w.last })
      await refresh(); setW(null); go('home'); setToast({ text: !shared ? 'Saved. Only you can see it.' : me.settings.tellFriends && friends.some(f => !f.trainedToday && !d.withs.includes(f.id)) ? "Posted. Relay is telling friends it's their turn." : 'Posted.' })
    } catch (e) { setSendErr((e as Error).message) }
    locked.current = false; setSending(false)
  }
  const opener = () => ({ from: 'b' as const, text: `${friends.some(f => f.trainedToday) ? answer('Who trained today?', s, plan) + ' ' : ''}${!plan.lifts.length ? 'Ask me about your log.' : trained ? `Next time: ${plan.title.toLowerCase()}.` : `Today's plan is ${plan.title.toLowerCase()}, ${count(plan.lifts.length, 'lift')}.`}` })
  const reply = (text: string) => { const a = answer(text, s, plan); setMsgs(m => [...(m.length ? m : [opener()]), { from: 'me', text }, { from: 'b', text: a === 'safety' ? 'Stop training and get help first.' : a }]); if (a === 'safety') go('safety') }

  const at = sending ? 'finish' : (view === 'workout' && !w) || (view === 'finish' && !setsDone) ? 'home' : view, full = FULL.includes(at), cur = TABS.some(t => t[0] === at) || at === 'you' ? at : 'home'
  const k: Kit = { s, friends, plan, trained, said: today.said, short: today.short, w, setsDone, go, act, busy: x => going.includes(x), im, setShort: short => said(today.said, short), start, drop: () => setDrop(true), call: () => setCall({ ring: null }), ask: t => { go('chat'); reply(t) }, history: n => { setToast(null); setHist(n) }, friend: n => { setToast(null); setFriend(n) }, workout: n => { setToast(null); setWorkout(n) } }
  const plus = () => go(w ? 'workout' : 'plan'), plusText = w ? 'Back to your workout' : 'Start a workout', top = byLift(s.mine)[0]?.[0]
  const ring = s.ring && !call && ringKey(s.ring) !== declined && !(s.ring.kind === 'checkin' && (w || today.said)) ? s.ring : null // no check-in once you answered or started
  const back = () => history.length > 1 ? history.back() : go('home'), oneFriend = friends.find(f => f.id === friend), oneWorkout = s.mine.find(x => x.id === workout)

  return <BookOf value={book}><div className={'app' + (boot ? ' boot' : '')}>
    <aside className="side"><div className="brand"><span className="ava Relay"><Icon n="relay" /></span>Relay</div>
      <nav aria-label="Main">{[...TABS, ['you', 'You', 'user']].map(([v, l, i]) => <button key={v} aria-current={cur === v ? 'page' : undefined} onClick={() => go(v)}><Icon n={i} />{l}</button>)}</nav>
      <button className="cta" style={{ marginTop: 14, height: 52, fontSize: 16 }} onClick={plus}><Icon n="plus" />{plusText}</button></aside>
    <main className={'main' + (full ? ' full' : '')} key={at + run} ref={main} tabIndex={-1}>
      {at === 'home' && <Home {...k} />}
      {at === 'chat' && <ChatView stamp="Today" msgs={msgs.length ? msgs : [opener()]} reply={reply} chips={['Who trained today?', ...(plan.lifts.length ? ['Why this plan?'] : []), ...(top ? ['When did I last train?', `What's my best ${top}?`] : [])]} />}
      {at === 'friends' && <Mates {...k} />}
      {at === 'progress' && <Log {...k} book={book} />}
      {at === 'you' && <Account state={s} refresh={refresh} />}
      {at === 'plan' && <TodaysPlan {...k} />}
      {at === 'ask' && <Ask k={k} back={back} />}
      {at === 'invite' && <InviteScreen back={back} />}
      {at === 'library' && <Library title="Exercises" onClose={back} onAdd={names => { const items = names.map(n => newItem(n, book)); setW(w ? { ...w, items: [...w.items, ...items] } : open(items, 'Workout')); go('workout') }} />}
      {at === 'photo' && <PlanPhoto hurts={p.hurts} adding={!!w} back={back} onUse={(title, lifts) => { const items = fromPlan(lifts); setW(w ? { ...w, items: [...w.items, ...items] } : open(items, title)); if (!w && !trained && today.said !== 'in') said('in'); go('workout') }} />}
      {at === 'workout' && w && <Workout w={w} set={setW} voice={s.voice} calling={!!call} onPhoto={() => go('photo')} onFinish={() => go('finish')} onHistory={setHist} onBack={() => go('home')} />}
      {at === 'finish' && w && <Finish w={w} friends={friends} tell={me.settings.tellFriends} busy={sending} error={sendErr} onDraft={draft => setW({ ...w, draft })} onBack={() => go('workout')} onSave={d => send(d, false)} onPost={d => send(d, true)} />}
      {at === 'safety' && <Safety back={back} onPause={() => im('out')} />}
    </main>
    {!full && <nav className="tabbar" aria-label="Main">{TABS.slice(0, 2).map(t => <Tab key={t[0]} t={t} on={cur === t[0]} go={go} />)}<button className="tab" aria-label={plusText} onClick={plus}><span className="new"><Icon n="plus" /></span></button>{TABS.slice(2).map(t => <Tab key={t[0]} t={t} on={cur === t[0]} go={go} />)}</nav>}
    {hist && <History name={hist} rows={past(s.mine, hist).slice(0, 10).map(x => ({ when: when(x.day, s.day), sets: x.sets }))} onClose={() => setHist(null)} />}
    {oneFriend && <FriendSheet k={k} f={oneFriend} onClose={() => setFriend(null)} />}
    {oneWorkout && <WorkoutSheet k={k} w={oneWorkout} onClose={() => setWorkout(null)} />}
    {drop && <Sheet title="Discard this workout?" sub={setsDone ? `${count(setsDone, 'logged set')} will be lost.` : 'No sets are logged yet.'} onClose={() => setDrop(false)}><div style={{ display: 'grid', gap: 8 }}><button className="cta danger" onClick={() => { setW(null); setDrop(false) }}>Discard</button><button className="cta tray" onClick={() => setDrop(false)}>Keep it</button></div></Sheet>}
    {join && <Join code={join} act={act} onClose={() => { clean(); setJoin(null) }} />}
    {link && <LinkLaptop code={link} onClose={() => { clean(); setLink(null); refresh() }} />}
    {ring && <Ringing ring={ring} onAnswer={() => { setDeclined(ringKey(ring)); setCall({ ring }) }} onDecline={() => { setDeclined(ringKey(ring)); act('decline', () => api('/ring/decline', {})) }} />}
    {call && <VoiceCall state={s} ring={call.ring} onClose={() => { setCall(null); refresh() }} />}
    {toast && <div className="toast" role={toast.again ? 'alert' : 'status'}><span>{toast.text}</span>{toast.again && <button onClick={toast.again}>Try again</button>}<button className="x" aria-label="Close" onClick={() => setToast(null)}><Icon n="x" s="sm" /></button></div>}
  </div></BookOf>
}
