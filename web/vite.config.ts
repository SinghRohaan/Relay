import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// `--mode desktop` builds only the desktop person's window, for desktop/.
export default defineConfig(({ mode }) => ({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react()],
  server: { port: Number(process.env.WEB_PORT ?? 5178), strictPort: true, proxy: { '/api': { target: `http://localhost:${process.env.PORT ?? 5179}`, xfwd: true } } },
  publicDir: mode === 'desktop' ? false : 'public',
  build: mode === 'desktop' ? { outDir: '../desktop/dist', emptyOutDir: true, rollupOptions: { input: 'web/desktop.html' } } : { outDir: '../dist', emptyOutDir: true },
}))
