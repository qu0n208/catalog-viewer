// Resolves the upstream URL for the same-origin /api proxy.
//
// The upstream origin is fixed by configuration and never derived from
// request input. The request path is applied by assigning pathname and
// search on a clone of the upstream URL instead of string concatenation,
// so a path like //other-host/... cannot be reinterpreted as a
// protocol-relative URL pointing at another host. The origin is verified
// again before returning; a mismatch returns null and must not be fetched.
export function resolveProxyTarget(pathname, search, upstream) {
  const upstreamUrl = new URL(upstream)
  let rest = pathname.replace(/^\/api/, '').replace(/\\/g, '/')
  rest = `/${rest.replace(/^\/+/, '')}`
  const target = new URL(upstreamUrl.href)
  target.pathname = rest
  target.search = search
  target.hash = ''
  if (target.origin !== upstreamUrl.origin) {
    return null
  }
  return target
}
