import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Served from https://404-teamnot-found.github.io/MedFlowAI/ on GitHub Pages.
  // Must match the repository name. Use '/' locally via `npm run dev`.
  base: process.env.GITHUB_PAGES ? '/MedFlowAI/' : '/',
  plugins: [react()],
  server: {
    port: 5173,
    open: true
  }
})
