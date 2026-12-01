import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 预览 UI 时把 RPC 代理到正在运行的 DSH Web（`DSH_WEB_ORIGIN` 可覆盖）。
const dshOrigin = process.env.DSH_WEB_ORIGIN || 'http://127.0.0.1:62427'
const page = (name: string): string => fileURLToPath(new URL(name, import.meta.url))

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/dsh-csmm/rpc': dshOrigin,
    },
  },
  preview: {
    proxy: {
      '/dsh-csmm/rpc': dshOrigin,
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: page('index.html'),
        next: page('index.next.html'),
      },
    },
  },
})
