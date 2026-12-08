import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Прокси для запуска во вкладке браузера. Окно Tauri использует прокси на отдельном порту.
export default defineConfig({
  plugins: [react()],
  // Фиксированный порт: его же указывает devUrl в src-tauri/tauri.conf.json
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://10.227.163.200:8080', changeOrigin: true, secure: false },
      '/defaults': { target: 'http://10.227.163.200:8080', changeOrigin: true, secure: false },
      // Изображения команд лежат в MinIO
      '/riscv-assets': { target: 'http://10.227.163.200:9000', changeOrigin: true, secure: false },
    },
  },
  // transformers.js не нужно собирать заранее: воркер подгружает модель сам
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
  worker: { format: 'es' },
})
