import { describe, expect, it } from 'vitest'

import { isImageKey } from './schema'

describe('isImageKey', () => {
  it('accepts generated image keys', () => {
    expect(isImageKey('img-00000000-0000-0000-0000-000000000000.jpg')).toBe(true)
    expect(isImageKey('img-123e4567-e89b-12d3-a456-426614174000.webp')).toBe(true)
  })

  it('rejects anything else, including URL payloads', () => {
    expect(isImageKey('javascript:alert(1)')).toBe(false)
    expect(isImageKey('../secret')).toBe(false)
    expect(isImageKey('img-00000000-0000-0000-0000-000000000000.svg')).toBe(false)
    expect(isImageKey('')).toBe(false)
  })
})
