// Counting tries, so nobody can guess or ask without end. Kept in memory: a restart forgets.
import type { Context } from 'hono'

const WINDOW = 10 * 60000, tries = new Map<string, { n: number; till: number }>()
/** True once `key` has been used more than `max` times in ten minutes. */
export function tooMany(key: string, max: number, now = Date.now()) {
  if (tries.size > 5000) for (const [k, v] of tries) if (now > v.till) tries.delete(k)
  const t = tries.get(key)
  if (!t || now > t.till) { tries.set(key, { n: 1, till: now + WINDOW }); return false }
  return ++t.n > max
}
export const forget = (key: string) => tries.delete(key)
/** The address a request really came from. Only a proxy on this computer, or one we were told is in front (BEHIND_PROXY=1), may name another. A host that puts the address in a header of its own is named in CLIENT_IP_HEADER. */
export function from(c: Context) {
  const ip = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress ?? 'local'
  const named = process.env.CLIENT_IP_HEADER && c.req.header(process.env.CLIENT_IP_HEADER)?.trim(); if (named) return named
  return process.env.BEHIND_PROXY === '1' || /^(::1|127\.|::ffff:127\.|local)/.test(ip) ? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || ip : ip
}
