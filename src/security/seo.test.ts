import { describe, expect, it } from 'vitest'

import { buildMetaTags, buildRobotsTxt, buildSitemapXml, resolveOrigin } from '../../scripts/seo.mjs'

const origin = 'https://example.com'

describe('resolveOrigin', () => {
  it('prefers the configured public origin', () => {
    expect(resolveOrigin('https://site.example/path', { host: 'evil.example' })).toBe(
      'https://site.example',
    )
  })

  it('derives from Host and forwarded proto, rejecting malformed hosts', () => {
    expect(
      resolveOrigin(undefined, { host: 'example.com:8443', 'x-forwarded-proto': 'https' }),
    ).toBe('https://example.com:8443')
    expect(resolveOrigin('', { host: 'example.com"><script>' })).toBe('http://localhost')
    expect(resolveOrigin(undefined, { host: 'example.com', 'x-forwarded-proto': 'gopher' })).toBe(
      'http://example.com',
    )
  })
})

describe('buildMetaTags', () => {
  it('emits canonical and OGP with image', () => {
    const tags = buildMetaTags(
      {
        title: '店A | サイト',
        description: '説明',
        canonicalPath: '/records/abc',
        noindex: false,
        ogType: 'article',
        ogImagePath: '/api/images/key-1',
      },
      origin,
    )
    expect(tags).toContain('<link rel="canonical" href="https://example.com/records/abc" />')
    expect(tags).toContain('property="og:image" content="https://example.com/api/images/key-1"')
    expect(tags).toContain('summary_large_image')
    expect(tags).not.toContain('noindex')
  })

  it('omits og:image without an image and adds noindex when inflow is off', () => {
    const tags = buildMetaTags(
      {
        title: 'サイト',
        description: '',
        canonicalPath: '/',
        noindex: true,
        ogType: 'website',
      },
      origin,
    )
    expect(tags).not.toContain('og:image')
    expect(tags).toContain('<meta name="robots" content="noindex, nofollow" />')
  })

  it('escapes record text in attributes', () => {
    const tags = buildMetaTags(
      {
        title: '"><script>alert(1)</script>',
        description: '',
        canonicalPath: '/',
        noindex: false,
        ogType: 'website',
      },
      origin,
    )
    expect(tags).not.toContain('<script>')
    expect(tags).toContain('&quot;&gt;&lt;script&gt;')
  })
})

describe('sitemap and robots', () => {
  const sitemap = {
    searchInflow: true,
    entries: [{ id: 'abc', updatedAt: '2026-12-20T00:00:00.000Z' }],
  }

  it('lists the top page and published records with lastmod', () => {
    const xml = buildSitemapXml(origin, sitemap)
    expect(xml).toContain('<loc>https://example.com/</loc>')
    expect(xml).toContain(
      '<loc>https://example.com/records/abc</loc><lastmod>2026-12-20</lastmod>',
    )
    expect(buildRobotsTxt(origin, true)).toContain('Sitemap: https://example.com/sitemap.xml')
  })

  it('excludes everything when search inflow is off', () => {
    const xml = buildSitemapXml(origin, { ...sitemap, searchInflow: false })
    expect(xml).not.toContain('<url>')
    expect(buildRobotsTxt(origin, false)).toContain('Disallow: /')
  })
})
