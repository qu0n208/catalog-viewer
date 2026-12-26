// Viewer paths rendered by SSR, mirrored from viewerRoute in
// src/entry-server.tsx. serve-web needs this without loading the SSR
// bundle, so that an SSR load failure on a viewer path can be answered
// with 500 instead of silently falling back to the SPA (which would
// turn draft/unpublished detail URLs into 200 and break the 404 rule).
// Keep in sync with viewerRoute; viewer-path.test.ts pins both sides.
export function isViewerPath(pathname) {
  const bare =
    pathname === '/en'
      ? '/'
      : pathname.startsWith('/en/')
        ? pathname.slice('/en'.length)
        : pathname
  return bare === '/' || /^\/records\/[^/]+$/.test(bare)
}
