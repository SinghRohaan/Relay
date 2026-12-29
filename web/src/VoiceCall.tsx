import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { Look, Meet, Person, Ring, State } from '../../shared/api.ts'
import type { Turn } from '../../server/calls.ts'
import { api, ApiError } from './api.ts'
import { audible, micState, MicError, openMic, play, ringtone, unlock, type Mic, type Playing } from './mic.ts'
import { Avatar, Icon } from './ui.tsx'
import './call.css'

const clock = (t: string) => `${Number(t.slice(0, 2)) % 12 || 12}:${t.slice(3)}`, mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)), hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const ringKey = (r: Ring) => `${r.kind} ${r.meet} ${r.at}`

/** Covers the page: keeps the keyboard inside, stops the page behind from scrolling, and gives focus back afterwards. */
function useCover(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null, scroll = document.body.style.overflow; document.body.style.overflow = 'hidden'; ref.current?.focus({ preventScroll: true })
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !ref.current) return
      const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]')], a = document.activeElement
      if (!f.length || !ref.current.contains(a)) { e.preventDefault(); (f[0] ?? ref.current).focus() } else if (e.shiftKey && (a === f[0] || a === ref.current)) { e.preventDefault(); f.at(-1)!.focus() } else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0].focus() }
    }
    addEventListener('keydown', k); return () => { removeEventListener('keydown', k); document.body.style.overflow = scroll; if (was?.isConnected) was.focus({ preventScroll: true }) }
  }, [])
}

/** The full-screen ringing view. */
export function Ringing({ ring, onAnswer, onDecline }: { ring: Ring; onAnswer: () => void; onDecline: () => void }) {
  const ref = useRef<HTMLElement>(null); useCover(ref)
  useEffect(() => { const quiet = ringtone(), was = document.title; let on = false; const t = setInterval(() => { document.title = (on = !on) ? 'Relay is calling' : was }, 1000); return () => { quiet(); clearInterval(t); document.title = was } }, [ringKey(ring)])
  return <section className="vc vc-ring" role="alertdialog" aria-modal="true" aria-labelledby="vc-who" aria-describedby="vc-line" tabIndex={-1} ref={ref}>
    <p className="vc-kind">{ring.kind === 'invite' ? `Calling for ${ring.from}` : ring.kind === 'counter' ? 'About your plan today' : 'Checking in'}</p>
    <div className="vc-orb big is-ringing"><i /><i /><i /><span><Icon n="relay" /></span></div>
    <div className="vc-ask"><h1 id="vc-who">Relay is calling</h1><p id="vc-line">{ring.line}</p></div>
    <div className="vc-pick"><button onClick={onDecline}><span className="no"><Icon n="phone" s="lg" /></span>Not now</button><button onClick={() => { unlock(); onAnswer() }}><span className="yes"><Icon n="phone" s="lg" /></span>Answer</button></div>
  </section>
}

/** The full-screen call with Relay. `ring` is set when answering a ring; without it you called Relay yourself. */
export function VoiceCall({ state, ring, onClose }: { state: State; ring: Ring | null; onClose: () => void }) {
  const [now, setNow] = useState({ ring, n: 0 }), [ended, setEnded] = useState(false), [skipped, setSkipped] = useState(ring ? ringKey(ring) : '')
  const next = ended && state.ring && ringKey(state.ring) !== skipped ? state.ring : null // Relay rings back while you are still looking at the last call
  return <><OneCall key={now.n} state={state} ring={now.ring} onEnd={() => setEnded(true)} onClose={onClose} hidden={!!next} />
    {next && <Ringing ring={next} onAnswer={() => { setSkipped(ringKey(next)); setEnded(false); setNow(x => ({ ring: next, n: x.n + 1 })) }} onDecline={() => { setSkipped(ringKey(next)); api('/ring/decline', {}).catch(() => {}) }} />}</>
}

type Phase = 'mic' | 'dialing' | 'speaking' | 'listening' | 'thinking' | 'waiting' | 'offline' | 'failed' | 'over'
type Body = { choice: string } | { text: string } | { audio: Uint8Array<ArrayBuffer> }
const SAYS: Record<Phase, string> = { mic: 'Relay is on the line', dialing: 'Connecting', speaking: 'Relay is talking', listening: 'Listening', thinking: 'One moment', waiting: 'Your turn', offline: 'No connection', failed: "Couldn't connect", over: 'Call ended' }
const NO_MIC = { denied: "Your microphone is blocked for this site, so answer by tapping. You can allow it in your browser's settings.", missing: 'No microphone found. Answer by tapping.', busy: 'Another app is using your microphone. Answer by tapping.' }

function OneCall({ state, ring, onEnd, onClose, hidden }: { state: State; ring: Ring | null; onEnd: () => void; onClose: () => void; hidden: boolean }) {
  const [phase, show] = useState<Phase>('dialing'), [turn, setTurn] = useState<Turn | null>(null), [meet, setMeet] = useState<Meet | null>(null), [note, setNote] = useState(''), [hint, setHint] = useState('')
  const [muted, setMuted] = useState(false), [hasMic, setHasMic] = useState(false), [silent, setSilent] = useState(false), [secs, setSecs] = useState(0), [typing, setTyping] = useState(false), [other, setOther] = useState<string | null>(null), [text, setText] = useState('')
  const root = useRef<HTMLElement>(null), orb = useRef<HTMLButtonElement>(null)
  const mic = useRef<Mic | null>(null), sound = useRef<Playing | null>(null), gen = useRef(0), at = useRef<Phase>('dialing'), last = useRef<Turn | null>(null), failed = useRef<Body | null>(null), mute = useRef(false), gone = useRef(false), wants = useRef(false)
  useCover(root)
  const setPhase = (p: Phase) => { at.current = p; show(p) }
  const live = () => !gone.current && !!last.current && !last.current.over && at.current !== 'over'
  const hush = () => { gen.current++; sound.current?.stop(); sound.current = null; mic.current?.stop() }
  const dropMic = () => { mic.current?.close(); mic.current = null; setHasMic(false) }

  const over = () => { hush(); dropMic(); setPhase('over'); onEnd() }
  /** Everything Relay does with a turn: show it, say it, then listen. */
  const run = async (t: Turn, silence = false) => {
    const mine = ++gen.current, still = () => mine === gen.current && !gone.current
    last.current = t; setTurn(t); if (t.meet) setMeet(t.meet); if (t.note) setNote(t.note); setOther(null)
    if (!t.voice) dropMic()
    let ears: Promise<Uint8Array<ArrayBuffer> | null> | null = null
    if (t.voice && !silence) {
      setPhase('speaking')
      const wav = await fetch(`/api/calls/${t.call}/audio?n=${t.n}`, { signal: AbortSignal.timeout(20000) }).then(async r => r.ok ? r.arrayBuffer() : Promise.reject(new Error((await r.json()).error))).catch((e: Error) => { if (still() && e.name === 'Error') setNote(e.message); return null })
      if (!still()) return
      if (wav) {
        const ok = await audible(); if (!still()) return
        setSilent(!ok); const p = ok ? await play(wav) : null; if (!still()) return p?.stop()
        if (p) { sound.current = p; if (mic.current && t.listen && !mute.current) ears = mic.current.listen({ loud: true, onStart: () => { p.stop(); setPhase('listening') } }); await p.done; if (!still()) return; sound.current = null }
      }
    }
    if (t.over) return over()
    let quiet = 0
    while (mic.current && t.listen && !mute.current && still()) {
      setPhase('listening'); if (ears) mic.current.calm(); else ears = mic.current.listen()
      const wav = await ears; ears = null; if (!still()) return
      if (wav) return send({ audio: wav })
      if (++quiet > 1) break
      setHint('Still there? Say it, or tap an answer.')
    }
    if (still()) setPhase('waiting')
  }
  const send = async (b: Body) => {
    const t = last.current; if (!t || gone.current) return
    hush(); const mine = gen.current; failed.current = null; setHint(''); setNote(''); setPhase('thinking')
    let body: unknown = { ...b, n: t.n }; if ('audio' in b) { const f = new FormData(); f.set('n', String(t.n)); f.set('audio', new Blob([b.audio], { type: 'audio/wav' }), 'turn.wav'); body = f }
    try { const x = await api<Turn>(`/calls/${t.call}/turn`, body); if (mine === gen.current && !gone.current) run(x) }
    catch (e) {
      if (mine !== gen.current || gone.current) return
      const err = e as ApiError
      if (err.status === 0) { failed.current = b; return setPhase('offline') }
      setNote(err.message); if (err.status === 410 || err.status === 401) return over()
      run(t, true)
    }
  }
  const dial = async () => {
    setPhase('dialing'); setNote('')
    try {
      const t = await api<Turn>('/calls', { kind: ring?.kind ?? 'checkin', meet: ring?.meet ?? undefined })
      if (gone.current) return void api(`/calls/${t.call}/end`, {}).catch(() => {})
      last.current = t; if (t.meet) setMeet(t.meet)
      if (t.voice && t.listen) {
        const s = await micState(); if (gone.current) return
        if (s === 'granted') await useMic(); else if (s === 'denied') setHint(NO_MIC.denied); else { setTurn(t); return setPhase('mic') }
      }
      if (!gone.current) run(t)
    } catch (e) { if (!gone.current) { setNote((e as Error).message); setPhase('failed') } }
  }
  const useMic = async () => {
    try { wants.current = true; const m = await openMic(); if (gone.current || at.current === 'over' || mic.current || document.hidden) return m.close(); mic.current = m; m.mute(mute.current); m.onLost = () => { mic.current = null; setHasMic(false); if (live()) { setHint(NO_MIC.missing) } }; setHasMic(true); setHint('') }
    catch (e) { wants.current = false; setHint(NO_MIC[e instanceof MicError ? e.kind : 'missing']) }
  }
  const answer = async (withMic: boolean) => { unlock(); setPhase('dialing'); if (withMic) await useMic(); if (!gone.current) run(last.current!) }

  useEffect(() => {
    gone.current = false; dial()
    const bye = () => { gone.current = true; hush(); dropMic(); const t = last.current; if (t && !t.over) navigator.sendBeacon(`/api/calls/${t.call}/end`) }
    const leave = () => { bye(); setPhase('over'); onEnd() } // so the page is honest if the back button brings it back
    let away = 0
    const seen = async () => { // the microphone never stays open behind another tab
      if (document.hidden) { if (!live()) return; if (at.current !== 'mic' && at.current !== 'thinking' && at.current !== 'offline') { hush(); setPhase('waiting') } dropMic(); away = window.setTimeout(() => { if (live()) { const t = last.current!; last.current = { ...t, over: true }; api(`/calls/${t.call}/end`, {}).catch(() => {}); setNote('The call ended while you were away.'); over() } }, 120000) }
      else { clearTimeout(away); if (!live()) return; if (wants.current && !mic.current) await useMic(); if (live() && at.current === 'waiting') run(last.current!, true) }
    }
    const back = () => { if (at.current === 'offline' && failed.current) send(failed.current) }
    addEventListener('pagehide', leave); document.addEventListener('visibilitychange', seen); addEventListener('online', back)
    return () => { removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', seen); removeEventListener('online', back); clearTimeout(away); bye() }
  }, [])
  useEffect(() => { if (state.meet && meet && state.meet.id === meet.id) setMeet(state.meet) }, [state.meet])
  const timing = !!turn && phase !== 'over' && phase !== 'mic'
  useEffect(() => { if (!timing) return; const t = setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(t) }, [timing])
  useEffect(() => { // the orb moves with whoever is talking
    if (phase !== 'speaking' && phase !== 'listening') { orb.current?.style.setProperty('--level', '0'); return }
    let f = 0, was = 0; const go = () => { const x = at.current === 'speaking' ? sound.current?.level() ?? 0 : mic.current?.level() ?? 0; was = Math.max(Math.min(1, x * 7), was * 0.86); orb.current?.style.setProperty('--level', was.toFixed(3)); f = requestAnimationFrame(go) }
    go(); return () => cancelAnimationFrame(f)
  }, [phase])

  useEffect(() => { root.current?.scrollTo({ top: root.current.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [turn, note, hint, other, phase === 'mic']) // the newest words stay in view on a small screen

  const end = () => { const t = last.current, open = t && !t.over; if (open) { last.current = { ...t, over: true }; api(`/calls/${t.call}/end`, {}).catch(() => {}) } gone.current = true; hush(); dropMic(); onClose() }
  const flip = async () => {
    unlock(); if (!mic.current && !muted) { await useMic(); if (mic.current && live()) run(last.current!, true); return }
    const m = !muted; mute.current = m; setMuted(m); mic.current?.mute(m); if (!live()) return
    if (m && at.current === 'listening') { gen.current++; setPhase('waiting') } else if (!m && at.current === 'waiting') run(last.current!, true)
  }
  const tapOrb = () => { unlock(); if (silent && phase === 'waiting') { setSilent(false); return void run(last.current!) } if (phase === 'speaking') { if (sound.current) sound.current.stop(); else run(last.current!, true) } else if (phase === 'waiting' && turn?.voice) { if (mic.current) run({ ...last.current!, listen: true }, true); else flip() } }
  const pick = (id: string) => { unlock(); if (id === 'other') return setOther(other === null ? hhmm(Math.min(1425, mins(meet?.time ?? state.me.profile?.time ?? '19:00') + 15)) : null); send({ choice: id }) }

  const busy = phase === 'thinking' || phase === 'dialing' || phase === 'mic' || phase === 'offline', isOver = phase === 'over', deal = meet?.status === 'deal' ? meet : null, mine = deal?.people.find(p => p.id === state.me.id)
  const names = meet ? [...(meet.host === state.me.id ? [] : [meet.hostName]), ...meet.people.filter(p => p.id !== state.me.id && (deal ? p.answer === 'yes' : true)).map(p => p.name)] : [], said = names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
  const title = turn?.danger ? 'Stop and rest' : deal && mine?.answer !== 'out' ? clock(mine?.time ?? deal.time) : meet?.status === 'alone' && meet.host === state.me.id ? 'Going alone' : meet?.status === 'off' ? 'Called off' : meet ? 'Finding a time that works' : 'Training today?'
  const sub = turn?.danger ? 'Your health comes first' : meet?.status === 'alone' && meet.host === state.me.id ? `${meet.title} at ${clock(meet.time)}` : meet ? `${meet.title}${said ? ` with ${said}` : ''}` : 'Tell Relay, or tap an answer'
  const letter = meet?.people.find(p => p.note && p.time === (meet.ask ?? meet.time)) // what a friend left for you, with their own words under it
  const dodger = isOver && meet?.host === state.me.id ? meet.people.find(p => p.dodge && !p.note && p.answer === 'talking') : undefined // only in the demo
  const waitsFor = meet && meet.status !== 'off' && meet.status !== 'alone' && (meet.host === state.me.id ? meet.people.some(p => p.answer === 'asking' || p.answer === 'ringing' || p.answer === 'talking') : mine === undefined && meet.people.some(p => p.id === state.me.id && p.answer === 'counter'))
  const status = isOver && !turn?.danger && deal && mine?.answer !== 'out' ? "It's a deal" : isOver && !turn?.danger && waitsFor ? 'Waiting for an answer' : silent && phase === 'waiting' ? 'Tap to hear Relay' : muted && phase === 'waiting' ? 'Muted' : phase === 'speaking' ? 'Relay is talking. Tap to answer' : phase === 'waiting' && turn?.voice && hasMic ? 'Tap to talk' : SAYS[phase]
  return <section className={'vc vc-call' + (ring ? ' at-once' : '')} role="dialog" aria-modal="true" aria-label="Call with Relay" tabIndex={-1} ref={root} inert={hidden}>
    <div className="vc-in">
      <div className={'detail blue vc-top' + (turn?.danger ? ' danger' : '')}>
        <div className="bar"><span className={'pill glass' + (isOver || phase === 'failed' ? '' : ' live')} style={{ margin: 0 }}>{isOver ? 'Call ended' : phase === 'failed' ? 'Not connected' : 'Live call'}</span><span className="num" aria-label="Call length">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span></div>
        <div className="vc-mid"><button className={'vc-orb is-' + phase} ref={orb} onClick={tapOrb} disabled={isOver || busy} aria-label={status} style={{ ['--level' as string]: 0 } as CSSProperties}><i /><i /><i /><span><Icon n={phase === 'listening' ? 'mic' : 'relay'} /></span></button>
          <p className="vc-state" role="status">{status}</p></div>
        <h1 className={/^\d/.test(title) ? '' : 'words'}>{title}</h1><p className="when">{sub}</p>
      </div>
      <div className="vc-body">
        {meet && meet.people.length > 0 && <Lanes meet={meet} me={state.me} looks={Object.fromEntries(state.friends.map(f => [f.id, f.look]))} live={!isOver && phase === 'listening'} />}
        {phase === 'mic' ? <div className="card vc-mic"><span className="ico night"><Icon n="mic" /></span><h2>Talk, or tap?</h2><p>Relay listens only while this call is open. Your voice goes to Sarvam to be turned into words. Relay keeps no recording.</p></div>
          : dodger?.dodge ? <div className="card vc-dodge" role="status"><small>{dodger.name}, just now</small><p>{dodger.dodge.said}</p><small>“Yeah yeah, we'll see.”</small><b>{dodger.dodge.score}%</b><strong>likely a dodge</strong><small>Scored live by Sarvam Prism. Relay is asking again.</small></div>
          : turn ? <div className="card vc-said" aria-live="polite">
            {turn.you && <div className="you"><Avatar who={state.me.name} look={state.me.look} /><div><small>You</small><p>{turn.you.text}</p>{turn.you.en && <p className="en">{turn.you.en}</p>}</div></div>}
            <div><Avatar who="Relay" /><div><small>Relay</small><p>{turn.text}</p>{turn.en && <p className="en">{turn.en}</p>}</div></div>{letter?.note?.said && ring?.kind === 'counter' && <p className="vc-letter">{letter.name}'s own words: {letter.note.said}</p>}</div>
          : phase !== 'failed' && <div className="card vc-said"><div><Avatar who="Relay" /><div><small>Relay</small><p className="soft">Connecting your call</p></div></div></div>}
        {(hint || note) && !isOver || (note && phase === 'over') ? <div className="note vc-note" role="status"><Icon n={hint && !note ? 'mic' : 'bell'} s="sm" /><span>{note || hint}</span></div> : null}
        {phase === 'offline' && <div className="note sun vc-note" role="alert"><Icon n="link" s="sm" /><span>You're offline. Relay sends your answer again as soon as you're back.</span></div>}
        <span className="vc-gap" />
        <div className="vc-dock">
        {phase === 'mic' && <div className="vc-choices"><button className="cta" onClick={() => answer(true)}>Use my microphone</button><button className="cta light" onClick={() => answer(false)}>I'll tap instead</button></div>}
        {!isOver && turn && phase !== 'mic' && <div className="vc-choices" role="group" aria-label="Answers">{turn.choices.map((c, i) => <button key={c.id} className={'cta' + (i ? ' light' : '')} disabled={busy} aria-expanded={c.id === 'other' ? other !== null : undefined} onClick={() => pick(c.id)}>{c.label}</button>)}</div>}
        {!isOver && other !== null && <form className="vc-type" onSubmit={e => { e.preventDefault(); if (other) pick('t:' + other) }}><label><span className="sr">Another time</span><input type="time" required autoFocus value={other} onChange={e => setOther(e.target.value)} /></label><button className="btn" disabled={busy || !other}>Suggest it</button></form>}
        {!isOver && turn && phase !== 'mic' && other === null && (typing || !turn.voice) && <form className="vc-type" onSubmit={e => { e.preventDefault(); if (text.trim() && !busy) { send({ text: text.trim() }); setText('') } }}><label><span className="sr">Type your answer</span><input value={text} maxLength={200} onChange={e => setText(e.target.value)} placeholder="Or type your answer" autoComplete="off" /></label><button className="btn" disabled={busy || !text.trim()}>Send</button></form>}
        {isOver ? <div className="vc-end">{turn?.danger && <a className="cta danger" href="tel:112"><Icon n="phone" s="sm" />Call 112</a>}<button className={'cta' + (turn?.danger ? ' light' : '')} onClick={end}>Done</button></div>
          : <div className={'vc-bar' + (turn && !turn.voice && phase !== 'offline' ? ' only' : '')}>
            {phase === 'offline' ? <button onClick={() => failed.current && send(failed.current)}><span><Icon n="swap" /></span>Try again</button> : phase === 'failed' ? <button onClick={() => { unlock(); dial() }}><span><Icon n="swap" /></span>Try again</button>
              : <button onClick={flip} disabled={!turn?.voice || phase === 'mic' || phase === 'dialing'} aria-pressed={muted}><span className={muted || !hasMic ? 'off' : ''}><Icon n="mic" /></span>{!hasMic && !muted ? 'Microphone' : muted ? 'Unmute' : 'Mute'}</button>}
            <button onClick={end}><span className="hang"><Icon n="phone" s="lg" /></span>{phase === 'failed' ? 'Close' : 'End call'}</button>
            <button onClick={() => setTyping(!typing)} disabled={!turn?.voice || phase === 'mic'} aria-pressed={typing}><span><Icon n="chat" /></span>Type</button></div>}
        </div>
      </div>
    </div>
  </section>
}

const WORD: Record<Person['answer'], (t: string | null, deal: string | null) => string> = { asking: () => 'Asking', ringing: () => 'Ringing', talking: () => 'On the call', yes: (t, d) => d && t && t > d ? `Joins at ${clock(t)}` : clock(t ?? '00:00'), counter: t => `Can do ${clock(t ?? '00:00')}`, out: () => 'Out today', noanswer: () => 'No answer' }
/** Everyone on one strip of times. People move as their answers arrive, and a deal lines them up. */
function Lanes({ meet, me, looks, live }: { meet: Meet; me: State['me']; looks: Record<string, Look | null>; live: boolean }) {
  const deal = meet.status === 'deal' ? meet.time : null, all = [meet.time, ...meet.people.flatMap(p => p.time ?? [])].map(mins), low = Math.min(...all), wide = Math.max(...all) - low, step = wide <= 45 ? 15 : wide <= 90 ? 30 : 60
  const first = Math.min(low, 1439 - step * 3), times = [0, 1, 2, 3].map(i => hhmm(first + i * step)), left = (t: string) => `${Math.min(97, ((mins(t) - first) / step + 0.5) * 25)}%`
  const rows = [{ id: meet.host, name: meet.hostName, word: meet.status === 'alone' ? 'Going alone' : meet.status === 'off' ? 'Called off' : clock(meet.time), time: meet.time, out: meet.status === 'off', talk: false },
    ...meet.people.map(p => ({ id: p.id, name: p.name, word: WORD[p.answer](p.time, deal), time: p.time ?? meet.time, out: p.answer === 'out' || p.answer === 'noanswer', talk: p.answer === 'ringing' || (p.answer === 'talking' && (p.id !== me.id || live)) }))].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id))
  return <div className="card lanes"><div className="times" aria-hidden="true">{times.map(t => <b key={t} className={t === deal ? 'on' : ''}>{clock(t)}</b>)}</div>
    <div className="lane-wrap">{deal && <div className="meet" style={{ left: `calc(92px + (100% - 92px) * ${parseFloat(left(deal)) / 100})` }} />}
      {rows.map(r => <div className={'lane' + (r.out ? ' out' : '') + (r.talk ? ' talk' : '')} key={r.id}><div className="who"><b>{r.id === me.id ? 'You' : r.name}</b><small>{r.word}</small></div><div className="rail"><span className="dot" style={{ left: left(r.time) }}><Avatar who={r.name} look={r.id === me.id ? me.look : looks[r.id]} /></span></div></div>)}</div></div>
}
