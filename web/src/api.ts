import type { State } from '../../shared/api.ts'
export class ApiError extends Error { status: number; field?: string; constructor(m: string, status: number, field?: string) { super(m); this.status = status; this.field = field } }
/** One way to talk to the server. Throws ApiError with a sentence you can show. */
export async function api<T = { ok: true }>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', headers: Record<string, string> = {}): Promise<T> {
  let r: Response
  try { r = await fetch('/api' + path, { method, headers: { ...headers, ...(body === undefined || body instanceof FormData ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) }) }
  catch { throw new ApiError("Can't reach Relay. Check your connection.", 0) }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(j.error ?? 'Something went wrong. Try again.', r.status, j.field)
  return j as T
}
/** `here` also tells the server which time zone you are in. Left out for the regular refresh, so a browser left open elsewhere doesn't change your day. */
export const getState = (here: boolean) => api<State>('/state', undefined, 'GET', here ? { 'x-tz': Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' } : {})
