import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createApp, type AppDependencies } from '../app.js'
import {
  defaultDefinitionDocument,
  type DefinitionDocument,
} from '../services/definition-schema.js'
import { createMemoryUserRepository } from './memory-users.test-helper.js'

const issuer = 'https://idp.example.test'
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = {
  ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
  kid: 'test-key',
  alg: 'RS256',
  use: 'sig',
}

function idToken(email: string, nonce: string, subject = `sub-${email}`): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const header = encode({ alg: 'RS256', kid: 'test-key', typ: 'JWT' })
  const payload = encode({
    iss: issuer,
    aud: 'catalog-client',
    sub: subject,
    email,
    email_verified: true,
    nonce,
    exp: Math.floor(Date.now() / 1000) + 600,
  })
  const signature = sign('sha256', Buffer.from(`${header}.${payload}`), privateKey).toString(
    'base64url',
  )
  return `${header}.${payload}.${signature}`
}

/** Fake generic OIDC IdP: discovery, JWKS and token endpoints. */
function fakeIdp(emailForCode: (code: string) => string): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/.well-known/openid-configuration')) {
      return Response.json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
      })
    }
    if (url.endsWith('/jwks')) return Response.json({ keys: [jwk] })
    if (url.endsWith('/token')) {
      const body = new URLSearchParams(String(init?.body))
      const code = body.get('code') ?? ''
      // The nonce travels in the code in this fake so the callback flow
      // can be exercised end to end.
      const [email, nonce] = code.split('|')
      return Response.json({ id_token: idToken(emailForCode(email ?? ''), nonce ?? '') })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }) as typeof fetch
}

function createTestApp(options: { initialAdminEmail?: string } = {}) {
  const users = createMemoryUserRepository()
  let document: DefinitionDocument = defaultDefinitionDocument()
  document.permissions.editorScope = 'own'
  document.recordTypes.parent.fields = [
    { id: 'name', label: '店名', type: 'string', required: true, visibleToViewer: true, order: 0 },
    { id: 'memo', label: '内部メモ', type: 'string', required: false, visibleToViewer: false, order: 1 },
  ]
  const records = new Map<string, Record<string, unknown>>()
  const deps: AppDependencies = {
    checkDatabase: async () => {},
    checkStorage: async () => {},
    definitions: {
      listVersions: async () => [],
      getVersion: async () => null,
      getLatest: async () => ({ version: 1, document }),
      save: async (_expected, next) => {
        document = next
        return 2
      },
      saveWithRewrites: async (_expected, next) => {
        document = next
        return 2
      },
    },
    records: {
      create: async (record) => {
        const stored = {
          ...record,
          status: 'draft' as const,
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
        records.set(record.id, stored as unknown as Record<string, unknown>)
        return stored
      },
      getById: async (id) => (records.get(id) as never) ?? null,
      update: async () => null,
      updateStatus: async () => null,
      deleteWithChildren: async () => null,
      list: async (options = {}) =>
        [...records.values()]
          .filter(
            (record) =>
              !options.createdBy ||
              (record as { createdBy?: string }).createdBy === options.createdBy,
          )
          .slice(options.offset ?? 0, (options.offset ?? 0) + (options.limit ?? 100)) as never,
      listHistory: async () => [],
      restoreVersion: async () => null,
      recover: async () => null,
      rewriteValues: async () => {},
    },
    users,
    auth: {
      devAdminEnabled: true,
      nodeEnv: 'test',
      initialAdminEmail: options.initialAdminEmail,
      oidc: {
        issuerUrl: issuer,
        clientId: 'catalog-client',
        redirectUri: 'http://localhost/api/auth/callback',
      },
      fetchFn: fakeIdp((email) => email),
    },
  }
  const auditEntries: { action: string; outcome: string }[] = []
  deps.audit = {
    record: async (entry) => {
      auditEntries.push({ action: entry.action, outcome: entry.outcome })
    },
  }
  return { app: createApp(deps), users, records, auditEntries }
}

const adminHeaders = { 'content-type': 'application/json', 'x-dev-admin': '1' }

async function login(
  app: ReturnType<typeof createApp>,
  email: string,
): Promise<Response> {
  const start = await app.request('/auth/login?returnTo=/admin/records')
  expect(start.status).toBe(302)
  const authorize = new URL(start.headers.get('location') ?? '')
  expect(authorize.searchParams.get('code_challenge_method')).toBe('S256')
  const state = authorize.searchParams.get('state') ?? ''
  const nonce = authorize.searchParams.get('nonce') ?? ''
  return app.request(
    `/auth/callback?code=${encodeURIComponent(`${email}|${nonce}`)}&state=${state}`,
  )
}

function sessionCookie(response: Response): string {
  const header = response.headers.get('set-cookie') ?? ''
  return header.split(';')[0] ?? ''
}

describe('OIDC login and invitations', () => {
  it('rejects uninvited identities and binds invited ones on first login', async () => {
    const { app } = createTestApp()
    const uninvited = await login(app, 'stranger@example.test')
    expect(uninvited.status).toBe(403)

    const invite = await app.request('/users/invitations', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ email: 'editor@example.test', role: 'editor' }),
    })
    expect(invite.status).toBe(201)

    const callback = await login(app, 'editor@example.test')
    expect(callback.status).toBe(302)
    expect(callback.headers.get('location')).toBe('/admin/records')
    const cookie = sessionCookie(callback)
    expect(cookie).toContain('catalog_session=')

    const me = await app.request('/auth/me', { headers: { cookie } })
    expect(me.status).toBe(200)
    await expect(me.json()).resolves.toMatchObject({
      role: 'editor',
      email: 'editor@example.test',
    })
  })

  it('makes the configured initial administrator an admin on first login', async () => {
    const { app } = createTestApp({ initialAdminEmail: 'boss@example.test' })
    const callback = await login(app, 'boss@example.test')
    expect(callback.status).toBe(302)
    const me = await app.request('/auth/me', {
      headers: { cookie: sessionCookie(callback) },
    })
    await expect(me.json()).resolves.toMatchObject({ role: 'admin' })
  })

  it('revokes sessions immediately when a user is disabled', async () => {
    const { app, users } = createTestApp()
    await app.request('/users/invitations', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ email: 'editor@example.test', role: 'editor' }),
    })
    const callback = await login(app, 'editor@example.test')
    const cookie = sessionCookie(callback)
    const userId = users.stored[0]?.id ?? ''
    const disable = await app.request(`/users/${userId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ disabled: true }),
    })
    expect(disable.status).toBe(200)
    const me = await app.request('/auth/me', { headers: { cookie } })
    expect(me.status).toBe(401)
    expect(users.sessions.size).toBe(0)
  })

  it('expires sessions after 24 hours without use and audits logins', async () => {
    const { app, users, auditEntries } = createTestApp()
    const uninvited = await login(app, 'stranger@example.test')
    expect(uninvited.status).toBe(403)
    await app.request('/users/invitations', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ email: 'editor@example.test', role: 'editor' }),
    })
    const callback = await login(app, 'editor@example.test')
    const cookie = sessionCookie(callback)
    expect(auditEntries).toContainEqual({ action: 'auth.login', outcome: 'failure' })
    expect(auditEntries).toContainEqual({ action: 'auth.login', outcome: 'success' })
    expect(auditEntries).toContainEqual({ action: 'user.invite', outcome: 'success' })
    for (const session of users.sessions.values()) {
      session.lastSeenAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()
    }
    const me = await app.request('/auth/me', { headers: { cookie } })
    expect(me.status).toBe(401)
  })

  it('protects the last administrator from demotion and disabling', async () => {
    const { app, users } = createTestApp({ initialAdminEmail: 'boss@example.test' })
    await login(app, 'boss@example.test')
    const adminId = users.stored[0]?.id ?? ''
    for (const patch of [{ role: 'editor' }, { disabled: true }]) {
      const res = await app.request(`/users/${adminId}`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify(patch),
      })
      expect(res.status).toBe(409)
    }
  })

  it('keeps user management administrator-only', async () => {
    const { app } = createTestApp()
    await app.request('/users/invitations', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ email: 'editor@example.test', role: 'editor' }),
    })
    const callback = await login(app, 'editor@example.test')
    const cookie = sessionCookie(callback)
    const list = await app.request('/users', { headers: { cookie } })
    expect(list.status).toBe(403)
    const anonymous = await app.request('/users')
    expect(anonymous.status).toBe(401)
  })
})

describe('editor scope and definition authorization', () => {
  it('limits editors to their own records when the scope is own', async () => {
    const { app } = createTestApp()
    for (const email of ['a@example.test', 'b@example.test']) {
      await app.request('/users/invitations', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ email, role: 'editor' }),
      })
    }
    const cookieA = sessionCookie(await login(app, 'a@example.test'))
    const cookieB = sessionCookie(await login(app, 'b@example.test'))
    const created = await app.request('/records', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ values: { name: '店A' } }),
    })
    expect(created.status).toBe(201)
    const record = (await created.json()) as { id: string }

    const otherRead = await app.request(`/records/${record.id}`, {
      headers: { cookie: cookieB },
    })
    expect(otherRead.status).toBe(403)
    const otherDelete = await app.request(`/records/${record.id}/delete`, {
      method: 'POST',
      headers: { cookie: cookieB },
    })
    expect(otherDelete.status).toBe(403)
    const ownList = await app.request('/records', { headers: { cookie: cookieB } })
    await expect(ownList.json()).resolves.toMatchObject({ records: [], total: 0 })
    const definitionPut = await app.request('/definition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ expectedVersion: 1, document: defaultDefinitionDocument() }),
    })
    expect(definitionPut.status).toBe(403)
  })

  it('hides non-viewer fields and permission settings from anonymous definition reads', async () => {
    const { app } = createTestApp()
    const anonymous = await app.request('/definition')
    expect(anonymous.status).toBe(200)
    const body = (await anonymous.json()) as {
      document: {
        permissions?: unknown
        operations?: unknown
        recordTypes: { parent: { fields: { id: string }[] } }
      }
    }
    expect(body.document.permissions).toBeUndefined()
    expect(body.document.operations).toBeUndefined()
    expect(body.document.recordTypes.parent.fields.map((field) => field.id)).toEqual(['name'])

    const admin = await app.request('/definition', { headers: adminHeaders })
    const adminBody = (await admin.json()) as {
      document: { permissions: { editorScope: string } }
    }
    expect(adminBody.document.permissions.editorScope).toBe('own')
  })
})
