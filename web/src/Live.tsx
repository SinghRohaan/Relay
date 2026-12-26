import { useEffect, useRef, useState } from 'react'
import type { Ring, State } from '../../shared/api.ts'
import { Account } from './Account.tsx'
import { api, ApiError } from './api.ts'
import { Ask, Home, InviteScreen, Join, type Kit } from './LiveScreens.tsx'
import { Icon, Tab } from './ui.tsx'
import { Ringing, VoiceCall } from './VoiceCall.tsx'
import './live.css'

const TABS: [string, string, string][] = [['home', 'Home', 'home'], ['you', 'You', 'user']], FULL = ['ask', 'invite'], VIEWS = [...TABS.map(t => t[0]), ...FULL]
const fromHash = () => { const v = location.hash.slice(1); return VIEWS.includes(v) ? v : 'home' }
const clean = () => history.replaceState(null, '', location.pathname + location.hash)
const ringKey = (r: Ring) => `${r.kind} ${r.meet} ${r.at}`

/** The signed-in app. `refresh` reloads the state from the server right now. */
export function Live({ state: s, refresh }: { state: State; refresh: () => Promise<void> }) {
  const [view, setView] = useState(fromHash), [run, setRun] = useState(0), [boot, setBoot] = useState(true), main = useRef<HTMLElement>(null)
  const [toast, setToast] = useState<{ text: string; again?: () => void } | null>(null), [going, setGoing] = useState<string[]>([]), [join, setJoin] = useState(() => new URLSearchParams(location.search).get('join'))
  const [call, setCall] = useState<{ ring: Ring | null } | null>(null), [declined, setDeclined] = useState('')

  const go = (v: string) => { if (v !== view) history.pushState(null, '', location.pathname + location.search + (v === 'home' ? '' : '#' + v)); setBoot(false); setToast(null); setView(v); setRun(n => n + 1) }
  useEffect(() => { const h = () => { setBoot(false); setView(fromHash()); setRun(n => n + 1) }; addEventListener('popstate', h); return () => removeEventListener('popstate', h) }, [])
  useEffect(() => { scrollTo(0, 0); if (!boot) main.current?.focus({ preventScroll: true }) }, [run])
  useEffect(() => { if (!toast || toast.again) return; const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t) }, [toast])

  const act: Kit['act'] = async (key, f, ok) => {
    setGoing(x => [...x, key]); setToast(null)
    try { await f(); await refresh(); if (ok) setToast({ text: ok }); return true }
    catch (e) { const n = e instanceof ApiError ? e.status : 0; setToast({ text: (e as Error).message, again: n && n < 500 ? undefined : () => act(key, f, ok) }); return false } // trying again only helps when the server wasn't reached
    finally { setGoing(x => x.filter(y => y !== key)) }
  }
  const k: Kit = { s, go, act, busy: x => going.includes(x), call: () => setCall({ ring: null }) }, full = FULL.includes(view), cur = view === 'you' ? 'you' : 'home'
  const ring = s.ring && !call && ringKey(s.ring) !== declined ? s.ring : null, back = () => history.length > 1 ? history.back() : go('home'), more = () => go(s.friends.length ? 'ask' : 'invite'), moreText = s.friends.length ? 'Call friends' : 'Add a friend'

  return <div className={'app' + (boot ? ' boot' : '')}>
    <aside className="side"><div className="brand"><span className="ava Relay"><Icon n="relay" /></span>Relay</div>
      <nav aria-label="Main">{TABS.map(([v, l, i]) => <button key={v} aria-current={cur === v ? 'page' : undefined} onClick={() => go(v)}><Icon n={i} />{l}</button>)}</nav>
      <button className="cta" style={{ marginTop: 14, height: 52, fontSize: 16 }} onClick={more}><Icon n={s.friends.length ? 'phone' : 'plus'} />{moreText}</button></aside>
    <main className={'main' + (full ? ' full' : '')} key={view + run} ref={main} tabIndex={-1}>
      {view === 'home' && <Home {...k} />}
      {view === 'you' && <Account state={s} refresh={refresh} />}
      {view === 'ask' && <Ask k={k} back={back} />}
      {view === 'invite' && <InviteScreen back={back} />}
    </main>
    {!full && <nav className="tabbar" aria-label="Main"><Tab t={TABS[0]} on={cur === 'home'} go={go} /><button className="tab" aria-label={moreText} onClick={more}><span className="new"><Icon n={s.friends.length ? 'phone' : 'plus'} /></span></button><Tab t={TABS[1]} on={cur === 'you'} go={go} /></nav>}
    {join && <Join code={join} act={act} onClose={() => { clean(); setJoin(null) }} />}
    {ring && <Ringing ring={ring} onAnswer={() => { setDeclined(ringKey(ring)); setCall({ ring }) }} onDecline={() => { setDeclined(ringKey(ring)); act('decline', () => api('/ring/decline', {})) }} />}
    {call && <VoiceCall state={s} ring={call.ring} onClose={() => { setCall(null); refresh() }} />}
    {toast && <div className="toast" role={toast.again ? 'alert' : 'status'}><span>{toast.text}</span>{toast.again && <button onClick={toast.again}>Try again</button>}<button className="x" aria-label="Close" onClick={() => setToast(null)}><Icon n="x" s="sm" /></button></div>}
  </div>
}
