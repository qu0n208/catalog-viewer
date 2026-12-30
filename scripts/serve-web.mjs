import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { resolveProxyTarget } from './proxy-target.mjs'
import {
  buildMetaTags,
  buildRobotsTxt,
  buildSitemapXml,
  escapeHtml,
  resolveOrigin,
} from './seo.mjs'
import { isViewerPath } from './viewer-path.mjs'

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

// Viewer SSR: the React server bundle renders / and /records/{id}
// (plus /en variants) so crawlers get body text and meta information.
// Data comes from the fixed API upstream; only the record id is taken
// from the request, encoded into a fixed path shape.
let ssrModule = null
async function loadSsr() {
  if (!ssrModule) {
    ssrModule = await import(join(process.cwd(), 'dist-ssr', 'entry-server.js'))
  }
  return ssrModule
}

async function fetchPublic(apiPath) {
  // apiPath is built by the SSR module from a fixed shape plus
  // allowlisted list query parameters; only its path/query are taken,
  // never a host.
  const parsed = new URL(apiPath, 'http://placeholder.invalid')
  const target = new URL(apiUpstream)
  target.pathname = parsed.pathname
  target.search = parsed.search
  const response = await fetch(target, { signal: AbortSignal.timeout(30_000) })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`public API ${response.status}`)
  return response.json()
}

async function serveViewer(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  // Non-viewer paths (admin SPA etc.) keep the SPA fallback below.
  if (!isViewerPath(url.pathname)) return false
  // Viewer paths must never fall back to the SPA: a 200 there would
  // break the rule that draft/unpublished/deleted details answer 404.
  // An SSR load/render failure is a server error, logged for detection.
  let result
  try {
    const { renderViewer } = await loadSsr()
    result = await renderViewer(url.pathname + url.search, fetchPublic)
  } catch {
    result = null
  }
  if (!result) {
    console.error('viewer SSR failed')
    res.writeHead(500, { ...headers, 'cache-control': 'no-store' })
    res.end('internal server error')
    return true
  }
  const template = await readFile(join(root, 'index.html'), 'utf8')
  // JSON data block for hydration; escape so record text cannot close it.
  const embedded = JSON.stringify(result.initialData).replaceAll('<', '\\u003c')
  const html = template
    .replace('<html lang="ja">', `<html lang="${result.locale}">`)
    .replace(
      /<title>[^<]*<\/title>/,
      `<title>${escapeHtml(result.title)}</title>` +
        (result.description
          ? `<meta name="description" content="${escapeHtml(result.description)}" />`
          : '') +
        buildMetaTags(result, resolveOrigin(process.env.PUBLIC_ORIGIN, req.headers)),
    )
    .replace(
      '<div id="root"></div>',
      `<div id="root">${result.appHtml}</div>` +
        `<script type="application/json" id="viewer-data">${embedded}</script>`,
    )
  // No cache headers: publication must reflect immediately. Cache
  // tuning is decided with the non-functional design.
  res.writeHead(result.status, {
    ...headers,
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    ...(result.noindex ? { 'x-robots-tag': 'noindex, nofollow' } : {}),
  })
  res.end(req.method === 'HEAD' ? undefined : html)
  return true
}

// Sitemap and robots.txt follow the site search-inflow setting:
// off means an empty sitemap, Disallow: / and noindex on viewer pages.
async function serveSeo(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  if (url.pathname !== '/sitemap.xml' && url.pathname !== '/robots.txt') return false
  let sitemap
  try {
    sitemap = await fetchPublic('/public/sitemap')
  } catch {
    sitemap = null
  }
  if (!sitemap) {
    console.error('sitemap fetch failed')
    res.writeHead(500, { ...headers, 'cache-control': 'no-store' })
    res.end('internal server error')
    return true
  }
  const origin = resolveOrigin(process.env.PUBLIC_ORIGIN, req.headers)
  const isSitemap = url.pathname === '/sitemap.xml'
  const body = isSitemap
    ? buildSitemapXml(origin, sitemap)
    : buildRobotsTxt(origin, sitemap.searchInflow)
  res.writeHead(200, {
    ...headers,
    'content-type': isSitemap
      ? 'application/xml; charset=utf-8'
      : 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(req.method === 'HEAD' ? undefined : body)
  return true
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
  // Same caps as the API: 1 MB JSON bodies, 7 MB image uploads.
  const bodyLimit = url.pathname === '/api/images' ? 7 * 1024 * 1024 : 1024 * 1024
  const body = hasBody
    ? await new Promise((resolve, reject) => {
        const chunks = []
        let size = 0
        req.on('data', (chunk) => {
          size += chunk.length
          if (size > bodyLimit) {
            resolve(null)
            req.destroy()
            return
          }
          chunks.push(chunk)
        })
        req.on('end', () => resolve(Buffer.concat(chunks)))
        req.on('error', reject)
      })
    : undefined
  if (body === null) {
    res.writeHead(413, headers)
    res.end('request body too large')
    return
  }
  const response = await fetch(target, {
    method: req.method,
    headers,
    body: body?.length ? body : undefined,
    signal: AbortSignal.timeout(30_000),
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
    if (await serveSeo(req, res, url)) return
    if (await serveViewer(req, res, url)) return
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
