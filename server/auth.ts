import { Hono, type Context, type Next } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { id, one, run, sha, user, type UserRow } from './db.ts'
import { forget, from, tooMany } from './limits.ts'

export type Env = { Variables: { user: UserRow; session: string } }
const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>
const hash = async (p: string) => { const s = randomBytes(16); return s.toString('hex') + ':' + (await kdf(p, s, 32)).toString('hex') }
const check = async (p: string, h: string) => { const [s, k] = h.split(':'); return timingSafeEqual(await kdf(p, Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex')) }
const NOBODY = '00:' + '00'.repeat(32)

/** A new session. The caller gets the token once; only its hash is stored. */
export function session(uid: string, kind: 'web' | 'device', label: string, token = id(32)) {
  const sid = id(8), now = Date.now()
  run('INSERT INTO sessions VALUES (?,?,?,?,?,?,?)', sha(token), sid, uid, kind, label, now, now)
  return { token, sid }
}
const find = (token: string | undefined, kind: string) => token ? one<{ id: string; user: string; seen: number }>('SELECT id, user, seen FROM sessions WHERE hash = ? AND kind = ?', sha(token), kind) : undefined
const guard = (kind: 'web' | 'device') => async (c: Context<Env>, next: Next) => {
  const s = find(kind === 'web' ? getCookie(c, 'relay') : c.req.header('authorization')?.replace(/^Bearer /, ''), kind), u = s && user(s.user)
  if (!s || !u) return c.json({ error: 'Please sign in.' }, 401)
  if (Date.now() - s.seen > 30_000) run('UPDATE sessions SET seen = ? WHERE id = ?', Date.now(), s.id) // the page asks every few seconds, so not each time
  c.set('user', u); c.set('session', s.id); await next()
}
/** Put before any route a signed-in person uses. */
export const signedIn = guard('web')
/** Put before any route the desktop widget uses. */
export const device = guard('device')

export const cookie = (c: Context, token: string) => setCookie(c, 'relay', token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 60 * 86400, secure: new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https' })
/** A time zone this server knows, or null. */
export const zone = (z: unknown) => { try { return typeof z === 'string' && z.length <= 60 && new Intl.DateTimeFormat('en', { timeZone: z }) ? z : null } catch { return null } }
const wait = (c: Context) => c.json({ error: 'Too many tries. Wait 10 minutes.' }, 429)

export const auth = new Hono<Env>()
auth.post('/register', async c => {
  const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>)), name = String(b.name ?? '').trim().slice(0, 40), username = String(b.username ?? '').trim().toLowerCase(), pass = String(b.password ?? '')
  if (!name) return c.json({ error: 'Enter your name.', field: 'name' }, 400)
  if (!/^[a-z0-9_.]{3,20}$/.test(username)) return c.json({ error: 'Use 3 to 20 letters, numbers, dots or underscores.', field: 'username' }, 400)
  if (pass.length < 8 || pass.length > 200) return c.json({ error: 'Use at least 8 characters.', field: 'password' }, 400)
  if (one('SELECT 1 FROM users WHERE username = ?', username)) return c.json({ error: 'That username is taken.', field: 'username' }, 409)
  if (tooMany('join:' + from(c), Number(process.env.SIGNUPS ?? 30))) return wait(c)
  const uid = id(), h = await hash(pass)
  try { run('INSERT INTO users (id, username, name, pass, tz, created) VALUES (?,?,?,?,?,?)', uid, username, name, h, zone(b.tz) ?? 'Asia/Kolkata', Date.now()) }
  catch (e) { if (!user(uid)) { if (/UNIQUE/i.test((e as Error).message)) return c.json({ error: 'That username is taken.', field: 'username' }, 409); throw e } } // someone took it just now. If it is ours after all, only the database's answer got lost
  cookie(c, session(uid, 'web', 'Browser').token); return c.json({ ok: true })
})
auth.post('/login', async c => {
  const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>)), username = String(b.username ?? '').trim().toLowerCase()
  const ip = from(c), key = `in:${ip} ${username}` // counted per address, so a stranger's guesses never lock you out
  if (tooMany(key, 10) || tooMany('in:' + ip, 60)) return wait(c)
  const u = one<UserRow>('SELECT * FROM users WHERE username = ?', username), ok = await check(String(b.password ?? ''), u?.pass ?? NOBODY)
  if (!u || !ok) return c.json({ error: 'Wrong username or password.' }, 401)
  forget(key); cookie(c, session(u.id, 'web', 'Browser').token); return c.json({ ok: true })
})
auth.post('/logout', signedIn, c => { run('DELETE FROM sessions WHERE id = ?', c.get('session')); deleteCookie(c, 'relay', { path: '/' }); return c.json({ ok: true }) })
