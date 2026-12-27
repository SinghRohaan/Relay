// Counting tries, so nobody can guess or ask without end. Names and addresses are only kept as a hash, and only for ten minutes.
import type { Context } from 'hono'
import { one, run, sha } from './db.ts'

const WINDOW = 10 * 60000
/** True once `key` has been used more than `max` times in ten minutes. */
export function tooMany(key: string, max: number, now = Date.now()) {
  const { n } = one<{ n: number }>('INSERT INTO tries VALUES (?1, 1, ?2) ON CONFLICT(id) DO UPDATE SET n = CASE WHEN till < ?3 THEN 1 ELSE n + 1 END, till = CASE WHEN till < ?3 THEN ?2 ELSE till END RETURNING n', sha(key), now + WINDOW, now)!
  if (n === 1) run('DELETE FROM tries WHERE till < ?', now)
  return n > max
}
export const forget = (key: string) => { run('DELETE FROM tries WHERE id = ?', sha(key)) }
/** The address a request really came from. Only a proxy on this computer, or one we were told is in front (BEHIND_PROXY=1), may name another. A host that puts the address in a header of its own is named in CLIENT_IP_HEADER. */
export function from(c: Context) {
  const ip = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress ?? 'local'
  const named = process.env.CLIENT_IP_HEADER && c.req.header(process.env.CLIENT_IP_HEADER)?.trim(); if (named) return named
  return process.env.BEHIND_PROXY === '1' || /^(::1|127\.|::ffff:127\.|local)/.test(ip) ? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || ip : ip
}
