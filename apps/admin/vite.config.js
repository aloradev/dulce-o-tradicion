import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/admin/',
  plugins: [tailwindcss()],
  build: { outDir: '../api/wwwroot/admin', emptyOutDir: true },
})
