import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const rawBase = process.env.VITE_BASE_PATH?.trim()
const base = rawBase ? (rawBase.endsWith('/') ? rawBase : `${rawBase}/`) : './'

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
})
