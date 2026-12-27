import { useCallback, useEffect, useRef, useState } from 'react'
import type { State } from '../../shared/api.ts'
import { ApiError, getState } from './api.ts'
import { Live } from './Live.tsx'
import { DRAFT, Onboarding, Welcome } from './Onboarding.tsx'

/** Signed out, new, or ready: picks the right part of the app and keeps its state fresh. */
export function Gate() {
  const [s, set] = useState<State | null | 'out'>(null), [err, setErr] = useState(''), n = useRef(0)
  const refresh = useCallback(async (why?: unknown) => {
    const mine = ++n.current
    try { const x = await getState(why !== 'poll'); if (mine === n.current) { set(x); setErr('') } }
    catch (e) { if (mine !== n.current) return; if (e instanceof ApiError && e.status === 401) { set('out'); setErr('') } else setErr((e as Error).message) }
  }, [])
  const signedIn = s !== null && s !== 'out'
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => { if (!signedIn) return; const t = setInterval(() => { if (!document.hidden) refresh('poll') }, 4000), v = () => { if (!document.hidden) refresh() }; document.addEventListener('visibilitychange', v); return () => { clearInterval(t); document.removeEventListener('visibilitychange', v) } }, [signedIn, refresh])
  const ready = signedIn && !!s.me.profile
  useEffect(() => { if (ready) sessionStorage.removeItem(DRAFT) }, [ready]) // answers given before signing in to an account that has its own
  if (s === null || (s === 'out' && err)) return <main className="boot-msg" role="status">{err ? <><p>{err}</p><button className="btn" onClick={refresh}>Try again</button></> : null}</main>
  if (s === 'out') return <Welcome onIn={refresh} />
  if (!s.me.profile) return <Onboarding key={s.me.id} state={s} onDone={refresh} />
  return <>{err && <p className="offline" role="status">{err}</p>}<Live state={s} refresh={refresh} /></>
}
