import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Standard-Einstiege von electron-vite: src/main/index.ts, src/preload/index.ts, src/renderer/index.html
export default defineConfig({
  main: {},
  preload: {
    build: {
      rollupOptions: {
        // Preload läuft in der Sandbox und muss CommonJS sein.
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    plugins: [react()]
  }
})
