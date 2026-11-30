import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import path from "path"

// https://vite.dev/config/
// Port 3008 untuk dev lokal. Saat `npm run dev`, Vite mem-proxy
// /api/* ke FastAPI lokal di http://localhost:7000 — jadi FE & BE
// dianggap origin yang sama (browser panggil http://localhost:3008/api/...
// dan Vite transparan forward ke 7000). Production pakai Nginx (lihat README).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src")
    },
  },
  server: {
    port: 3008,
    strictPort: true,
    host: true,
    allowedHosts: [
      'arsippintar.sinflab.my.id',
      'www.arsippintar.sinflab.my.id',
      'arsippintar.sinflab.my.id',
      'www.arsippintar.sinflab.my.id',
      'localhost',
      '127.0.0.1',
    ],
    hmr: {
      protocol: 'wss',
      clientPort: 443, // Wajib jika diakses via HTTPS (Cloudflare / Caddy)
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8001',
        changeOrigin: true,
        secure: false,
        // /api/foo diteruskan apa adanya → http://localhost:7000/api/foo
      },
    },
  },
  preview: {
    port: 3008,
    allowedHosts: [
      'arsippintar.sinflab.my.id',
      'www.arsippintar.sinflab.my.id',
      'arsippintar.sinflab.my.id',
      'www.arsippintar.sinflab.my.id',
      'localhost',
      '127.0.0.1',
    ],
  },
})
