import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { globPatterns: ['**/*.{js,css,html,png,webmanifest}'] },
      manifest: {
        name: 'PPL Дневник',
        short_name: 'PPL Дневник',
        description: 'Дневник силовых тренировок Push, Pull и Legs',
        lang: 'ru',
        start_url: '/',
        display: 'standalone',
        theme_color: '#161615',
        background_color: '#111110',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ]
      }
    }),
  ],
})
