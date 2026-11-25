import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { serviceWorker } from './swPlugin.ts'

export default defineConfig({
  // relative asset URLs, so the build works from any path (e.g. a GitHub Pages subfolder)
  base: './',
  plugins: [vue(), serviceWorker()],
  resolve: {
    alias: {
      // root-relative, not an absolute path: on Windows an absolute alias can differ from other imports
      // only in drive-letter case (c: vs C:), which made the bundle include pinia twice (two stores)
      '@': '/src',
    },
  },
  worker: {
    format: 'es',
  },
  server: {
    host: 'localhost',
    port: 5181,
    strictPort: true,
  },
  preview: {
    host: 'localhost',
    port: 4181,
    strictPort: true,
  },
})
