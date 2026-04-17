import { loadEnv, defineConfig } from '@medusajs/framework/utils'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

/** Vite storefront; always merged in non-production so .env STORE_CORS cannot omit it. */
const VITE_ORIGIN = 'http://localhost:5173'

function mergeViteDevOrigin(
  envValue: string | undefined,
  fallback: string,
): string {
  if (process.env.NODE_ENV === 'production') {
    return envValue?.trim() || fallback
  }
  const parts = (envValue?.trim() || fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const set = new Set(parts)
  set.add(VITE_ORIGIN)
  return [...set].join(',')
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: mergeViteDevOrigin(
        process.env.STORE_CORS,
        'http://localhost:8000,http://localhost:5173',
      ),
      adminCors: mergeViteDevOrigin(
        process.env.ADMIN_CORS,
        'http://localhost:5173,http://localhost:9000,http://localhost:8000',
      ),
      authCors: mergeViteDevOrigin(
        process.env.AUTH_CORS,
        'http://localhost:5173,http://localhost:9000',
      ),
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    }
  }
})
