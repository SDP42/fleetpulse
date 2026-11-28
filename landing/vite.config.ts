import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Frontend dev server (landing + persona apps). The FastAPI backend on :8000 serves only data (/api, WebSocket).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', ws: true },
      '/sandbox': 'http://127.0.0.1:8000',
      '/metrics': 'http://127.0.0.1:8000',
    },
  },
})
