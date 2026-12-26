import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Look, Settings } from '../../shared/api.ts'
import { PixelPerson, type PixelMove } from '../../shared/pixel.ts'
import { calm, Icon } from './ui.tsx'
import './buddy.css'

export type Kind = 'stand' | 'break' | 'water' | 'nudge' | 'call' | 'leave'
type R = { icon: string; tone: string; move: PixelMove; title: string; subs: string[]; yes: string; no?: string }
export const REMIND: Record<Kind, R> = {
  stand: { icon: 'stand', tone: '', move: 'stretch', title: 'Stand up for a minute', subs: ["You've been sitting for a while.", 'Your hips will thank you on squat day.', 'Walk to a window. Come back.'], yes: 'Done', no: 'Later' },
  break: { icon: 'cup', tone: 'sun', move: 'sit', title: 'Take five', subs: ['That was a long stretch at the screen.', 'Tea, a walk, or nothing at all.', 'The tab will still be open.'], yes: 'Taking five', no: 'Later' },
  water: { icon: 'drop', tone: 'blue', move: 'drink', title: 'Drink some water', subs: ['A glass now makes training easier.', "A few sips count too.", 'Coffee does not count. I checked.'], yes: 'Had a glass', no: 'Later' },
  nudge: { icon: 'lift', tone: '', move: 'wave', title: "Rohaan just trained. Your turn.", subs: ['Rohaan is asking if you are coming today.'], yes: "I'm in", no: 'Later' },
  call: { icon: 'phone', tone: 'night', move: 'wave', title: 'Arjun wants to train at 7', subs: ['Chest and back. Are you in?'], yes: 'Answer', no: 'Not today' },
  leave: { icon: 'run', tone: '', move: 'run', title: 'Leave in 10 minutes', subs: ['Chest and back at 7:15, with Arjun and Priya.'], yes: "I'm leaving", no: 'Snooze' },
}
export type Card = { icon: string; tone: string; title: string; sub: string; body?: ReactNode; yes: string; no?: string }
export type Pick = 'away' | 'roam' | 'link' | 'open' | 'less' | 'more' | 'quit'
export const card = (k: Kind, n = 0): Card => ({ ...REMIND[k], sub: REMIND[k].subs[n % REMIND[k].subs.length] })

/** The pixel person, `h` pixels tall. `eye` points the eyes, -1 to 1 each way. */
export function Pixel({ look, move, face = 0, eye = null, h }: { look: Look | null; move: PixelMove; face?: number; eye?: [number, number] | null; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null), who = useRef<PixelPerson>(null)
  useEffect(() => { const p = who.current = new PixelPerson(ref.current!, h, calm()); p.move = move; p.face(face); p.wear(look); return p.start() }, [h])
  useEffect(() => { who.current?.wear(look) }, [look?.head, look?.skin, look?.hair, look?.shirt, look?.shorts])
  useEffect(() => { who.current?.face(face); if (who.current) who.current.move = move }, [move, face])
  if (who.current) who.current.eye = eye
  return <span className="pixel" style={{ width: Math.round(h * 0.78), height: h }}><canvas ref={ref} aria-hidden="true" /></span>
}

/** Small things to do while nobody is asking for anything: how long each takes in seconds, and how often it is picked. */
const ACTS: [PixelMove | 'shuffle', number, number][] = [['look', 1.6, 6], ['shuffle', 0, 5], ['hop', 0.95, 3], ['wave', 2.2, 2], ['stretch', 3.6, 2], ['yawn', 3.4, 2], ['flex', 2.6, 2], ['curl', 5, 1.5], ['squat', 6.5, 1.5], ['dance', 4.8, 1.5], ['sit', 12, 1.5], ['nap', 26, 0.6]]
export const LASTS: Partial<Record<PixelMove, number>> = { ...Object.fromEntries(ACTS.map(([m, s]) => [m, s])), pet: 1.8, dizzy: 3.2, hop: 0.95 }
const pick = (last: string) => { const o = ACTS.filter(a => a[0] !== last); let n = Math.random() * o.reduce((s, a) => s + a[2], 0); return o.find(a => (n -= a[2]) < 0) ?? o[0] }
const STILL = { move: 'idle' as PixelMove, face: 0, off: 0, ms: 0 }
/**
 * A life of its own in one place: mostly nothing, now and then a small act, sometimes a few steps that always end back at 0.
 * `room` is the free space to the left and right in pixels. `act` plays one act right away.
 */
export function useLife({ on, room = [0, 0], act = null, asleep = false }: { on: boolean; room?: [number, number]; act?: { move: PixelMove; n: number } | null; asleep?: boolean }) {
  const [s, set] = useState(STILL), space = useRef(room), done = useRef(act?.n ?? 0); space.current = room
  useEffect(() => {
    if (calm()) return
    let t = 0; const wait = (sec: number, f: () => void) => { t = window.setTimeout(f, sec * 1000) }, stop = () => clearTimeout(t)
    if (!on) { set(x => ({ ...STILL, ms: x.off ? 160 : 0 })); return }
    let last = ''
    const rest = () => { set(x => ({ ...STILL, ms: x.off ? 160 : 0 })); wait(4 + Math.random() ** 2 * 34, next) }
    const next = () => {
      const [m, sec] = pick(last), side = Math.random() < 0.5 ? -1 : 1; last = m
      if (m !== 'shuffle') { set({ ...STILL, move: m, face: side }); return wait(sec, rest) }
      const go = Math.min(66, space.current[side < 0 ? 0 : 1] - 58), dir = go > 18 ? side : -side, far = Math.min(30 + Math.random() * 36, go > 18 ? go : space.current[side < 0 ? 1 : 0] - 58)
      if (far < 18) return rest()
      set({ move: 'walk', face: dir, off: dir * far, ms: far * 24 })
      wait(far * 0.024, () => { set({ move: 'look', face: dir, off: dir * far, ms: 0 }); wait(1.1, () => { set({ move: 'walk', face: -dir, off: 0, ms: far * 24 }); wait(far * 0.024, rest) }) })
    }
    if (act && act.n !== done.current) { done.current = act.n; set(x => ({ ...STILL, move: act.move, ms: x.off ? 160 : 0 })); wait(LASTS[act.move] ?? 2, rest) } else if (asleep) set({ ...STILL, move: 'nap' }); else rest()
    return stop
  }, [on, asleep, act?.n])
  return s
}

type Menu = { roam: boolean; quit?: boolean; linked?: boolean; chatty?: Settings['chatty'] }
/** The person with a small text card or a speech bubble beside them. The web demo and the desktop app both draw this. */
export function Buddy({ look = null, move, face, eye, off = 0, ms = 0, say, bubble, side, onYes, onNo, drag, onPet, menu, onMenu, onPick, at, h = 168 }: { look?: Look | null; move: PixelMove; face: number; eye?: [number, number] | null; off?: number; ms?: number; say: Card | null; bubble?: string | null; side: 'left' | 'right'; onYes: () => void; onNo: () => void; drag: (e: React.PointerEvent) => void; onPet?: () => void; menu?: Menu | null; onMenu: () => void; onPick: (k: Pick) => void; at?: React.CSSProperties; h?: number }) {
  const pet = useRef({ x: 0, dir: 0, turns: 0, at: 0 })
  /** Rubbing the pointer back and forth over the person, without pressing, is petting. */
  const rub = (e: React.PointerEvent) => {
    const p = pet.current, dx = e.clientX - p.x, now = Date.now(); if (e.buttons || Math.abs(dx) < 6) return
    if (now - p.at > 700) p.turns = 0
    if (Math.sign(dx) !== p.dir) { p.turns++; p.at = now } p.dir = Math.sign(dx); p.x = e.clientX
    if (p.turns > 4) { p.turns = 0; onPet?.() }
  }
  const item = (k: Pick, icon: string, text: string) => <button role="menuitem" onClick={() => onPick(k)}><Icon n={icon} s="sm" /><span>{text}</span></button>
  return <div className="buddy">
    <div className="buddy-fig" data-hit role="img" aria-label="Relay, a pixel person you can drag around" style={{ transform: `translateX(calc(-50% + ${off}px))`, transition: `transform ${ms}ms linear` }} onPointerDown={e => { if (e.button === 0) drag(e) }} onPointerMove={rub} onContextMenu={e => { e.preventDefault(); onMenu() }}><Pixel look={look} move={move} face={face} eye={eye} h={h} /></div>
    {menu && <div className={'buddy-card buddy-menu ' + side} style={at} data-hit role="menu" aria-label="Relay">
      {item('away', 'moon', 'Hide for 2 hours')}
      {item('roam', menu.roam ? 'shield' : 'run', menu.roam ? 'Stay in one place' : 'Walk around again')}
      {menu.linked !== undefined && (menu.linked ? item('open', 'relay', 'Open Relay') : item('link', 'link', 'Connect to my account'))}
      {menu.chatty && <div className="buddy-talk"><button role="menuitem" disabled={menu.chatty === 'quiet'} onClick={() => onPick('less')}>Talk less</button><button role="menuitem" disabled={menu.chatty === 'lots'} onClick={() => onPick('more')}>Talk more</button></div>}
      {menu.quit && item('quit', 'x', 'Close Relay')}</div>}
    {say && !menu && <div className={'buddy-card ' + side} style={at} data-hit role="status" key={say.title + say.sub}>
      <div className="buddy-top"><span className={'ico ' + say.tone}><Icon n={say.icon} s="sm" /></span><div><strong>{say.title}</strong><p>{say.sub}</p></div></div>
      {say.body}
      <div className="buddy-acts"><button className="yes" onClick={onYes}>{say.yes}</button>{say.no && <button onClick={onNo}>{say.no}</button>}</div></div>}
    {bubble && !say && !menu && <p className={'buddy-say ' + side} role="status" key={bubble}>{bubble}</p>}
  </div>
}
