import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { resolveProxyTarget } from './proxy-target.mjs'

const root = join(process.cwd(), 'dist')
const port = Number(process.env.WEB_PORT ?? 4173)
const host = process.env.WEB_HOST ?? '0.0.0.0'
// Fixed API upstream for same-origin /api proxying in the reference
// configuration. Never derived from request input.
const apiUpstream = process.env.API_UPSTREAM ?? 'http://127.0.0.1:3000'

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

const headers = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': [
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
  ].join('; '),
}

async function sendFile(res, filePath) {
  const body = await readFile(filePath)
  res.writeHead(200, {
    ...headers,
    'content-type': contentTypes[extname(filePath)] ?? 'application/octet-stream',
  })
  res.end(body)
}

async function proxyApi(req, res, url) {
  const target = resolveProxyTarget(url.pathname, url.search, apiUpstream)
  if (target === null) {
    res.writeHead(400, headers)
    res.end('bad request')
    return
  }
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined && name !== 'host') {
      headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    }
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
  const body = hasBody
    ? await new Promise((resolve, reject) => {
        const chunks = []
        req.on('data', (chunk) => chunks.push(chunk))
        req.on('end', () => resolve(Buffer.concat(chunks)))
        req.on('error', reject)
      })
    : undefined
  const response = await fetch(target, {
    method: req.method,
    headers,
    body: body?.length ? body : undefined,
  })
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await proxyApi(req, res, url)
      return
    }
    const pathname = decodeURIComponent(url.pathname)
    const relative = normalize(pathname).replace(/^(\.\.[/\\])+/, '')
    const candidate = join(root, relative)
    if (candidate.startsWith(root)) {
      const info = await stat(candidate).catch(() => null)
      if (info?.isFile()) {
        await sendFile(res, candidate)
        return
      }
    }
    if (extname(pathname)) {
      res.writeHead(404, headers)
      res.end('not found')
      return
    }
    await sendFile(res, join(root, 'index.html'))
  } catch {
    res.writeHead(500, headers)
    res.end('internal server error')
  }
})

server.listen(port, host, () => {
  console.log('web listening')
})
