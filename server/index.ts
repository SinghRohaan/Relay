import { serve } from '@hono/node-server'
try { process.loadEnvFile('.env') } catch { /* no .env is fine */ }
const { app } = await import('./app.ts')
const port = Number(process.env.PORT ?? 5178)
serve({ fetch: app.fetch, port }, () => console.log(`Relay server on http://localhost:${port}, voice ${process.env.SARVAM_API_KEY ? 'on' : 'off (no key)'}`))
