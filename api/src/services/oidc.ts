import { randomToken, sha256Hex, type OidcConfig } from './auth.js'

/**
 * Generic OIDC authorization-code flow with PKCE, using only platform
 * APIs (fetch + WebCrypto) so no vendor SDK or extra dependency is
 * needed and the IdP is swapped by environment variables alone.
 * ID tokens are verified against the issuer JWKS (RS256).
 */
export interface OidcIdentity {
  subject: string
  email: string
}

interface Discovery {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

async function discover(config: OidcConfig, fetchFn: typeof fetch): Promise<Discovery> {
  const issuer = config.issuerUrl.replace(/\/$/, '')
  const response = await fetchFn(`${issuer}/.well-known/openid-configuration`)
  if (!response.ok) throw new Error('OIDC discovery failed')
  const document = (await response.json()) as Discovery
  if (document.issuer.replace(/\/$/, '') !== issuer) {
    throw new Error('OIDC issuer mismatch')
  }
  return document
}

export async function buildAuthorizationUrl(
  config: OidcConfig,
  fetchFn: typeof fetch,
  state: string,
  nonce: string,
  codeVerifier: string,
): Promise<string> {
  const discovery = await discover(config, fetchFn)
  const challenge = Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier)),
  ).toString('base64url')
  const url = new URL(discovery.authorization_endpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('scope', 'openid email')
  url.searchParams.set('state', state)
  url.searchParams.set('nonce', nonce)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  return url.toString()
}

function decodeJson(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >
}

async function verifyIdToken(
  config: OidcConfig,
  fetchFn: typeof fetch,
  discovery: Discovery,
  idToken: string,
  nonce: string,
): Promise<OidcIdentity> {
  const [headerSegment, payloadSegment, signatureSegment] = idToken.split('.')
  if (!headerSegment || !payloadSegment || !signatureSegment) {
    throw new Error('malformed ID token')
  }
  const header = decodeJson(headerSegment)
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new Error('unsupported ID token algorithm')
  }
  const jwksResponse = await fetchFn(discovery.jwks_uri)
  if (!jwksResponse.ok) throw new Error('JWKS fetch failed')
  const jwks = (await jwksResponse.json()) as { keys: Record<string, unknown>[] }
  const jwk = jwks.keys.find(
    (key) => (key as { kid?: string }).kid === header.kid,
  )
  if (!jwk) throw new Error('signing key not found')
  // Node's WebCrypto types omit the JWK overload; the runtime supports it.
  const subtle = crypto.subtle as unknown as {
    importKey: (
      format: 'jwk',
      keyData: Record<string, unknown>,
      algorithm: { name: string; hash: string },
      extractable: boolean,
      usages: string[],
    ) => Promise<CryptoKey>
  }
  const key = await subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    Buffer.from(signatureSegment, 'base64url'),
    new TextEncoder().encode(`${headerSegment}.${payloadSegment}`),
  )
  if (!valid) throw new Error('ID token signature is invalid')
  const claims = decodeJson(payloadSegment)
  const nowSeconds = Math.floor(Date.now() / 1000)
  if (claims.iss !== discovery.issuer) throw new Error('ID token issuer mismatch')
  const audience = claims.aud
  if (audience !== config.clientId && !(Array.isArray(audience) && audience.includes(config.clientId))) {
    throw new Error('ID token audience mismatch')
  }
  if (typeof claims.exp !== 'number' || claims.exp <= nowSeconds) {
    throw new Error('ID token expired')
  }
  if (claims.nonce !== nonce) throw new Error('ID token nonce mismatch')
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('ID token has no subject')
  if (typeof claims.email !== 'string' || !claims.email) {
    throw new Error('ID token has no email claim')
  }
  if (claims.email_verified === false) throw new Error('email is not verified')
  return { subject: claims.sub, email: claims.email.toLowerCase() }
}

export async function exchangeCode(
  config: OidcConfig,
  fetchFn: typeof fetch,
  code: string,
  codeVerifier: string,
  nonce: string,
): Promise<OidcIdentity> {
  const discovery = await discover(config, fetchFn)
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    code_verifier: codeVerifier,
  })
  if (config.clientSecret) body.set('client_secret', config.clientSecret)
  const response = await fetchFn(discovery.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!response.ok) throw new Error('OIDC token exchange failed')
  const tokens = (await response.json()) as { id_token?: string }
  if (!tokens.id_token) throw new Error('OIDC response has no ID token')
  return verifyIdToken(config, fetchFn, discovery, tokens.id_token, nonce)
}

export { randomToken, sha256Hex }
