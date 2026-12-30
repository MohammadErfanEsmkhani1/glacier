import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // The repository site is published at https://<owner>.github.io/glacier/.
  // Keep the root base for Vercel and local development.
  base: process.env.GITHUB_PAGES === 'true' ? '/glacier/' : '/',
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    host: true,
    allowedHosts: true,
  },
})
