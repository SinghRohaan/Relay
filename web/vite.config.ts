import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react()],
  server: { port: Number(process.env.WEB_PORT ?? 5178), strictPort: true, proxy: { '/api': { target: `http://localhost:${process.env.PORT ?? 5179}`, xfwd: true } } },
  build: { outDir: '../dist', emptyOutDir: true },
})
