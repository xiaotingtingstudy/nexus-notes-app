import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'novel-vendor': ['epubjs', 'iconv-lite', 'jschardet'],
          'markdown-vendor': ['marked', 'turndown'],
        },
      },
    },
  },
  server: {
    port: 5173,
  },
})
