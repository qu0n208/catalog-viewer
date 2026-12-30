import { createServer } from 'node:http'
import { createApp } from './app.js'
import { parseEnv } from './config.js'
import { createDatabase } from './db/client.js'
import { checkStorageEndpoint } from './services/health.js'
import { createS3ImageStore } from './services/images.js'

const config = parseEnv(process.env)
const database = createDatabase(config.DATABASE_URL)
try {
  await database.migrate()
} catch (error) {
  // A failed migration was rolled back; stop this instance instead of
  // serving against a schema it does not expect. Other instances and
  // existing data are unaffected.
  console.error(
    error instanceof Error ? error.message : 'database migration failed',
  )
  await database.close().catch(() => undefined)
  process.exit(1)
}
const app = createApp({
  checkDatabase: () => database.check(),
  checkStorage: () => checkStorageEndpoint(config.S3_ENDPOINT),
  definitions: database.definitions,
  records: database.records,
  users: database.users,
  audit: database.audit,
  images: createS3ImageStore({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    bucket: config.S3_BUCKET,
    accessKeyId: config.S3_ACCESS_KEY_ID,
    secretAccessKey: config.S3_SECRET_ACCESS_KEY,
  }),
  auth: {
    devAdminEnabled: config.DEV_ADMIN_ENABLED,
    nodeEnv: config.NODE_ENV,
    initialAdminEmail: config.INITIAL_ADMIN_EMAIL,
    oidc:
      config.OIDC_ISSUER_URL && config.OIDC_CLIENT_ID && config.OIDC_REDIRECT_URI
        ? {
            issuerUrl: config.OIDC_ISSUER_URL,
            clientId: config.OIDC_CLIENT_ID,
            clientSecret: config.OIDC_CLIENT_SECRET,
            redirectUri: config.OIDC_REDIRECT_URI,
          }
        : undefined,
  },
})

const server = createServer(async (req, res) => {
  try {
    const url = `http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    }
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
    const bodyLimit = new URL(url).pathname === '/images' ? 7 * 1024 * 1024 : 1024 * 1024
    const body = hasBody
      ? await new Promise<Buffer | null>((resolve, reject) => {
          const chunks: Buffer[] = []
          let size = 0
          req.on('data', (chunk: Buffer) => {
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
      res.writeHead(413, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ message: 'Request body too large' }))
      return
    }
    const response = await app.fetch(
      new Request(url, { method: req.method, headers, body: body?.length ? body : undefined }),
    )
    const responseHeaders: Record<string, string | string[]> = Object.fromEntries(
      response.headers,
    )
    const setCookies = response.headers.getSetCookie()
    if (setCookies.length > 0) responseHeaders['set-cookie'] = setCookies
    res.writeHead(response.status, responseHeaders)
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(500, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'internal server error' }))
  }
})

server.listen(config.API_PORT, config.API_HOST, () => {
  console.log('api listening')
})

async function shutdown(): Promise<void> {
  server.close()
  await database.close()
  process.exit(0)
}

process.on('SIGTERM', () => void shutdown())
process.on('SIGINT', () => void shutdown())
