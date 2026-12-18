import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// Shown at the bottom of the "Digər" page: version + build time (Baku)
const built = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(`${pkg.version} · ${built}`) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['logo.svg', 'favicon.png', 'apple-touch-icon.png', 'push-sw.js'],
      manifest: {
        name: 'Metafor',
        short_name: 'Metafor',
        description: 'Metafor layihə xərclərinin uçotu',
        theme_color: '#13619b',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { importScripts: ['push-sw.js'], navigateFallback: '/index.html', globIgnores: ['**/exceljs*', '**/ocr/**', '**/pdf.worker*', '**/tesseract*'], maximumFileSizeToCacheInBytes: 4 * 1024 * 1024 },
    }),
  ],
})
