import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

// Security headers for the dev/preview servers. Production hosting must
// send equivalent headers itself (see README "セキュリティ"); a static
// host that cannot set headers needs a CDN/reverse proxy in front.
// HSTS is intentionally not set here: it must only be sent over HTTPS
// in production, never from a localhost dev server.

const commonHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

// Dev CSP: Vite injects an inline React-refresh preamble and uses a
// WebSocket for HMR, so script-src/connect-src are looser than preview.
// When adding an external API/font/image origin, add it explicitly here
// and to the production header list in the README; never use '*'.
const devCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws://127.0.0.1:5173 ws://localhost:5173",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

// Preview serves the production build, so scripts need no inline
// allowance. This is the CSP production hosting should send.
const previewCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join('; ')

// Files the dev server must never serve. Setting fs.deny replaces
// Vite's default list, so the defaults are repeated here.
const fsDeny = [
  '.env',
  '.env.*',
  '*.{crt,pem,key,p12,pfx}',
  '.npmrc',
  '.yarnrc.yml',
  '**/.git/**',
  '**/.ssh/**',
  '**/.aws/**',
]

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // Loopback only. Never commit host: true / '0.0.0.0': an exposed
    // dev server has repeatedly been the target of file-read/RCE
    // advisories. In the dev container, VS Code forwards 5173.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // DNS-rebinding guard: reject unexpected Host headers.
    allowedHosts: ['localhost', '127.0.0.1'],
    cors: false,
    fs: {
      strict: true,
      deny: fsDeny,
    },
    headers: {
      ...commonHeaders,
      'Content-Security-Policy': devCsp,
    },
    // Same-origin API access for the admin screens; the API itself
    // stays on its own port and enforces authorization server-side.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
    allowedHosts: ['localhost', '127.0.0.1'],
    cors: false,
    headers: {
      ...commonHeaders,
      'Content-Security-Policy': previewCsp,
    },
  },
  build: {
    // Do not ship source maps: they expose original source in prod.
    sourcemap: false,
    modulePreload: { polyfill: false },
  },
})
