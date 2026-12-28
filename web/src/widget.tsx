import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/funnel-display/index.css'
import '@fontsource-variable/funnel-sans/index.css'
import './app.css'
import './buddy.css'
import type { DeviceState, Look, Settings } from '../../shared/api.ts'
import type { PixelMove } from '../../shared/pixel.ts'
import { Buddy, card, REMIND, useLife, type Card, type Kind, type Pick } from './Buddy.tsx'

// What the desktop process tells the window, and what the window may ask for (desktop/preload.cjs).
// friend, ring and go are real and come from the linked account. nudge, call and leave are the labelled samples.
type State = {
  move: PixelMove; face: number; side: 'left' | 'right'; card: Kind | 'today' | 'menu' | 'friend' | 'ring' | 'go' | 'link' | 'note' | null; n: number; glasses: number; roam: boolean
  say: string | null; act: { move: PixelMove; n: number } | null; asleep: boolean; room: [number, number]; look: Look | null; linked: boolean; chatty: Settings['chatty']
  code: { text?: string | null; error?: string } | null; nudge: { from: string; text: string } | null; ring: { kind: string; from: string; line: string } | null; plan: DeviceState['plan']; trained: boolean; fresh: boolean
}
type Host = { on: (state: (s: State) => void, eye: (e: [number, number] | null) => void) => void; hit: (b: boolean) => void; grab: (off: number) => void; drop: () => void; pet: () => void; answer: (yes: boolean) => void; menu: () => void; pick: (k: Pick) => void }
const host = (window as unknown as { relay: Host }).relay
document.documentElement.style.background = document.body.style.background = 'transparent'
document.body.style.overflow = 'hidden'

const GOAL = 8
const clock = (t: string) => `${+t.slice(0, 2) % 12 || 12}:${t.slice(3)}`, list = (x: string[]) => x.length < 2 ? x.join('') : x.slice(0, -1).join(', ') + ' and ' + x.at(-1)
/** Every card except the reminders, whose words live in Buddy.tsx. */
function cardFor(s: State): Card | null {
  const { plan } = s, mates = plan?.with.length ? 'With ' + list(plan.with) + '. ' : ''
  switch (s.card) {
    case 'today': {
      const water = <div className="buddy-body"><div><span>Water</span><span>{s.glasses} of {GOAL} glasses</span></div><div className="track"><i style={{ width: `${Math.min(1, s.glasses / GOAL) * 100}%` }} /></div></div>
      const [title, sub] = !s.linked ? ['Chest and back, 7:15', 'With Arjun and Priya. Sample plan.'] : !s.fresh ? ["Can't reach Relay", 'Your plan shows up here again once it answers.'] : s.trained ? ['You trained today', 'Rest is part of it.'] : plan ? [`${plan.title}, ${clock(plan.time)}`, mates || 'Your plan for today.'] : ['No training planned today', 'You can start one in the app any time.']
      return { icon: 'relay', tone: 'night', title, sub, body: water, yes: 'Add a glass', no: 'Close' }
    }
    case 'friend': return { icon: 'lift', tone: '', title: s.nudge?.text ?? '', sub: s.trained ? 'You already trained today.' : plan ? `Your plan: ${plan.title.toLowerCase()} at ${clock(plan.time)}.` : 'Are you training today?', yes: "I'm in", no: 'Later' }
    case 'ring': return { icon: 'phone', tone: 'night', title: s.ring?.kind === 'invite' ? `${s.ring.from} is asking` : 'Relay is calling', sub: s.ring?.line ?? '', yes: 'Answer', no: 'Not now' }
    case 'go': return { icon: 'run', tone: '', title: plan ? `${plan.title} at ${clock(plan.time)}` : 'Time to train', sub: mates + 'Shoes, bottle, go.', yes: "I'm ready", no: 'Later' }
    case 'link': return s.code?.error ? { icon: 'link', tone: 'sun', title: 'That did not work', sub: s.code.error, yes: 'Try again', no: 'Close' }
      : s.code?.text ? { icon: 'link', tone: 'night', title: 'Say yes in your browser', sub: 'Check that it shows this same code.', body: <div className="buddy-code">{s.code.text}</div>, yes: 'Open again', no: 'Cancel' }
        : { icon: 'link', tone: 'night', title: 'Getting a code', sub: 'One moment.', yes: 'Please wait', no: 'Cancel' }
    case 'note': return { icon: 'laptop', tone: 'soft', title: 'This laptop is disconnected', sub: 'It was removed from your account. Right-click me to connect again.', yes: 'OK' }
    case 'menu': case null: return null
    case 'call': return { ...card('call', s.n), sub: s.linked ? 'Sample. This is what a real one looks like.' : 'Sample. Connect your account for real ones.', yes: 'Got it', no: undefined }
    case 'leave': case 'nudge': { const c = card(s.card, s.n); return { ...c, sub: 'Sample. ' + c.sub } }
    default: return card(s.card, s.n)
  }
}
const MOVES: Partial<Record<NonNullable<State['card']>, PixelMove>> = { friend: 'wave', ring: 'wave', go: 'run', ...Object.fromEntries(Object.entries(REMIND).map(([k, r]) => [k, r.move])) }

function Widget() {
  const [s, set] = useState<State>({ move: 'idle', face: 0.35, side: 'right', card: null, n: 0, glasses: 0, roam: true, say: null, act: null, asleep: false, room: [0, 0], look: null, linked: false, chatty: 'some', code: null, nudge: null, ring: null, plan: null, trained: false, fresh: false }), [eye, setEye] = useState<[number, number] | null>(null)
  const root = useRef<HTMLDivElement>(null), posed = s.card ? MOVES[s.card] : undefined
  const life = useLife({ on: s.move === 'idle' && !posed && !s.say && s.card !== 'note' && s.card !== 'link', room: s.room, act: s.act, asleep: s.asleep })
  useEffect(() => {
    host.on(set, setEye)
    let was = false
    const mv = (e: MouseEvent) => { const now = !!document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-hit]'); if (now !== was) host.hit(was = now) }
    addEventListener('mousemove', mv); addEventListener('pointerup', host.drop); addEventListener('pointercancel', host.drop); addEventListener('lostpointercapture', host.drop)
  }, [])
  const move = s.move !== 'idle' ? s.move : posed ?? (s.say ? 'talk' : life.move), own = s.move === 'idle' && !posed && !s.say && life.move !== 'idle'
  // A grab starts from where the person is drawn, which can be a few steps away from the middle.
  const grab = (e: React.PointerEvent) => { const f = e.currentTarget as HTMLElement, r = f.getBoundingClientRect(); f.setPointerCapture(e.pointerId); host.grab(r.left + r.width / 2 - root.current!.clientWidth / 2) }
  return <div ref={root} style={{ width: 620 }}><Buddy look={s.look} move={move} face={own ? life.face : s.face} eye={eye} off={s.move === 'held' ? 0 : life.off} ms={s.move === 'held' ? 0 : life.ms} side={s.side} say={cardFor(s)} bubble={s.say}
    menu={s.card === 'menu' ? { roam: s.roam, quit: true, linked: s.linked, chatty: s.chatty } : null} onMenu={host.menu} onPick={host.pick} onPet={host.pet} onYes={() => host.answer(true)} onNo={() => host.answer(false)} drag={grab} /></div>
}
createRoot(document.getElementById('root')!).render(<Widget />)
