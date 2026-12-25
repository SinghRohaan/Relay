import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  server: { port: Number(process.env.WEB_PORT ?? 5178), strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true },
})
