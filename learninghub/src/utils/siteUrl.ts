const DEFAULT_SITE_ORIGIN = 'https://learninghub-385.pages.dev'
const PRODUCTION_PAGES_HOST = 'learninghub-385.pages.dev'

/** Keep preview URLs out of canonical metadata; use custom domains when they serve production. */
export function getSiteOrigin(): string {
  if (typeof window === 'undefined' || !window.location.origin) return DEFAULT_SITE_ORIGIN

  const hostname = window.location.hostname
  if (hostname === PRODUCTION_PAGES_HOST || hostname.endsWith(`.${PRODUCTION_PAGES_HOST}`)) {
    return DEFAULT_SITE_ORIGIN
  }

  return window.location.origin
}
