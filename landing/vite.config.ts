import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Landing experience. /app and /api are served by the FastAPI backend (port 8000).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/app': 'http://127.0.0.1:8000',
      '/api': 'http://127.0.0.1:8000',
      '/ws': { target: 'ws://127.0.0.1:8000', ws: true },
    },
  },
})
