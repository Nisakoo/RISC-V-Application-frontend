// Адрес прокси Vite в сети ZeroTier. Он также указан в CSP и разрешениях Tauri.
const proxyOrigin = 'http://10.227.163.200:3001'

// В браузере используется прокси из vite.config.ts, в Tauri — отдельный порт Vite.
export const dest_api = '__TAURI_INTERNALS__' in window ? proxyOrigin : ''
