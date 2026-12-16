import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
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
