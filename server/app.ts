import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serveStatic } from '@hono/node-server/serve-static'
import { auth, type Env } from './auth.ts'
import { account } from './account.ts'
import { social } from './social.ts'
import { meets } from './meets.ts'
import { log } from './log.ts'

export const app = new Hono<Env>()
app.use('/api/*', bodyLimit({ maxSize: 3 * 1024 * 1024, onError: c => c.json({ error: 'That is too large.' }, 413) }))
app.use('/api/*', async (c, next) => { // only our own page may change things; the widget sends a token instead of a cookie
  const o = c.req.header('origin')
  if (c.req.method !== 'GET' && o && (URL.parse(o)?.host ?? '') !== (c.req.header('x-forwarded-host') ?? c.req.header('host'))) return c.json({ error: 'Wrong origin.' }, 403)
  await next()
})
app.get('/api/health', c => c.json({ ok: true, voice: !!process.env.SARVAM_API_KEY }))
for (const r of [auth, account, social, meets, log]) app.route('/api', r)
app.all('/api/*', c => c.json({ error: 'Not found.' }, 404))
app.onError((e, c) => { console.error(c.req.method, c.req.path, e); return c.json({ error: 'Something went wrong. Try again.' }, 500) })
app.use('/*', serveStatic({ root: './dist' }))
app.get('/*', serveStatic({ path: './dist/index.html' }))
