// Logging without typing: sets you say out loud, and a photo of a written plan. Neither saves anything. They answer with what
// was understood, the person looks at it, and only then does it go into their workout.
//
// POST /sets/say     multipart: audio (wav, 16 kHz, one channel), here (JSON list of the exercises in your workout)
// POST /plans/photo  multipart: photo (jpeg or png)
import { Hono, type Context } from 'hono'
import { EXERCISES } from '../shared/exercises.ts'
import { checkSaid, checkWritten } from '../shared/sets.ts'
import { signedIn, type Env } from './auth.ts'
import { wavSeconds } from './calls.ts'
import { readFileSync } from 'node:fs'
import { atomic, one, run, sha } from './db.ts'
import { from, tooMany } from './limits.ts'
import { hasKey, readPlan, SarvamError, writeSets } from './sarvam.ts'

/** A day's use for one person and for everyone, so a public link can't empty the credits. */
export const DAILY = { sets: { mine: 60, all: 600 }, photo: { mine: 6, all: 80 } }
const LONGEST = 28 // seconds. Sarvam takes 30
const TYPE = { sets: 'You can still type your sets.', photo: 'You can still add exercises yourself.' }
/** Counts one more use, or says why this can't use Sarvam right now. One address can't use up everybody's share by making accounts. */
function full(c: Context, uid: string, what: keyof typeof DAILY): string | null { return atomic(() => {
  const n = (who?: string) => one<{ n: number }>(`SELECT COUNT(*) n FROM wrote WHERE at > ? AND what = ?${who ? ' AND who = ?' : ''}`, Date.now() - 86400000, what, ...(who ? [who] : []))!.n
  if (n(sha(uid)) >= DAILY[what].mine) return `That's all for you today. ${TYPE[what]}`
  if (n() >= DAILY[what].all) return `Relay has used up its share for today. ${TYPE[what]}`
  if (tooMany(`${what}:${from(c)}`, DAILY[what].mine)) return `Give it ten minutes. ${TYPE[what]}`
  run('DELETE FROM wrote WHERE at < ?', Date.now() - 86400000); run('INSERT INTO wrote VALUES (?,?,?)', Date.now(), sha(uid), what); return null
}) }
const trouble = (c: Context, e: unknown, again: string) => { if (!(e instanceof SarvamError)) throw e; return c.json({ error: e.kind === 'credits' || e.kind === 'key' ? "Sarvam isn't available right now. You can type it instead." : e.kind === 'bad' ? again : 'That took too long. Try again, or type it instead.' }, 503) }
const form = (c: Context) => /^multipart\//.test(c.req.header('content-type') ?? '') ? c.req.parseBody().catch(() => ({})) as Promise<Record<string, unknown>> : Promise.resolve({} as Record<string, unknown>)
const bytes = async (f: unknown) => f instanceof File ? new Uint8Array(await f.arrayBuffer()) : new Uint8Array()

/** The sample plan in the app is read once and then remembered, so visitors trying it don't use up the photos. */
const SAMPLE = (() => { try { return sha(readFileSync('web/public/sample-plan.jpg')) } catch { return '' } })()
const sample = () => { const x = one<{ json: string }>('SELECT json FROM read WHERE hash = ?', SAMPLE); return x && JSON.parse(x.json) as ReturnType<typeof checkWritten> }
export const log = new Hono<Env>()
log.post('/sets/say', signedIn, async c => {
  const uid = c.get('user').id, b = await form(c), wav = await bytes(b.audio), secs = wavSeconds(wav)
  let here: string[] = []; try { const x: unknown = JSON.parse(String(b.here ?? '[]')); if (Array.isArray(x)) here = x.filter((n): n is string => typeof n === 'string' && n.length <= 60).slice(0, 30) } catch { /* no list is fine */ }
  if (!hasKey()) return c.json({ error: 'Voice is off on this Relay. Type your sets instead.' }, 503)
  if (secs < 0.2 || secs > LONGEST) return c.json({ error: secs ? `Keep it under ${LONGEST} seconds.` : "That recording didn't come through. Try again." }, 400)
  const no = full(c, uid, 'sets'); if (no) return c.json({ error: no }, 429)
  try {
    const { heard, out } = await writeSets(wav, [...here, ...EXERCISES.map(e => e.name)]), said = checkSaid(out, heard, here), text = heard.split('\n')[0].trim().replace(/[.।]+$/, '')
    if (!text) return c.json({ error: "I didn't hear anything. Try again, a bit closer to the microphone." }, 422)
    if (!said) return c.json({ error: `I heard "${text}", but I'm not sure of the numbers. Say it once more, or type it.` }, 422)
    if (!said.length) return c.json({ error: `I heard "${text}". Tell me the reps too, like "bench, 60 kilos, 8, 8, 7".` }, 422)
    return c.json({ heard: text, sets: said })
  } catch (e) { return trouble(c, e, "I couldn't write that down. Try again, or type it instead.") }
})
log.post('/plans/photo', signedIn, async c => {
  const uid = c.get('user').id, photo = await bytes((await form(c)).photo), type = photo[0] === 0xff && photo[1] === 0xd8 ? 'image/jpeg' : photo[0] === 0x89 && photo[1] === 0x50 && photo[2] === 0x4e ? 'image/png' : null
  if (!hasKey()) return c.json({ error: 'Reading photos is off on this Relay. Add the exercises yourself.' }, 503)
  if (!type || photo.length < 500) return c.json({ error: 'Choose a JPEG or PNG photo.' }, 400)
  const known = sha(photo) === SAMPLE, had = known && sample(); if (had) return c.json(had)
  const no = full(c, uid, 'photo'); if (no) return c.json({ error: no }, 429)
  try {
    const { out, sure } = await readPlan(photo, type), plan = checkWritten(out, sure); if (known && plan.lifts.length) run('INSERT OR REPLACE INTO read VALUES (?,?)', SAMPLE, JSON.stringify(plan))
    return plan.lifts.length ? c.json(plan) : c.json({ error: "I couldn't find any exercises in that photo. Try a closer, sharper one." }, 422)
  } catch (e) { return trouble(c, e, "I couldn't read that photo. Try a closer, sharper one.") }
})
