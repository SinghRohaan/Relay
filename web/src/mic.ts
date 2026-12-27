// Sound for calls: Relay's voice out, yours in. The microphone is open only between openMic() and close().
const RATE = 16000, FRAME = 320 // 20 ms at the rate Sarvam wants
let ctx: AudioContext | null = null
/** Browsers only allow sound after a tap, so every button that leads to sound calls this. */
export function unlock(): AudioContext | null {
  try { ctx ??= new AudioContext(); if (ctx.state !== 'running') ctx.resume().catch(() => {}) } catch { return null }
  return ctx
}
/** Waits a moment for sound to be allowed. False means the page needs a tap first. */
export async function audible() { const c = unlock(); if (!c) return false; if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise(ok => setTimeout(ok, 400))]); return c.state === 'running' }

/** A soft two-note ring until the returned function is called. Silent until the page has been touched once. */
export function ringtone(): () => void {
  let on = true; const c = unlock(), out = c?.createGain(); if (!c || !out) return () => {}
  out.gain.value = 0.16; out.connect(c.destination)
  const note = (hz: number, at: number) => { const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), g2 = c.createGain(); o.frequency.value = hz; o2.frequency.value = hz * 3; g2.gain.value = 0.12; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + 0.012); g.gain.exponentialRampToValueAtTime(0.001, at + 0.9); o.connect(g); o2.connect(g2).connect(g); g.connect(out); for (const x of [o, o2]) { x.start(at); x.stop(at + 1) } }
  const go = () => { if (!on || c.state !== 'running') return; const t = c.currentTime + 0.05; [659.3, 880, 659.3, 880].forEach((hz, i) => note(hz, t + i * 0.19 + (i > 1 ? 0.35 : 0))); navigator.vibrate?.([180, 90, 180]) }
  const wake = () => unlock(); addEventListener('pointerdown', wake); addEventListener('keydown', wake); c.addEventListener('statechange', go); go(); const t = setInterval(go, 2600)
  return () => { on = false; clearInterval(t); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); c.removeEventListener('statechange', go); out.gain.linearRampToValueAtTime(0, c.currentTime + 0.05); setTimeout(() => out.disconnect(), 100); navigator.vibrate?.(0) }
}

export type Playing = { done: Promise<void>; stop: () => void; level: () => number }
/** Plays one line. `done` settles when it ends or is stopped, whichever comes first. */
export async function play(sound: ArrayBuffer): Promise<Playing | null> {
  const c = unlock(); if (!c || c.state !== 'running') return null
  const buf = await c.decodeAudioData(sound).catch(() => null); if (!buf) return null
  const s = c.createBufferSource(), a = c.createAnalyser(), wave = new Float32Array(a.fftSize = 512); s.buffer = buf; s.connect(a).connect(c.destination)
  let end = () => {}; const done = new Promise<void>(ok => { end = ok }), late = setTimeout(() => end(), buf.duration * 1000 + 1500) // a suspended page never fires `ended`
  s.onended = () => { clearTimeout(late); a.disconnect(); end() }; s.start()
  return { done, stop: () => { try { s.stop() } catch { /* already over */ } end() }, level: () => { a.getFloatTimeDomainData(wave); return Math.sqrt(wave.reduce((n, x) => n + x * x, 0) / wave.length) } }
}

const LIMITS = { start: 4, loudStart: 10, silence: 42, least: 8, most: 600, nothing: 400 } // in frames of 20 ms: 0.85 s of silence ends a turn, 12 s is the longest, 8 s without a word gives up
/** Decides when someone starts and stops talking, from loudness alone and against the noise in the room. */
export class Listener {
  silence = LIMITS.silence; most = LIMITS.most
  floor = 0.004; loud: boolean; echo = 0; talking = false; private heard: number[] = []; private top = 0; private voiced: boolean[] = []; private quiet = 0; private spoke = 0; private n = 0; private since = 0
  /** `loud` is while Relay is talking: its own sound is measured first, and only a clearly louder voice counts. */
  /** `slow` is for listing things: longer pauses are fine, and it may take a while. */
  constructor(loud = false, slow = false) { this.loud = loud; if (slow) { this.silence = 110; this.most = 1250 } }
  calm() { if (!this.loud) return; this.loud = false; if (!this.talking) { this.voiced = []; this.n = 0 } }
  feed(rms: number): 'start' | 'end' | 'false' | 'nothing' | null {
    this.n++
    if (!this.loud) { this.heard.push(rms); if (this.heard.length > 150) this.heard.shift(); if (this.heard.length > 25) this.floor = Math.min(0.06, [...this.heard].sort((a, b) => a - b)[Math.floor(this.heard.length * 0.15)]) } // speech has gaps and a room does not, so the quietest moments are the room
    if (!this.talking) {
      if (this.loud && this.n < 25) { this.echo = Math.max(this.echo, rms); return null }
      const bar = this.loud ? Math.max(0.05, this.echo * 2.5) : Math.max(0.012, this.floor * 3.2), need = this.loud ? LIMITS.loudStart : LIMITS.start
      this.voiced = [...this.voiced, rms > bar].slice(-need - 2)
      if (this.voiced.filter(Boolean).length >= need) { this.talking = true; this.quiet = 0; this.spoke = need; this.top = rms; this.since = this.n; return 'start' }
      return !this.loud && this.n >= LIMITS.nothing ? 'nothing' : null
    }
    this.top = Math.max(this.top, rms)
    if (rms > Math.max(0.008, this.floor * 2)) { this.quiet = 0; this.spoke++ } else this.quiet++
    if (this.quiet >= this.silence) { this.talking = false; this.voiced = []; this.n = 0; return this.spoke >= LIMITS.least && this.top > this.floor * 3 ? 'end' : 'false' }
    return this.n - this.since >= this.most ? 'end' : null
  }
}
/** Averages down to 16 kHz, keeping its place between chunks. */
export function shrink(from: number) { let at = 0, sum = 0, n = 0; const step = from / RATE; return (x: Float32Array) => { const out: number[] = []; for (const v of x) { sum += v; n++; if (++at >= step) { out.push(sum / n); at -= step; sum = n = 0 } } return out } }
export function toWav(x: Float32Array): Uint8Array<ArrayBuffer> {
  const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b), s = (i: number, t: string) => { for (let k = 0; k < t.length; k++) v.setUint8(i + k, t.charCodeAt(k)) }
  s(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, x.length * 2, true)
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true)
  return new Uint8Array(b)
}

export class MicError extends Error { kind: 'denied' | 'missing' | 'busy'; constructor(kind: 'denied' | 'missing' | 'busy') { super(kind); this.kind = kind } }
export type Mic = {
  /** One turn: resolves with a recording when they stop talking, or null after a long silence or `stop()`. */
  listen: (o?: { loud?: boolean; slow?: boolean; onStart?: () => void }) => Promise<Uint8Array<ArrayBuffer> | null>
  /** Relay has finished talking, so ordinary loudness counts from here. */
  calm: () => void; stop: () => void; /** Ends the turn now and keeps what was said. */ done: () => void; mute: (on: boolean) => void; level: () => number; close: () => void; onLost: () => void
}
const TAP = `registerProcessor('relay-tap', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(1024); this.n = 0 } process(i) { const x = i[0][0]; if (x) for (const v of x) { this.b[this.n++] = v; if (this.n === 1024) { this.port.postMessage(this.b); this.b = new Float32Array(1024); this.n = 0 } } return true } })`
let ready: Promise<void> | null = null
export async function openMic(): Promise<Mic> {
  const c = unlock(); if (!c?.audioWorklet || !navigator.mediaDevices) throw new MicError('missing') // no microphone access at all, for example on a page without https
  let stream: MediaStream
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }) }
  catch (e) { const n = (e as Error).name; throw new MicError(n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'missing' : 'busy') }
  const off = () => { for (const t of stream.getTracks()) t.stop() }
  try { ready ??= (async () => { const u = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); try { await c.audioWorklet.addModule(u) } finally { URL.revokeObjectURL(u) } })(); await ready } catch { ready = null; off(); throw new MicError('missing') }
  let src: MediaStreamAudioSourceNode, tap: AudioWorkletNode; try { src = c.createMediaStreamSource(stream); tap = new AudioWorkletNode(c, 'relay-tap', { numberOfOutputs: 0 }) } catch { off(); throw new MicError('busy') }
  const small = shrink(c.sampleRate)
  let rest: number[] = [], level = 0, open = true, floor = 0.004, now: { ear: Listener; kept: number[][]; ok: (w: Uint8Array<ArrayBuffer> | null) => void; onStart?: () => void } | null = null
  const finish = (w: Uint8Array<ArrayBuffer> | null) => { const t = now; now = null; if (t) { floor = t.ear.floor; t.ok(w) } }
  tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
    rest.push(...small(e.data))
    while (rest.length >= FRAME) {
      const f = rest.splice(0, FRAME), rms = Math.sqrt(f.reduce((n, x) => n + x * x, 0) / FRAME); level = Math.max(rms, level * 0.8)
      if (!now) continue
      now.kept.push(f); const what = now.ear.feed(rms)
      if (what === 'start') now.onStart?.()
      else if (what === 'nothing') finish(null)
      else if (what === 'end') finish(toWav(new Float32Array(now.kept.slice(0, now.ear.talking ? undefined : -(now.ear.silence - 12)).flat()))) // leave a quarter second of quiet at the end, no more, because sound is paid by the second
      if (now && !now.ear.talking) now.kept = now.kept.slice(-20) // 0.4 s from before they were heard, so the first word isn't cut
    }
  }
  src.connect(tap)
  const mic: Mic = {
    listen: o => new Promise(ok => { finish(null); if (!open) return ok(null); const ear = new Listener(o?.loud, o?.slow); ear.floor = floor; const t = now = { ear, kept: [], ok, onStart: o?.onStart }; if (o?.slow) setTimeout(() => { if (now === t) finish(null) }, 40_000) }),
    calm: () => now?.ear.calm(), stop: () => finish(null), done: () => finish(now?.ear.talking ? toWav(new Float32Array(now.kept.flat())) : null), mute: on => { for (const t of stream.getTracks()) t.enabled = !on; if (on) { level = 0; finish(null) } }, level: () => level, onLost: () => {},
    close: () => { open = false; tap.port.onmessage = null; finish(null); src.disconnect(); tap.disconnect(); off() },
  }
  stream.getAudioTracks()[0].addEventListener('ended', () => { if (open) { mic.close(); mic.onLost() } })
  return mic
}
export const micState = async (): Promise<PermissionState> => { try { return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state } catch { return 'prompt' } }
