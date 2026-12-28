import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Look } from '../../shared/api.ts'
import { Figure, type Move } from '../../shared/figure.ts'

const P: Record<string, ReactNode> = {
  home: <path d="M3 10.500 12 3l9 7.500V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  chat: <path d="M21 12a8.500 8.500 0 0 1-12.400 7.600L3.500 21l1.400-4.800A8.500 8.500 0 1 1 21 12z" />,
  plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />, x: <path d="M6 6l12 12M18 6 6 18" />, check: <path d="m5 12.500 4.500 4.500L19 7" />,
  friends: <><circle cx="9" cy="8" r="3.500" /><path d="M2.500 20a6.500 6.500 0 0 1 13 0M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500a6.500 6.500 0 0 1 3.500 5.500" /></>,
  chart: <path d="M4 4v16h16M8 15l3.500-4 3 2.500L20 7" />, user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  bell: <path d="M6 16v-5a6 6 0 1 1 12 0v5l1.500 2h-15zM10 21h4" />, search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  back: <path d="m15 5-7 7 7 7" />, right: <path d="m9 5 7 7-7 7" />, up: <path d="M12 19V5M6 11l6-6 6 6" />,
  phone: <path d="M5 4h3.500l2 5L8 10.500a11 11 0 0 0 5.500 5.500L15 13.500l5 2V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, drop: <><path d="M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3z" /><path d="M9 15a3 3 0 0 0 3 3" /></>,
  bolt: <path d="M13 2.500 4.500 13.500H11l-1 8 8.500-11H12z" />, cam: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.500" r="3.500" /></>,
  lift: <path d="M6.500 7v10M3 9.500v5M17.500 7v10M21 9.500v5M6.500 12h11" />,
  run: <><circle cx="14.500" cy="4.200" r="1.900" /><path d="M5.500 20.500 9 16.500l1-3.500M10 13l3.200 2.800L12 21M10 13l1.700-5 3.300 3.300 3.500.700M11.700 8 7.800 8.500 6 12" /></>,
  food: <path d="M6 3v6a3 3 0 0 0 6 0V3M9 3v18M17.500 3C15.500 4 14.500 6.500 14.500 9.500V13h3zM17.500 13v8" />,
  heart: <path d="M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.200 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z" />,
  laptop: <><rect x="4" y="5" width="16" height="11" rx="2" /><path d="M2.500 19.500h19" /></>,
  stand: <path d="M12 21V8M7 12l5-5 5 5M5 3.500h14" />, cup: <path d="M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 11h1.500a2.500 2.500 0 0 1 0 5H17M9 3v2.500M13 3v2.500" />,
  swap: <path d="M7 4 3.500 7.500 7 11M3.500 7.500H17M17 13l3.500 3.500L17 20M20.500 16.500H7" />, down: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  link: <path d="M10 14a4 4 0 0 0 6 .400l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.400l-3 3a4 4 0 0 0 5.700 5.700L12 17" />,
  shield: <><path d="M12 3l7 3v6c0 4.500-3 7.800-7 9-4-1.200-7-4.500-7-9V6z" /><path d="m9 12 2 2 4-4" /></>, moon: <path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13" />, relay: <path d="M4 17.500 9.500 6.500M10 17.500l5.500-11M16 17.500l4-8" />,
}
export type IconName = keyof typeof P & string
export const Icon = ({ n, s = '' }: { n: string; s?: '' | 'sm' | 'lg' }) => <svg className={'i ' + s} viewBox="0 0 24 24" aria-hidden="true">{P[n]}</svg>

const TONES = ['', 'Arjun', 'Priya', 'Kabir', 'Rohaan']
/** One of the five colours, always the same one for a name. The sample people have their own. */
export const toneOf = (who: string) => TONES.includes(who) || who === 'Relay' ? who : who === 'You' ? '' : TONES[[...who].reduce((a, c) => (a * 31 + c.codePointAt(0)!) % 9973, 7) % TONES.length]
/** Someone's pixel head when they have one, their first letter otherwise. */
export const Avatar = ({ who, look }: { who: string; look?: Look | null }) => <span className={'ava ' + toneOf(who)} aria-hidden="true">{who === 'Relay' ? <Icon n="relay" /> : look?.head ? <img src={look.head} alt="" /> : [...who][0]?.toUpperCase()}</span>
export const Avatars = ({ people }: { people: { who: string; look?: Look | null }[] }) => <span className="stack">{people.map((p, i) => <Avatar key={i} {...p} />)}</span>

export function Row({ icon, tone = 'soft', who, look, title, sub, right, onClick, chev, pressed }: { icon?: string; tone?: string; who?: string; look?: Look | null; title: string; sub?: ReactNode; right?: ReactNode; onClick?: () => void; chev?: boolean; pressed?: boolean }) {
  const body = <>{who ? <Avatar who={who} look={look} /> : icon ? <span className={'ico ' + tone}><Icon n={icon} /></span> : null}
    <span className="t"><strong>{title}</strong>{sub && <small>{sub}</small>}</span>{right}{chev && <span className="chev"><Icon n="right" /></span>}</>
  return onClick ? <button className="row" onClick={onClick} aria-pressed={pressed}>{body}</button> : <div className="row">{body}</div>
}
export function Seg({ options, value, onChange, label }: { options: string[]; value: string; onChange: (v: string) => void; label: string }) {
  const at = Math.max(0, options.indexOf(value))
  return <div className="seg" role="group" aria-label={label}><i style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${at * 100}%)` }} />{options.map(o => <button key={o} aria-pressed={o === value} onClick={() => onChange(o)}>{o}</button>)}</div>
}
export const Switch = ({ on, set, label }: { on: boolean; set: (b: boolean) => void; label: string }) => <button type="button" className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} />

export const Tab = ({ t: [k, l, i], on, go }: { t: [string, string, string]; on: boolean; go: (v: string) => void }) => <button className="tab" aria-current={on ? 'page' : undefined} onClick={() => go(k)}><Icon n={i} />{l}</button>
export const Head = ({ t, right }: { t: string; right?: ReactNode }) => <div className="section-h"><h2>{t}</h2>{right}</div>
export const Top = ({ back, children, close }: { back: () => void; children?: ReactNode; close?: boolean }) => <div className="topbar"><button className="circle-btn" onClick={back} aria-label={close ? 'Close' : 'Back'}><Icon n={close ? 'x' : 'back'} /></button><span className="grow" />{children}</div>
export const Disc = ({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) => <button className="action" onClick={onClick}><span className="disc"><Icon n={icon} s="lg" /></span>{label}</button>

export function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab') return
      const f = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,textarea')], a = document.activeElement
      if (e.shiftKey && (a === f[0] || a === ref.current)) { e.preventDefault(); f.at(-1)?.focus() } else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0]?.focus() }
    }
    addEventListener('keydown', k); return () => { removeEventListener('keydown', k); was?.focus?.() }
  }, [])
  return <div className="scrim" onClick={e => { if (e.target === e.currentTarget) onClose() }}><div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} style={{ outline: 0 }}><h3>{title}</h3>{sub && <p className="sub">{sub}</p>}{children}</div></div>
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export function Athlete({ move, face = 0, w, h }: { move: Move; face?: number; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null), fig = useRef<Figure>(null), at = useRef(1000)
  const still = (f: Figure) => { for (let i = 0; i < 40; i++) f.frame(at.current += 33) } // time only moves forward, or the pose never changes
  useEffect(() => {
    const f = fig.current = new Figure(ref.current!); f.move = move
    if (calm()) { f.face(face, true); still(f); return }
    return f.start(face)
  }, [])
  useEffect(() => { if (fig.current) { fig.current.move = move; fig.current.face(face); if (calm()) still(fig.current) } }, [move, face])
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h, display: 'block' }} aria-hidden="true" />
}

