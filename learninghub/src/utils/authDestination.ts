// AuthPage and PublicRoute can both navigate during the same login. They must
// agree on the destination, including the query that identifies a saved result.
export function authDestination(state: unknown) {
  const from = (state as { from?: { pathname?: unknown; search?: unknown } } | null)?.from
  const path = from?.pathname
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    /[?#]/.test(path) ||
    /^\/(?:auth|forgot-password)?\/?$/i.test(path)
  )
    return '/dashboard'
  const search = from?.search
  return {
    pathname: path,
    search: typeof search === 'string' && search.startsWith('?') ? search : '',
  }
}
