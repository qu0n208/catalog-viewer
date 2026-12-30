// SEO helpers for serve-web: canonical/OGP/noindex meta tags, the
// sitemap and robots.txt. Kept dependency-free and separate from the
// server so the exact output is unit-tested (src/security/seo.test.ts).

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/**
 * Public origin for absolute canonical/OGP/sitemap URLs. An explicit
 * PUBLIC_ORIGIN (deploy-time configuration) wins; otherwise the
 * request Host is used, with the scheme from x-forwarded-proto when a
 * proxy sets it. A malformed Host never reaches the output.
 */
export function resolveOrigin(publicOrigin, headers) {
  if (publicOrigin) {
    try {
      return new URL(publicOrigin).origin
    } catch {
      // fall through to the request host
    }
  }
  const host = headers.host ?? ''
  const safeHost = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host) ? host : 'localhost'
  const forwarded = String(headers['x-forwarded-proto'] ?? '').split(',')[0]?.trim()
  const proto = forwarded === 'https' || forwarded === 'http' ? forwarded : 'http'
  return `${proto}://${safeHost}`
}

/** Meta tags injected next to <title> for a viewer SSR result. */
export function buildMetaTags(result, origin) {
  const canonical = `${origin}${result.canonicalPath}`
  const tags = [
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:title" content="${escapeHtml(result.title)}" />`,
    `<meta property="og:type" content="${escapeHtml(result.ogType)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
  ]
  if (result.description) {
    tags.push(
      `<meta property="og:description" content="${escapeHtml(result.description)}" />`,
    )
  }
  if (result.ogImagePath) {
    tags.push(
      `<meta property="og:image" content="${escapeHtml(`${origin}${result.ogImagePath}`)}" />`,
      '<meta name="twitter:card" content="summary_large_image" />',
    )
  } else {
    // No record image and no site default image: omit og:image.
    tags.push('<meta name="twitter:card" content="summary" />')
  }
  if (result.noindex) {
    tags.push('<meta name="robots" content="noindex, nofollow" />')
  }
  return tags.join('')
}

/**
 * Sitemap XML. With search inflow off the urlset is empty (the whole
 * site is excluded); otherwise the list page and every published
 * record detail are listed.
 */
export function buildSitemapXml(origin, sitemap) {
  const urls = []
  if (sitemap.searchInflow) {
    urls.push({ loc: `${origin}/` })
    for (const entry of sitemap.entries) {
      const lastmod = /^\d{4}-\d{2}-\d{2}/.test(entry.updatedAt)
        ? entry.updatedAt.slice(0, 10)
        : null
      urls.push({
        loc: `${origin}/records/${encodeURIComponent(entry.id)}`,
        ...(lastmod ? { lastmod } : {}),
      })
    }
  }
  const body = urls
    .map(
      (url) =>
        `  <url><loc>${escapeHtml(url.loc)}</loc>${
          url.lastmod ? `<lastmod>${url.lastmod}</lastmod>` : ''
        }</url>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}${body ? '\n' : ''}</urlset>\n`
}

export function buildRobotsTxt(origin, searchInflow) {
  return searchInflow
    ? `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n'
}
