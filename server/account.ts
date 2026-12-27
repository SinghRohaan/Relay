// Profile, look, settings, delete account. Routes are mounted under /api by app.ts. Never log what comes in here.
import { Hono, type Context } from 'hono'
import { deleteCookie } from 'hono/cookie'
import { crc32, inflateSync } from 'node:zlib'
import { SETTINGS, type Look, type Settings } from '../shared/api.ts'
import { checkProfile } from '../shared/body.ts'
import { auth, signedIn, type Env } from './auth.ts'
import { atomic, run, user } from './db.ts'
import { forget, handOver } from './meets.ts'

const read = async (c: Context) => { const b = await c.req.json().catch(() => null); return (b && typeof b === 'object' ? b : {}) as Record<string, unknown> }

const PNG = 'data:image/png;base64,', SIDE = 64, BYTES = 20 * 1024
/** True for a whole, small PNG: every chunk is intact, the pixels unpack, and nothing hides after the end. */
function smallPng(url: string) {
  const text = url.slice(PNG.length)
  if (!url.startsWith(PNG) || text.length > Math.ceil(BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return false
  const b = Buffer.from(text, 'base64'), data: Buffer[] = []
  if (b.length > BYTES || b.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n') return false
  let at = 8, end = false, line = 0, h = 0
  while (!end) {
    if (at + 12 > b.length) return false
    const size = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), body = b.subarray(at + 8, at + 8 + size), next = at + 12 + size
    if (next > b.length || crc32(b.subarray(at + 4, at + 8 + size)) !== b.readUInt32BE(next - 4)) return false
    if (at === 8) {
      if (type !== 'IHDR' || size !== 13) return false
      const w = body.readUInt32BE(0), parts = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[body[9]]; h = body.readUInt32BE(4)
      if (!parts || !w || !h || w > SIDE || h > SIDE || body[12] !== 0) return false // no interlacing, so the size below is exact
      line = 1 + Math.ceil(w * parts * body[8] / 8)
    }
    if (type === 'IDAT') data.push(body)
    end = type === 'IEND'; at = next
  }
  try { return at === b.length && inflateSync(Buffer.concat(data), { maxOutputLength: 64 * 1024 }).length === line * h } catch { return false }
}

const COLOURS = ['skin', 'hair', 'shirt', 'shorts'] as const
const CHOICES: { [K in keyof Settings]: readonly Settings[K][] } = { push: ['once', 'keep', 'call'], tone: ['straight', 'friendly', 'savage'], mayCall: [true, false], tellFriends: [true, false], chatty: ['quiet', 'some', 'lots'] }

export const account = new Hono<Env>()
account.put('/profile', signedIn, async c => {
  const p = checkProfile(await read(c))
  if ('error' in p) return c.json(p, 400)
  run('UPDATE users SET profile = ? WHERE id = ?', JSON.stringify(p.ok), c.get('user').id); return c.json({ ok: true })
})
account.put('/look', signedIn, async c => {
  const b = await read(c), head = b.head ?? null
  if (b.v !== 1) return c.json({ error: "Relay couldn't read that pixel person. Make it again.", field: 'v' }, 400)
  if (head !== null && (typeof head !== 'string' || !smallPng(head))) return c.json({ error: 'That picture is not a small pixel picture. Make it again.', field: 'head' }, 400)
  for (const k of COLOURS) if (typeof b[k] !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(b[k])) return c.json({ error: 'Choose a colour from the list.', field: k }, 400)
  const look: Look = { v: 1, head, skin: b.skin as string, hair: b.hair as string, shirt: b.shirt as string, shorts: b.shorts as string }
  run('UPDATE users SET look = ? WHERE id = ?', JSON.stringify(look), c.get('user').id); return c.json({ ok: true })
})
account.patch('/settings', signedIn, async c => {
  const b = await read(c), keys = Object.keys(b), u = c.get('user')
  if (!keys.length) return c.json({ error: 'Nothing to change.' }, 400)
  for (const k of keys) if (!Object.hasOwn(CHOICES, k) || !(CHOICES[k as keyof Settings] as readonly unknown[]).includes(b[k])) return c.json({ error: "Relay doesn't know that setting.", field: k }, 400)
  atomic(() => { const s: Settings = { ...SETTINGS, ...JSON.parse(user(u.id)?.settings ?? '{}'), ...b }; run('UPDATE users SET settings = ? WHERE id = ?', JSON.stringify(s), u.id) }); return c.json({ ok: true })
})
account.delete('/me', signedIn, async c => {
  // Signing in again checks the password, and guesses here count towards the same limit.
  const u = c.get('user'), r = await auth.request('/login', { method: 'POST', body: JSON.stringify({ username: u.username, password: (await read(c)).password }), headers: { 'x-forwarded-for': c.req.header('x-forwarded-for') ?? '' } }, c.env)
  if (r.status === 429) return c.json(await r.json(), 429)
  if (!r.ok) return c.json({ error: "That isn't your password.", field: 'password' }, 403)
  atomic(() => { handOver(u); run('DELETE FROM users WHERE id = ?', u.id); forget(u.id) }); deleteCookie(c, 'relay', { path: '/' }); return c.json({ ok: true })
})
