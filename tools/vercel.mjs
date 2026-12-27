// Puts the built page and the server where Vercel looks for them: .vercel/output (https://vercel.com/docs/build-output-api). `npm run build:vercel` runs it after the normal build.
import { build } from 'vite'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'

const out = '.vercel/output', fn = out + '/functions/api.func', json = (f, x) => writeFileSync(f, JSON.stringify(x, null, 2))
rmSync(out, { recursive: true, force: true }); mkdirSync(fn, { recursive: true })
cpSync('dist', out + '/static', { recursive: true })
await build({ configFile: false, logLevel: 'warn', ssr: { noExternal: true, target: 'node' }, build: { ssr: 'server/vercel.ts', outDir: fn, emptyOutDir: false, copyPublicDir: false, target: 'node24', rollupOptions: { output: { format: 'es', entryFileNames: 'index.mjs' } } } })
mkdirSync(fn + '/web/public', { recursive: true }); cpSync('web/public/sample-plan.jpg', fn + '/web/public/sample-plan.jpg') // log.ts knows the sample by this file
json(fn + '/package.json', { type: 'module' })
json(fn + '/.vc-config.json', {
  runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true,
  regions: ['bom1'], maxDuration: 60, // Mumbai, next to the database and to Sarvam
  environment: { CLIENT_IP_HEADER: 'x-real-ip', SIGNUPS: '8' }, // Vercel writes this header itself, so a visitor can't choose it
})
json(out + '/config.json', { version: 3, routes: [
  { src: '/api(?:/.*)?', dest: '/api' }, { handle: 'filesystem' }, { src: '/assets/.*', status: 404 }, { src: '/.*', dest: '/index.html' },
  { handle: 'hit' }, { src: '/assets/.*', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
] })
