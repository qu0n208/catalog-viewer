import { describe, expect, it } from 'vitest'
import { parseEnv } from './config.js'

const valid = {
  DATABASE_URL: 'postgres://catalog:secret@db:5432/catalog',
  S3_ENDPOINT: 'http://storage:8333',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'catalog',
  S3_ACCESS_KEY_ID: 'access',
  S3_SECRET_ACCESS_KEY: 'secret',
}

describe('parseEnv', () => {
  it('accepts a complete environment and applies defaults', () => {
    const config = parseEnv(valid)
    expect(config.API_HOST).toBe('0.0.0.0')
    expect(config.API_PORT).toBe(3000)
    expect(config.DEV_ADMIN_ENABLED).toBe(false)
  })

  it('rejects the development administrator in production', () => {
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: 'production', DEV_ADMIN_ENABLED: 'true' }),
    ).toThrow(/DEV_ADMIN_ENABLED/)
    expect(
      parseEnv({ ...valid, NODE_ENV: 'development', DEV_ADMIN_ENABLED: 'true' })
        .DEV_ADMIN_ENABLED,
    ).toBe(true)
  })

  it('requires OIDC settings all-or-none and treats empty as unset', () => {
    expect(parseEnv({ ...valid, OIDC_ISSUER_URL: '' }).OIDC_ISSUER_URL).toBeUndefined()
    expect(() =>
      parseEnv({ ...valid, OIDC_ISSUER_URL: 'https://idp.example.test' }),
    ).toThrow(/OIDC_CLIENT_ID/)
    expect(
      parseEnv({
        ...valid,
        OIDC_ISSUER_URL: 'https://idp.example.test',
        OIDC_CLIENT_ID: 'client',
        OIDC_REDIRECT_URI: 'https://example.test/api/auth/callback',
        INITIAL_ADMIN_EMAIL: 'boss@example.test',
      }).INITIAL_ADMIN_EMAIL,
    ).toBe('boss@example.test')
  })

  it('fails with the names of missing variables', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/)
    expect(() => parseEnv({})).toThrow(/S3_SECRET_ACCESS_KEY/)
  })

  it('does not leak provided values in the error', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: 'not-a-url-secret' })).toThrow(
      /DATABASE_URL/,
    )
    try {
      parseEnv({ ...valid, DATABASE_URL: 'not-a-url-secret' })
    } catch (error) {
      expect(String(error)).not.toContain('not-a-url-secret')
    }
  })
})
