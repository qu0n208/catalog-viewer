export function escapeHtml(value: unknown): string
export function resolveOrigin(
  publicOrigin: string | undefined,
  headers: Record<string, string | string[] | undefined>,
): string
export function buildMetaTags(
  result: {
    title: string
    description: string
    canonicalPath: string
    noindex: boolean
    ogType: string
    ogImagePath?: string
  },
  origin: string,
): string
export function buildSitemapXml(
  origin: string,
  sitemap: { searchInflow: boolean; entries: { id: string; updatedAt: string }[] },
): string
export function buildRobotsTxt(origin: string, searchInflow: boolean): string
