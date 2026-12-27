// Relay's server on Vercel. Vercel serves the page itself and sends only /api here (see tools/vercel.mjs).
import { getRequestListener } from '@hono/node-server'
import { app } from './app.ts'
export default getRequestListener(app.fetch)
