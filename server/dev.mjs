// npm run dev: the server and the web page together.
import { spawn } from 'node:child_process'
const go = (...a) => spawn(process.execPath, a, { stdio: 'inherit', env: { ...process.env, PORT: process.env.API_PORT ?? '5179' } }) // the page on 5178 passes /api on to it. PORT itself is left alone: some tools set it to the page's port
const kids = [go('--watch', '--no-warnings', 'server/index.ts'), go('node_modules/vite/bin/vite.js', '--config', 'web/vite.config.ts')]
const stop = () => { for (const k of kids) k.kill(); process.exit() }
for (const k of kids) k.on('exit', stop); process.on('SIGINT', stop); process.on('SIGTERM', stop)
