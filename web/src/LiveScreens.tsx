// The screens of the real app. Everything shown here was logged or typed by someone; Live.tsx holds the state.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Friend, Look, Meet, State, Today, Workout } from '../../shared/api.ts'
import { byName } from '../../shared/exercises.ts'
import { ago, best, fourWeeks, list, showSet, showSets, weekday, weeksInARow, when, type Plan } from '../../shared/plan.ts'
import { api } from './api.ts'
import type { Book, Post } from './book.ts'
import { PixelFigure } from './PixelMe.tsx'
import { PostCard } from './Posts.tsx'
import { Month, PlanList, WeekBoard } from './Screens.tsx'
import { Athlete, Avatar, Disc, Head, Icon, Row, Sheet, Top } from './ui.tsx'
import { TONE, type Session } from './Workout.tsx'

export type Mate = Friend
/** What every screen gets. `act` runs something on the server, then reloads; a failure is shown with a way to try again. */
export type Kit = {
  s: State; friends: Mate[]; plan: Plan; trained: boolean; said: Today['said']; short: boolean; w: Session | null; setsDone: number
  go: (v: string) => void; act: (key: string, run: () => Promise<unknown>, ok?: string) => Promise<boolean>; busy: (key: string) => boolean
  im: (said: 'in' | 'no' | 'out', short?: boolean) => void; setShort: (b: boolean) => void; start: (empty?: boolean) => void; drop: () => void
  call: () => void; ask: (text: string) => void; history: (lift: string) => void; friend: (id: string) => void; workout: (id: string) => void
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
/** '19:00' becomes '7:00 pm' */
export const timeText = (t: string) => `${+t.slice(0, 2) % 12 || 12}:${t.slice(3)} ${+t.slice(0, 2) < 12 ? 'am' : 'pm'}`
/** A plan the way PlanList shows it. */
export const planRows = (plan: Plan) => plan.lifts.map(l => ({ name: l.name, sub: `${l.muscle}, ${count(l.sets.length, 'set')}`, kg: l.sets[0].kg === '' ? (byName(l.name)?.equipment === 'Bodyweight' ? 'No weight' : 'Your weight') : `${[...new Set(l.sets.map(x => x.kg))].join(', ')} kg`, reps: l.sets.map(x => x.reps).join(', ') + ' reps', why: l.why + (l.last ? ` Last time ${showSets(l.last.sets)}.` : '') }))
const hm = (at: number, tz: string | null) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz ?? undefined }).format(at)
const clockOf = (at: number, tz: string | null) => timeText(hm(at, tz))
const localDay = (at: number, tz: string | null) => new Intl.DateTimeFormat('en-CA', { timeZone: tz ?? undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
/** Your seat in today's meet, when a friend asked you. */
const seat = (s: State) => s.meet?.people.find(p => p.id === s.me.id)
const coming = (s: State) => s.meet?.status === 'deal' && (s.meet.host === s.me.id || seat(s)?.answer === 'yes') ? s.meet : null
const canAsk = ({ s, friends, trained }: Kit) => friends.length > 0 && !trained && (!s.meet || s.meet.status === 'off' || s.meet.status === 'alone' || seat(s)?.answer === 'out')
/** You can still say yes. Also after "Not now" or a missed call, until it starts or the host decides to go alone. */
const waits = (s: State) => ['asking', 'ringing', 'noanswer'].includes(seat(s)?.answer ?? '') && s.meet!.status !== 'off' && !s.meet!.closed
/** A plan with friends that you are part of or asked for, and that hasn't started. */
export const involved = (s: State) => s.meet && s.meet.status !== 'off' && !s.meet.closed && s.meet.people.length > 0 && (s.meet.host === s.me.id || !['out', undefined].includes(seat(s)?.answer)) ? s.meet : null
/** They already told you they can't today, so there is nothing left to nudge. */
const saidNo = (s: State, id: string) => s.meet?.status !== 'off' && s.meet?.people.find(p => p.id === id)?.answer === 'out'
/** Answers a friend's invitation, or decides about your own. */
const settle = (k: Kit, body: Record<string, string>) => k.act('meet', () => api(`/meets/${k.s.meet!.id}/${k.s.meet!.host === k.s.me.id ? 'decide' : 'answer'}`, body))

/** The one big thing to do now, from facts only. */
function hero(k: Kit): { from: string; title: string; lead: string; look?: Look | null; acts: ReactNode } {
  const { s, friends, plan, trained, said, w, setsDone, go, im, drop } = k, p = s.me.profile!, meet = coming(s), did = friends.filter(f => f.trainedToday), left = friends.filter(f => !f.trainedToday), today = weekday(s.day), names = plan.lifts.slice(0, 3).map(l => l.name)
  const from = new Date(s.day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }), white = (t: string, f: () => void) => <button className="btn white" onClick={f}>{t}</button>, glass = (t: string, f: () => void) => <button className="btn glass" onClick={f}>{t}</button>
  if (w) return { from, title: 'Your workout is still open.', lead: `${count(setsDone, 'set')} logged. Started ${localDay(w.started, s.tz) === localDay(Date.now(), s.tz) ? `at ${clockOf(w.started, s.tz)}` : ago(localDay(w.started, s.tz), localDay(Date.now(), s.tz))}.`, acts: <>{white('Back to your workout', () => go('workout'))}{glass('Discard', drop)}</> }
  if (!trained && waits(s)) return { from, look: friends.find(f => f.id === s.meet!.host)?.look, title: `${s.meet!.hostName} ${s.meet!.status === 'open' ? 'wants to train' : s.meet!.status === 'deal' ? 'is training' : 'is going alone'} at ${timeText(s.meet!.time)}.`, lead: `${s.meet!.title}. ${s.meet!.status === 'open' ? 'Can you make it?' : 'You can still join.'}`, acts: <>{white("I'm in", () => settle(k, { answer: 'yes', time: s.meet!.time }))}{glass("Can't today", () => settle(k, { answer: 'out' }))}</> }
  if (!trained && meet) { const others = [...(meet.host === s.me.id ? [] : [meet.hostName]), ...meet.people.filter(x => x.answer === 'yes' && x.id !== s.me.id).map(x => x.name)], mine = seat(s)?.time ?? meet.time
    return { from, title: `${meet.title} at ${timeText(mine)}.`, lead: `${list(others)} ${others.length > 1 ? 'are' : 'is'} in.`, acts: white('Open the plan', () => go('plan')) } }
  if (!trained && s.meet?.status === 'open' && !s.meet.closed && (seat(s)?.answer === 'yes' || seat(s)?.answer === 'counter')) { const mine = seat(s)!, t = timeText(mine.time ?? s.meet.time)
    return { from, look: friends.find(f => f.id === s.meet!.host)?.look, title: mine.answer === 'yes' ? `You're in at ${t}.` : `You suggested ${t}.`, lead: mine.answer === 'yes' ? `${s.meet.title} with ${s.meet.hostName}. Waiting for the others.` : `Relay is checking with ${s.meet.hostName}.`, acts: <>{white('Open the plan', () => go('plan'))}{glass("Can't today", () => settle(k, { answer: 'out' }))}</> } }
  const own = !trained && s.meet?.host === s.me.id ? s.meet as Meet & { ask?: string | null } : null, by = own?.ask && own.people.find(x => x.time === own.ask), dodger = own?.people.find(x => x.dodge && !x.note && x.answer === 'talking') // his message comes with the time he can make, so by then the dodge is over
  if (own?.status === 'open' && dodger?.dodge) return { from, look: friends.find(f => f.id === dodger.id)?.look, title: '“Haan haan, dekhte hain.”', lead: `“Yeah yeah, we'll see”, says ${dodger.name}. Sarvam Prism: ${dodger.dodge.score}% likely a dodge. Relay is asking again.`, acts: white('Open the plan', () => go('plan')) }
  if (own?.status === 'open') return own.ask ? { from, look: friends.find(f => by && f.id === by.id)?.look, title: `${by ? `${by.name} can do` : 'How about'} ${timeText(own.ask)}. Okay?`, lead: `You asked for ${timeText(own.time)}.`, acts: <>{white(`OK, ${timeText(own.ask)}`, () => settle(k, { choice: 'accept', time: own.ask! }))}{glass(`Keep ${timeText(own.time)}`, () => settle(k, { choice: 'keep' }))}</> }
    : { from, title: `Asking ${list(own.people.map(x => x.name))}.`, lead: `${own.title}, from ${timeText(own.time)}. Their answers show up here.`, acts: white('Open the plan', () => go('plan')) }
  if (own?.status === 'alone') return { from, title: `${own.title}, going alone.`, lead: own.people.some(x => x.answer === 'yes' || x.answer === 'counter') || !own.people.length ? 'Your plan is ready when you are.' : 'Nobody could make it today. Your plan is ready when you are.', acts: <>{white('Open the plan', () => go('plan'))}{glass('Not today', () => im('out'))}</> }
  if (!trained && said === 'no') return { from, title: '30 minutes, three lifts?', lead: names.length ? `${list(names)}. Then you're done.` : 'Every lift Relay knows loads something that hurts today. Rest is fine.', acts: <>{names.length > 0 && white('Fine, 30 minutes', () => im('in', true))}{glass('Really not today', () => im('out'))}</> }
  if (!trained && said === 'out') return { from, title: 'Okay. Not today.', lead: "Relay won't ask again until tomorrow.", acts: white('Changed my mind', () => im('in')) }
  if (!trained && said === 'in') return { from, title: `${plan.title} today.`, lead: plan.lifts.length ? `${count(plan.lifts.length, 'lift')}${plan.short ? ', about 30 minutes' : ''}. Your plan is ready.` : 'Nothing Relay knows is safe for what hurts. You can still log your own workout.', acts: <>{white('Open the plan', () => go('plan'))}{canAsk(k) && glass('Ask friends to come', () => go('ask'))}</> }
  const answer = <>{white("I'm in", () => im('in'))}{glass('Not today', () => im('no'))}</>, next = plan.title.toLowerCase()
  if (!trained && did.length) {
    const last = s.feed.find(x => x.user === did[0].id), fact = did.length === 1 && last ? `${count(last.mins, 'minute')}, ${count(last.lifts.length, 'exercise')}. ` : ''
    return { from, look: did[0].look, title: `${list(did.map(f => f.name))} trained. Your turn.`, lead: fact + (!plan.lifts.length ? 'Are you coming today?' : s.me.settings.tone === 'straight' ? `Next for you: ${next}.` : s.me.settings.tone === 'savage' ? `You have had all day. ${plan.title} is waiting.` : `Are you coming today? You're up for ${next}.`), acts: answer }
  }
  const invite = white('Invite a friend', () => go('invite'))
  if (!trained && p.days.includes(today)) return { from, title: `${plan.lifts.length ? plan.title : 'Training'} today?`, lead: `${DAYS[today]} is one of your training days, usually at ${timeText(p.time)}.${friends.length ? ' None of your friends have trained yet. Go first.' : ''}`, acts: answer }
  if (trained) return friends.length ? left.length ? { from, title: 'Done. Now push the others.', lead: `${list(left.map(f => f.name))} ${left.length > 1 ? "haven't" : "hasn't"} posted a workout today.`, acts: <>{white("See who's left", () => go('friends'))}{glass('Your workouts', () => go('progress'))}</> }
    : { from, title: 'Everyone trained today.', lead: 'You and all your friends. Nobody left to push.', acts: white('See the week', () => go('friends')) } : { from, title: 'Done for today.', lead: 'It goes further with someone chasing you. Invite a friend.', acts: <>{invite}{glass('Your workouts', () => go('progress'))}</> }
  if (!friends.length) return { from, title: 'Train with a friend.', lead: 'When they train, Relay tells you it is your turn. When you train, it tells them.', acts: <>{invite}{glass("See today's plan", () => go('plan'))}</> }
  const soon = [1, 2, 3, 4, 5, 6, 7].find(n => p.days.includes((today + n) % 7)) ?? 7
  return { from, title: 'Rest day.', lead: `Next up is ${soon === 1 ? 'tomorrow' : DAYS[(today + soon) % 7]} at ${timeText(p.time)}. Your friends might still need a push.`, acts: <>{white('Train anyway', () => im('in'))}{glass('See your friends', () => go('friends'))}</> }
}

export function Home(k: Kit) {
  const { s, friends, trained, go, call, act, busy, im } = k, [t, setT] = useState(''), h = hero(k), told = !trained && !k.said && !k.w ? friends.filter(f => f.trainedToday).map(f => f.id) : []
  const nudges = trained ? [] : s.nudges.filter(n => !told.includes(n.fromId)) // the big line above already says it
  return <section className="screen wide live">
    <div className="hero">
      <div className="hero-top"><button className="round" onClick={() => go('you')} aria-label="You"><Avatar who={s.me.name} look={s.me.look} /></button><button className="search-pill glass phone-only" onClick={() => go('library')}><Icon n="search" s="sm" />Search exercises</button></div>
      <div className="from"><Icon n="relay" s="sm" />{h.from}</div>
      <h1>{h.title}</h1><p className="lead">{h.lead}</p><div className="answer">{h.acts}</div>
      <form className="ask" onSubmit={e => { e.preventDefault(); if (t.trim()) k.ask(t.trim()) }}><button type="button" className="attach" aria-label="Talk to Relay" onClick={call}><Icon n="mic" /></button><input value={t} maxLength={300} onChange={e => setT(e.target.value)} placeholder="Who trained today?" aria-label="Ask Relay" /><button className="send" aria-label="Send"><Icon n="up" /></button></form>
      <div className="actions"><Disc icon="friends" label="Call friends" onClick={() => go(!friends.length ? 'invite' : canAsk(k) || trained ? 'ask' : 'friends')} /><Disc icon="phone" label="Call me" onClick={call} /><Disc icon="lift" label="Workout" onClick={() => go(k.w ? 'workout' : 'plan')} /><Disc icon="plus" label="Add friend" onClick={() => go('invite')} /></div>
      <div className="hero-fig" aria-hidden="true">{h.look ?? s.me.look ? <PixelFigure look={h.look ?? s.me.look} h={330} /> : <Athlete move="run" face={-1} w={300} h={400} />}</div>
    </div>
    <div className="pad cols home">
      <div className="aside">
        {s.demo && <Demo k={k} />}
        {nudges.map(n => <div className="card nudge" key={n.id} role="status"><Row who={n.from} look={friends.find(f => f.id === n.fromId)?.look} title={n.text} sub={clockOf(n.at, s.tz)} right={<button className="circle-btn" aria-label={`Dismiss the nudge from ${n.from}`} disabled={busy('seen' + n.id)} onClick={() => act('seen' + n.id, () => api(`/nudges/${n.id}/seen`, {}))}><Icon n="x" s="sm" /></button>} />{!k.said && !k.w && !involved(s) && <div className="acts2"><button className="btn sm" onClick={() => im('in')}>I'm in</button><button className="btn sm soft" onClick={() => im('no')}>Not today</button></div>}</div>)}
        {s.meet && <MeetCard k={k} meet={s.meet} />}
        <Head t="Trained today?" right={friends.length ? <button onClick={() => go('friends')}>This week</button> : undefined} /><TrainedToday {...k} />
        {!s.devices.length && <div className="desk-only"><Head t="While you work" /><button className="banner" onClick={() => go('you')}><div className="t"><strong>Relay on your laptop</strong><small>Stands on your screen and tells you when a friend trained</small></div><Icon n="right" /></button></div>}
        {!s.voice && <div className="note sun" style={{ marginTop: 12 }}><Icon n="mic" s="sm" /><span>This Relay has no Sarvam key yet, so calls work by tapping and typing. Run npm run key to give it a voice.</span></div>}</div>
      <div><Head t="From your friends" /><Feed {...k} /></div>
    </div>
  </section>
}

/** What to try, and what is made up, for a guest. */
function Demo({ k }: { k: Kit }) {
  return <div className="card p demo"><strong>You're in the demo</strong>
    <ol><li>Answer when Relay rings. Missed it? <button className="text" onClick={k.call}>Call me</button></li><li>Say yes, pick a time and ask your friends.</li><li>{k.s.voice ? 'Arjun dodges in Hindi. Watch Relay catch it, ask again and call you back in English.' : 'Arjun answers in Hindi. Relay calls you back with the time he can make.'}</li><li>Open a workout and say your sets out loud.</li></ol>
    <p className="sub">Arjun and Meera are made up and their replies were written in advance. {k.s.voice && "What you say is really heard and understood by Sarvam's models, and Arjun's Hindi is really translated. "}{k.s.tz && "It's late where you are, so the demo runs on an early evening clock. "}Leaving deletes the demo.</p>
    <button className="btn sm soft" disabled={k.busy('demo')} onClick={() => k.act('demo', async () => { await api('/demo/end', {}); try { localStorage.removeItem('relay.workout.' + k.s.me.username) } catch { /* storage is off */ } })}>Leave the demo</button></div>
}

/** Who has trained today, who hasn't, and a button to have Relay tell them. */
export function TrainedToday({ s, friends, trained, act, busy, go }: Kit) {
  const done = <span className="pill good">Trained</span>, of = (id: string) => s.feed.find(w => w.user === id), mine = s.mine.find(w => w.day === s.day), sub = (w?: Workout) => w && `At ${clockOf(w.at, s.tz)}, ${count(w.mins, 'minute')}`
  if (!friends.length) return <div className="card">{trained && <Row who={s.me.name} look={s.me.look} title="You" sub={sub(mine)} right={done} />}<Row icon="friends" title="Nobody to chase yet" sub="Friends you add show up here" right={<button className="btn sm" onClick={() => go('invite')}>Invite</button>} /></div>
  return <div className="card">
    {trained && <Row who={s.me.name} look={s.me.look} title="You" sub={sub(mine)} right={done} />}
    {[...friends].sort((a, b) => +b.trainedToday - +a.trainedToday).map(f => <Row key={f.id} who={f.name} look={f.look} title={f.name} sub={f.trainedToday ? sub(of(f.id)) : f.lastDay ? `Last trained ${ago(f.lastDay, s.day)}` : 'No shared workouts yet'}
      right={f.trainedToday ? done : saidNo(s, f.id) ? <span className="pill">Not today</span> : f.nudged ? <span className="pill">Nudged</span> : <button className="btn sm soft" aria-label={`Nudge ${f.name}`} disabled={busy('nudge' + f.id)} onClick={() => act('nudge' + f.id, () => api('/nudges', { to: f.id }), `Nudge sent to ${f.name}.`)}>Nudge</button>} />)}
  </div>
}

function Feed({ s, friends, act, history, go }: Kit) {
  const [likes, setLikes] = useState<Record<string, boolean>>({}), me = s.me.id // a like shows at once and goes back if it fails
  const post = (w: Workout): Post => { const mine = w.user === me, day = when(localDay(w.at, s.tz), localDay(Date.now(), s.tz)), on = likes[w.id] ?? w.likes.includes(me), others = w.likes.filter(x => x !== me)
    return { id: w.id, when: `${day}, ${clockOf(w.at, s.tz)}`, title: w.title, note: [w.note, w.with.length ? `With ${list(w.with)}.` : ''].filter(Boolean).join(' ') || undefined, comments: w.comments, likes: on ? [...others, me] : others, who: mine ? 'You' : w.who, look: mine ? s.me.look : friends.find(f => f.id === w.user)?.look, lifts: w.lifts, mins: w.mins } }
  if (!s.feed.length) return <div className="card p blank"><span className="ico soft"><Icon n="lift" /></span><strong>No posts yet</strong><p className="sub">{friends.length ? 'Workouts you and your friends share show up here. Yours can be the first.' : 'Workouts you and your friends share show up here. Invite someone to train with.'}</p><button className="btn sm" onClick={() => go(friends.length ? 'plan' : 'invite')}>{friends.length ? "See today's plan" : 'Invite a friend'}</button></div>
  return <>{s.feed.map(w => <PostCard key={w.id} post={post(w)} me={me} onHistory={history} onComment={(text, on) => act('say' + w.id, () => api(`/workouts/${w.id}/comments`, { text: on ? `On ${on}: ${text}` : text }))}
    onLike={async on => { setLikes(x => ({ ...x, [w.id]: on })); await act('like' + w.id, () => api(`/workouts/${w.id}/like`, { on })); setLikes(({ [w.id]: _, ...x }) => x) }} />)}<p className="sub" style={{ textAlign: 'center', padding: 10 }}>You're all caught up.</p></>
}

export function Mates(k: Kit) {
  const { s, friends, go, friend } = k, monday = Date.parse(s.day) - weekday(s.day) * 86400000, mine = [...new Set(s.mine.map(w => (Date.parse(w.day) - monday) / 86400000).filter(d => d >= 0 && d < 7))]
  const rows = [{ id: s.me.id, name: 'You', who: s.me.name, look: s.me.look, days: mine }, ...friends.map(f => ({ id: f.id, name: f.name, look: f.look, days: f.week, onClick: () => friend(f.id) }))].sort((a, b) => b.days.length - a.days.length)
  return <section className="screen wide live"><h1 className="page-title" style={{ paddingTop: 22 }}>Friends</h1><div className="pad cols">
    <div><Head t="Who trained this week" /><WeekBoard rows={rows} now={weekday(s.day)} /><p className="sub" style={{ padding: '10px 8px 0' }}>{friends.length ? 'Counted from the workouts your friends shared, and all of yours.' : 'Add a friend and their week shows up next to yours.'}</p></div>
    <div><Head t="Trained today?" /><TrainedToday {...k} /><button className="cta light" style={{ marginTop: 12 }} onClick={() => go('invite')}><Icon n="plus" />Invite a friend</button></div>
  </div></section>
}

export function Log({ s, book, go, history, workout }: Kit & { book: Book }) {
  const days = [...new Set(s.mine.map(w => w.day))], grid = fourWeeks(s.day), week = days.filter(d => d >= grid[21] && d <= s.day).length, run = weeksInARow(days, s.day), [all, setAll] = useState(false), lifts = Object.keys(book.log), recent = days.filter(d => d >= grid[0]).length
  if (!s.mine.length) return <section className="screen live"><h1 className="page-title" style={{ paddingTop: 22 }}>Your workouts</h1><div className="pad"><div className="card p blank"><span className="ico soft"><Icon n="chart" /></span><strong>Nothing logged yet</strong><p className="sub">After your first workout you'll see your days, your weeks in a row and every lift here.</p><button className="btn sm" onClick={() => go('plan')}>See today's plan</button></div></div></section>
  return <section className="screen wide live"><h1 className="page-title" style={{ paddingTop: 22 }}>Your workouts</h1><div className="pad cols">
    <div><div className="panel"><small>This week</small><div className="amount">{week}<em>{week === 1 ? 'day' : 'days'}</em></div><small>{!run ? 'Train this week to start a new run of weeks' : run === 1 && week ? 'Train next week too and it is two weeks in a row' : `${count(run, 'week')} in a row with at least one workout${week ? '' : '. Train this week to keep it going'}`}</small></div>
      <Head t="Last four weeks" right={<small>{count(recent, 'day')}</small>} /><Month grid={grid} days={days} today={s.day} />
      <Head t="Your lifts" right={<small>Best set last time</small>} /><div className="card">{lifts.slice(0, all ? undefined : 6).map(x => <Row key={x} icon="lift" tone={TONE[byName(x)?.muscle ?? 'Core']} title={x} sub={book.log[x].when} right={<span className="r">{showSet(best(book.log[x].sets))}<small>{count(book.log[x].sets.length, 'set')}</small></span>} onClick={() => history(x)} />)}</div>
      {lifts.length > 6 && !all && <button className="cta light" style={{ marginTop: 10 }} onClick={() => setAll(true)}>Show all {lifts.length}</button>}</div>
    <div><Head t="Every workout" /><div className="card">{s.mine.map(w => <Row key={w.id} icon={w.shared ? 'friends' : 'shield'} title={w.title} sub={`${when(w.day, s.day)}, ${count(w.mins, 'minute')}, ${count(w.lifts.length, 'exercise')}`} right={w.shared ? undefined : <span className="pill">Private</span>} chev onClick={() => workout(w.id)} />)}</div></div>
  </div></section>
}

export function TodaysPlan(k: Kit) {
  const { s, plan, trained, short, setShort, start, go, w } = k, p = s.me.profile!, meet = coming(s)
  return <section className="screen">
    <div className="detail"><div className="bar"><button className="circle-btn glass" onClick={() => go('home')} aria-label="Back"><Icon n="back" /></button><button className="circle-btn glass" onClick={() => go('chat')} aria-label="Ask Relay about this plan"><Icon n="chat" /></button></div>
      <h1 className="words">{plan.lifts.length ? plan.title : 'Take it easy'}</h1><p className="when">{trained ? 'You trained today, so this is for next time.' : meet ? `Today at ${timeText(seat(s)?.time ?? meet.time)}` : plan.lifts.length ? 'Planned from your log and what you told Relay.' : 'Every exercise Relay knows for your kit loads something that hurts.'}</p></div>
    <div className="pad">
      {plan.lifts.length > 0 && <div className="chips x" style={{ marginBottom: 12 }}><button className="chip" aria-pressed={short} onClick={() => setShort(!short)}><Icon n="clock" s="sm" />Only 30 minutes</button><button className="chip" onClick={() => go('you')}><Icon n="shield" s="sm" />{p.hurts.length ? 'Change what hurts' : 'Something hurts'}</button></div>}
      {plan.hurts.length > 0 && <div className="note sun" style={{ margin: '0 0 12px' }}><Icon n="shield" s="sm" /><span>{plan.cut.length ? `Left out because of your ${list(plan.hurts).toLowerCase()}: ${list(plan.cut)}. ` : `Planned around your ${list(plan.hurts).toLowerCase()}. `}If the pain is sharp or stays, stop and see a doctor or a physio.</span></div>}
      {plan.lifts.length > 0 && <PlanList key={String(short)} rows={planRows(plan)} />}
      {s.voice && <button className="cta light" style={{ marginTop: 12 }} onClick={() => go('photo')}><Icon n="cam" />Use a photo of your own plan</button>}
      <button className="cta light" style={{ marginTop: 10 }} onClick={() => start(true)}><Icon n="plus" />{w ? 'Back to your open workout' : 'Start an empty workout'}</button>
      {canAsk(k) && <button className="cta light" style={{ marginTop: 10 }} onClick={() => go('ask')}><Icon n="friends" />Ask friends to come</button>}
    </div>
    {plan.lifts.length > 0 && !w && <div className="cta-bar"><button className="cta" onClick={() => start()}>Start workout</button></div>}
  </section>
}

export function FriendSheet({ k, f, onClose }: { k: Kit; f: Mate; onClose: () => void }) {
  const [sure, setSure] = useState(false)
  return <Sheet title={f.name} sub={f.trainedToday ? 'Trained today' : f.lastDay ? `Last trained ${ago(f.lastDay, k.s.day)}` : 'No shared workouts yet'} onClose={onClose}>
    {f.look && <div className="figure"><PixelFigure look={f.look} h={150} /></div>}
    {sure ? <><p className="sub" style={{ padding: '0 6px 12px' }}>You stop seeing each other's workouts, and neither of you gets nudges from the other. Relay doesn't tell them.</p><div style={{ display: 'grid', gap: 8 }}><button className="cta danger" disabled={k.busy('drop')} onClick={async () => { if (await k.act('drop', () => api('/friends/' + f.id, undefined, 'DELETE'), `${f.name} is no longer your friend here.`)) onClose() }}>Remove {f.name}</button><button className="cta tray" onClick={() => setSure(false)}>Keep them</button></div></>
      : <div style={{ display: 'grid', gap: 8 }}>{!f.trainedToday && !saidNo(k.s, f.id) && <button className="cta" disabled={f.nudged || k.busy('nudge' + f.id)} onClick={() => k.act('nudge' + f.id, () => api('/nudges', { to: f.id }), `Nudge sent to ${f.name}.`)}>{f.nudged ? 'Nudged today' : `Nudge ${f.name}`}</button>}<button className="cta tray" onClick={() => setSure(true)}>Remove friend</button></div>}
  </Sheet>
}

export function WorkoutSheet({ k, w, onClose }: { k: Kit; w: Workout; onClose: () => void }) {
  const [sure, setSure] = useState(false)
  return <Sheet title={w.title} sub={`${when(w.day, k.s.day)}, ${count(w.mins, 'minute')}. ${w.shared ? 'Your friends can see it.' : 'Only you can see it.'}`} onClose={onClose}>
    {w.note && <p style={{ padding: '0 6px 12px' }}>{w.note}</p>}
    <div className="card flat" style={{ marginBottom: 10 }}>{w.lifts.map((l, i) => <Row key={i} title={l.name} sub={showSets(l.sets)} />)}</div>
    {sure ? <><p className="sub" style={{ padding: '0 6px 12px' }}>This removes it from your log{w.shared ? ' and from the feed, with its likes and comments' : ''}. It can't be undone.</p><div style={{ display: 'grid', gap: 8 }}><button className="cta danger" disabled={k.busy('del')} onClick={async () => { if (await k.act('del', () => api('/workouts/' + w.id, undefined, 'DELETE'), 'Deleted.')) onClose() }}>Delete this workout</button><button className="cta tray" onClick={() => setSure(false)}>Keep it</button></div></>
      : <div style={{ display: 'grid', gap: 8 }}><button className="cta" onClick={onClose}>Close</button><button className="cta tray" onClick={() => setSure(true)}>Delete workout</button></div>}
  </Sheet>
}

/** Your link. Copying can be blocked by a browser, so the link itself is always there to select. */
export function InviteScreen({ back }: { back: () => void }) {
  const [url, setUrl] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), box = useRef<HTMLInputElement>(null)
  const get = () => { setErr(''); api<{ code: string }>('/invites', {}).then(r => setUrl(`${location.origin}/?join=${r.code}`), e => setErr(e.message)) }
  useEffect(get, [])
  const copy = () => { const no = () => { box.current?.select(); setMsg('Your browser blocked copying. The link is selected, so copy it yourself.') }; navigator.clipboard ? navigator.clipboard.writeText(url).then(() => setMsg('Copied. Send it to a friend.'), no) : no() }
  const share = () => navigator.share({ title: 'Train with me on Relay', text: 'Train with me on Relay. When one of us trains, the other gets a push.', url }).catch(() => {})
  return <section className="screen live"><Top back={back} /><h1 className="page-title">Train with friends</h1><p className="page-sub">Send this link. Once a friend opens it and says yes, you see when each other trains.</p><div className="pad">
    <label className="input"><small>Your link</small><input ref={box} readOnly value={url} placeholder={err ? '' : 'Making your link'} onFocus={e => e.currentTarget.select()} /></label>
    {err && <div className="note sun" role="alert"><Icon n="link" s="sm" /><span>{err} <button className="text" onClick={get}>Try again</button></span></div>}
    <div className="card" style={{ marginTop: 12 }}><Row icon="friends" tone="" title="They see workouts you share" sub="Title, note, exercises, sets and minutes" /><Row icon="shield" title="They never see the rest" sub="Weight, BMI, goal, what hurts, private workouts" /><Row icon="clock" title="The link works for at least a week" sub="Anyone who has it can add you, so send it to people you know" /></div></div>
    <div className="cta-bar"><p className="sub" role="status" style={{ textAlign: 'center', minHeight: 20 }}>{msg}</p>{'share' in navigator && <button className="cta" disabled={!url} onClick={share}><Icon n="up" />Share link</button>}<button className={'cta' + ('share' in navigator ? ' light' : '')} disabled={!url} onClick={copy}><Icon n="link" />Copy link</button></div></section>
}

/** Shown for /?join=CODE. */
export function Join({ code, onClose, act }: { code: string; onClose: () => void; act: Kit['act'] }) {
  const [name, setName] = useState(''), [err, setErr] = useState(''), [gone, setGone] = useState(false), [busy, setBusy] = useState(false)
  const look = () => { setErr(''); api<{ name: string }>('/invites/' + encodeURIComponent(code)).then(r => setName(r.name), e => { setErr(e.message); setGone(e.status === 404) }) }
  useEffect(look, [])
  const yes = async () => { setBusy(true); setErr(''); try { await api('/friends', { code }); onClose(); act('joined', async () => {}, `You and ${name} can see each other train now.`) } catch (e) { setErr((e as Error).message) } setBusy(false) }
  return <Sheet title={name ? `Train with ${name}?` : gone ? 'This link has ended' : 'Opening the invite'} sub={name ? `You and ${name} will see the workouts each other shares, and can nudge each other. Weight, BMI, goals and pain stay private.` : undefined} onClose={onClose}>
    {err && <p className="note sun" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
    <div style={{ display: 'grid', gap: 8 }}>{name ? <button className="cta" disabled={busy} onClick={yes}>{busy ? 'Adding' : `Add ${name}`}</button> : err && !gone ? <button className="cta" onClick={look}>Try again</button> : null}<button className="cta tray" onClick={onClose}>{gone ? 'Close' : 'Not now'}</button></div></Sheet>
}

const SAYS: Record<Meet['people'][number]['answer'], (time: string) => string> = { asking: () => 'Not reached yet', ringing: () => 'Their app is ringing', talking: () => 'Talking to Relay', yes: t => t ? `In at ${t}` : 'In', counter: t => t ? `Can do ${t}` : 'Suggested another time', out: () => "Can't today", noanswer: () => 'No answer' }
const PILL: Record<Meet['status'], [string, string]> = { open: ['wait', 'Asking'], deal: ['good', "It's on"], alone: ['', 'Going alone'], off: ['', 'Off'] }
/** Today's plan with friends, what everyone said, and your part in it. */
function MeetCard({ k, meet }: { k: Kit; meet: Meet & { ask?: string | null } }) {
  const [other, setOther] = useState<string | null>(null), { s, friends, busy } = k, host = meet.host === s.me.id, mine = seat(s), [tone, word] = PILL[meet.status], b = busy('meet'), live = meet.status !== 'off' && !meet.closed, by = friends.find(f => meet.people.some(p => p.id === f.id && p.time === meet.ask))
  const put = async (body: Record<string, string>) => { if (await settle(k, body)) setOther(null) }
  return <><Head t="Training together" right={<span className={'pill ' + tone}>{word}</span>} /><div className="card">
    <Row icon="clock" tone="" title={`${meet.title} at ${timeText(meet.time)}`} sub={meet.status === 'off' ? `${host ? 'You' : meet.hostName} called it off` : !meet.people.length ? 'Just you' : host ? 'You asked' : `${meet.hostName} asked`} />
    {meet.status !== 'off' && meet.people.map(p => <Row key={p.id} who={p.name} look={p.id === s.me.id ? s.me.look : friends.find(f => f.id === p.id)?.look} title={p.id === s.me.id ? 'You' : p.name} sub={SAYS[p.answer](p.time ? timeText(p.time) : '')} />)}
    {meet.people.map(p => p.dodge && <div className="letter" key={'d' + p.id}><p>{p.name} first said: {p.dodge.said}</p><small>“Yeah yeah, we'll see.” Sarvam Prism found that {p.dodge.score}% likely to be a dodge, so Relay asked again. You only see this in the demo.</small></div>)}
    {meet.people.map(p => p.note && <div className="letter" key={'n' + p.id}><p>{p.note.text}</p><small>{p.name} left this on the call{p.note.said ? `. In their words: ${p.note.said}` : ''}</small></div>)}
    {host && meet.ask && <div className="acts3"><p className="sub">{by ? `${by.name} can do ${timeText(meet.ask)}. Okay?` : `${timeText(meet.ask)} would work. Okay?`}</p><button className="btn sm" disabled={b} onClick={() => put({ choice: 'accept', time: meet.ask! })}>OK, {timeText(meet.ask)}</button><button className="btn sm soft" disabled={b} onClick={() => put({ choice: 'keep' })}>Keep {timeText(meet.time)}</button><button className="btn sm soft" disabled={b} onClick={() => put({ choice: 'alone' })}>Go alone</button></div>}
    {!host && live && mine && !k.trained && <div className="acts3">{mine.answer !== 'yes' && <button className="btn sm" disabled={b} onClick={() => put({ answer: 'yes', time: meet.time })}>I'm in at {timeText(meet.time)}</button>}<button className="btn sm soft" disabled={b} aria-expanded={other !== null} onClick={() => setOther(other === null ? meet.time : null)}>Another time</button>{mine.answer !== 'out' && <button className="btn sm soft" disabled={b} onClick={() => put({ answer: 'out' })}>Can't today</button>}
      {other !== null && <form className="between" onSubmit={e => { e.preventDefault(); if (other) put({ answer: 'counter', time: other }) }}><label className="input"><small>I can do</small><input type="time" required value={other} onChange={e => setOther(e.target.value)} /></label><button className="btn" disabled={b || !other}>Suggest it</button></form>}</div>}
    {host && live && !meet.ask && <div className="acts3"><button className="btn sm soft" disabled={b} onClick={() => put({ choice: 'cancel' })}>Call it off</button></div>}
  </div></>
}

const add = (t: string, n: number) => { const m = Math.min(1439, +t.slice(0, 2) * 60 + +t.slice(3) + n); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
/** Pick friends and a time window. Relay does the calling. */
export function Ask({ k, back }: { k: Kit; back: () => void }) {
  const p = k.s.me.profile!, now = hm(Date.now(), k.s.tz), soon = add(`${now.slice(0, 2)}:${String(Math.ceil(+now.slice(3) / 15) * 15).padStart(2, '0')}`, 15), first = p.time > soon ? p.time : soon
  const [who, setWho] = useState<string[]>([]), [from, setFrom] = useState(first), [to, setTo] = useState(add(first, 60)), [err, setErr] = useState(''), [busy, setBusy] = useState(false), names = k.friends.filter(f => who.includes(f.id)).map(f => f.name)
  const send = async () => { if (busy) return; if (from > to) return setErr('The end time is before the start time.'); setBusy(true); setErr('')
    try { await api('/meets', { friends: who, from, to, title: k.plan.lifts.length ? k.plan.title : 'Workout' }); k.go('home'); k.act('meet', async () => {}, `Relay is asking ${list(names)}.`) } catch (e) { setErr((e as Error).message); setBusy(false) } }
  return <section className="screen"><Top back={back} /><h1 className="page-title">Who should come?</h1><p className="page-sub">Relay calls them in the app, asks if they can make it, and settles on a time that works.</p><div className="pad">
    <div className="card">{k.friends.map(f => { const on = who.includes(f.id); return <button className="row" key={f.id} aria-pressed={on} onClick={() => setWho(on ? who.filter(x => x !== f.id) : [...who, f.id])}><Avatar who={f.name} look={f.look} /><span className="t"><strong>{f.name}</strong><small>{f.trainedToday ? 'Already trained today' : f.lastDay ? `Last trained ${ago(f.lastDay, k.s.day)}` : 'No shared workouts yet'}</small></span><span className="tick"><Icon n={on ? 'check' : 'plus'} s="sm" /></span></button> })}</div>
    <Head t="When can you start?" /><div className="between"><label className="input"><small>From</small><input type="time" value={from} onChange={e => { setFrom(e.target.value); setErr('') }} /></label><label className="input"><small>Until</small><input type="time" value={to} onChange={e => { setTo(e.target.value); setErr('') }} /></label></div>
    {err && <div className="note sun" role="alert"><Icon n="clock" s="sm" /><span>{err}</span></div>}</div>
    <div className="cta-bar"><button className="cta" disabled={!who.length || !from || !to || busy} onClick={send}><Icon n="phone" s="sm" />{busy ? 'Asking' : names.length ? `Call ${list(names)}` : 'Pick a friend'}</button></div></section>
}
