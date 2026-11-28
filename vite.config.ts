import { defineConfig, loadEnv } from 'vite'
import type { Connect, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'
import { GET as tmdbSearch } from './api/tmdb.ts'

// In production Vercel serves api/*.ts as serverless functions. Vite knows
// nothing about them, so this mounts the same handlers on the dev and
// preview servers, translating Node's req/res to the Request/Response the
// handlers take.
const tmdbMiddleware: Connect.NextHandleFunction = async (req, res) => {
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v)
  }
  const url = new URL((req as Connect.IncomingMessage).originalUrl ?? req.url ?? '/', 'http://localhost')
  const response = await tmdbSearch(new Request(url, { headers }))
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  res.end(await response.text())
}

function apiRoutes(): Plugin {
  return {
    name: 'archivum-api-routes',
    configureServer(server) {
      server.middlewares.use('/api/tmdb', tmdbMiddleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/tmdb', tmdbMiddleware)
    },
  }
}

export default defineConfig(({ mode }) => {
  // The handler reads the server-only key from process.env, as it does on
  // Vercel; '' loads every variable in .env.local, not just VITE_ ones
  // (nothing here reaches the client bundle — only import.meta.env.VITE_* does).
  process.env.TMDB_API_KEY ??= loadEnv(mode, process.cwd(), '').TMDB_API_KEY

  return {
    plugins: [react(), tailwindcss(), apiRoutes()],
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
      },
    },
  }
})
