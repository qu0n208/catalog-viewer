import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi'
import {
  LOGIN_STATE_TTL_MS,
  clearSessionCookie,
  cookieValue,
  randomToken,
  resolveActor,
  sessionCookie,
  sha256Hex,
  SESSION_COOKIE,
  type AuthConfig,
} from '../services/auth.js'
import { buildAuthorizationUrl, exchangeCode } from '../services/oidc.js'
import { recordAudit, type AuditRepository } from '../db/audit.js'
import {
  bindIdentity,
  createSession,
  inviteUser,
  listUsers,
  updateUser,
  type UserDependencies,
} from '../services/users.js'

const errorSchema = z.object({ message: z.string() }).openapi('AuthError')
const userSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    role: z.enum(['admin', 'editor']),
    status: z.enum(['invited', 'active', 'disabled']),
    inviteExpiresAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi('User')

const meRoute = createRoute({
  method: 'get',
  path: '/auth/me',
  responses: {
    200: {
      content: {
        'application/json': {
          schema: z.object({
            id: z.string(),
            role: z.enum(['admin', 'editor']),
            email: z.string().optional(),
          }),
        },
      },
      description: 'The signed-in actor',
    },
    401: { content: { 'application/json': { schema: errorSchema } }, description: 'Not signed in' },
  },
})

const logoutRoute = createRoute({
  method: 'post',
  path: '/auth/logout',
  responses: {
    200: {
      content: { 'application/json': { schema: z.object({ ok: z.boolean() }) } },
      description: 'Session revoked',
    },
  },
})

const listUsersRoute = createRoute({
  method: 'get',
  path: '/users',
  responses: {
    200: {
      content: { 'application/json': { schema: z.object({ users: z.array(userSchema) }) } },
      description: 'All users and invitations (administrator only)',
    },
    401: { content: { 'application/json': { schema: errorSchema } }, description: 'Authentication is required' },
    403: { content: { 'application/json': { schema: errorSchema } }, description: 'Administrator role is required' },
  },
})

const inviteRoute = createRoute({
  method: 'post',
  path: '/users/invitations',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({ email: z.email(), role: z.enum(['admin', 'editor']) }),
        },
      },
      required: true,
    },
  },
  responses: {
    201: { content: { 'application/json': { schema: userSchema } }, description: 'Invited' },
    401: { content: { 'application/json': { schema: errorSchema } }, description: 'Authentication is required' },
    403: { content: { 'application/json': { schema: errorSchema } }, description: 'Administrator role is required' },
    409: { content: { 'application/json': { schema: errorSchema } }, description: 'Invitation conflicts with the current user state' },
  },
})

const updateUserRoute = createRoute({
  method: 'patch',
  path: '/users/{id}',
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            role: z.enum(['admin', 'editor']).optional(),
            disabled: z.boolean().optional(),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: { content: { 'application/json': { schema: userSchema } }, description: 'Updated' },
    401: { content: { 'application/json': { schema: errorSchema } }, description: 'Authentication is required' },
    403: { content: { 'application/json': { schema: errorSchema } }, description: 'Administrator role is required' },
    404: { content: { 'application/json': { schema: errorSchema } }, description: 'User not found' },
    409: { content: { 'application/json': { schema: errorSchema } }, description: 'The last administrator is protected' },
  },
})

function publicUser(user: {
  id: string
  email: string
  role: 'admin' | 'editor'
  status: 'invited' | 'active' | 'disabled'
  inviteExpiresAt: string | null
  createdAt: string
  updatedAt: string
}) {
  const { id, email, role, status, inviteExpiresAt, createdAt, updatedAt } = user
  return { id, email, role, status, inviteExpiresAt, createdAt, updatedAt }
}

/** Only same-site paths may be used as the post-login destination. */
function safeReturnTo(value: string | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/admin/records'
  }
  return value
}

export function registerAuthRoutes(
  app: OpenAPIHono,
  deps: UserDependencies & { audit?: AuditRepository },
  auth: AuthConfig,
): void {
  const fetchFn = auth.fetchFn ?? fetch

  app.get('/auth/login', async (c) => {
    if (!auth.oidc) return c.json({ message: 'OIDC is not configured' }, 503)
    const state = randomToken()
    const nonce = randomToken()
    const codeVerifier = randomToken(48)
    await deps.users.createLoginState(await sha256Hex(state), {
      nonce,
      codeVerifier,
      returnTo: safeReturnTo(c.req.query('returnTo')),
      expiresAt: new Date(Date.now() + LOGIN_STATE_TTL_MS).toISOString(),
    })
    try {
      const url = await buildAuthorizationUrl(auth.oidc, fetchFn, state, nonce, codeVerifier)
      return c.redirect(url, 302)
    } catch {
      return c.json({ message: 'OIDC login could not be started' }, 502)
    }
  })

  app.get('/auth/callback', async (c) => {
    if (!auth.oidc) return c.json({ message: 'OIDC is not configured' }, 503)
    const code = c.req.query('code')
    const state = c.req.query('state')
    if (!code || !state) return c.json({ message: 'Missing code or state' }, 400)
    const loginState = await deps.users.consumeLoginState(await sha256Hex(state))
    if (!loginState || new Date(loginState.expiresAt).getTime() <= Date.now()) {
      return c.json({ message: 'Login state expired; start again' }, 400)
    }
    let identity
    try {
      identity = await exchangeCode(
        auth.oidc,
        fetchFn,
        code,
        loginState.codeVerifier,
        loginState.nonce,
      )
    } catch {
      await recordAudit(deps, {
        actorId: null,
        action: 'auth.login',
        targetType: 'user',
        targetId: null,
        outcome: 'failure',
      })
      return c.json({ message: 'OIDC login failed' }, 401)
    }
    const user = await bindIdentity(deps, auth, identity)
    if (!user) {
      await recordAudit(deps, {
        actorId: null,
        action: 'auth.login',
        targetType: 'user',
        targetId: null,
        outcome: 'failure',
      })
      return c.json({ message: 'This account has not been invited' }, 403)
    }
    const token = await createSession(deps, user.id)
    await recordAudit(deps, {
      actorId: user.id,
      action: 'auth.login',
      targetType: 'user',
      targetId: user.id,
      outcome: 'success',
    })
    c.header('Set-Cookie', sessionCookie(token, auth))
    return c.redirect(safeReturnTo(loginState.returnTo), 302)
  })

  app.openapi(meRoute, async (c) => {
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    if (!actor) return c.json({ message: 'Not signed in' }, 401)
    return c.json(actor, 200)
  })

  app.openapi(logoutRoute, async (c) => {
    const token = cookieValue(c.req.raw.headers, SESSION_COOKIE)
    if (token) await deps.users.deleteSession(await sha256Hex(token))
    c.header('Set-Cookie', clearSessionCookie(auth))
    return c.json({ ok: true }, 200)
  })

  app.openapi(listUsersRoute, async (c) => {
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const result = await listUsers(deps, actor)
    if (result.kind === 'unauthenticated')
      return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden')
      return c.json({ message: 'Administrator role is required' }, 403)
    return c.json({ users: result.users.map(publicUser) }, 200)
  })

  app.openapi(inviteRoute, async (c) => {
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const { email, role } = c.req.valid('json')
    const result = await inviteUser(deps, actor, email, role)
    if (result.kind === 'unauthenticated')
      return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden')
      return c.json({ message: 'Administrator role is required' }, 403)
    if (result.kind === 'conflict') return c.json({ message: result.message }, 409)
    if (result.kind !== 'ok') return c.json({ message: 'User not found' }, 409)
    await recordAudit(deps, {
      actorId: actor?.id ?? null,
      action: 'user.invite',
      targetType: 'user',
      targetId: result.user.id,
      outcome: 'success',
    })
    return c.json(publicUser(result.user), 201)
  })

  app.openapi(updateUserRoute, async (c) => {
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const { id } = c.req.valid('param')
    const patch = c.req.valid('json')
    const result = await updateUser(deps, actor, id, patch)
    if (result.kind === 'unauthenticated')
      return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden')
      return c.json({ message: 'Administrator role is required' }, 403)
    if (result.kind === 'not_found') return c.json({ message: 'User not found' }, 404)
    if (result.kind === 'conflict') return c.json({ message: result.message }, 409)
    await recordAudit(deps, {
      actorId: actor?.id ?? null,
      action: patch.disabled === true ? 'user.disable' : 'user.update',
      targetType: 'user',
      targetId: result.user.id,
      outcome: 'success',
    })
    return c.json(publicUser(result.user), 200)
  })
}
