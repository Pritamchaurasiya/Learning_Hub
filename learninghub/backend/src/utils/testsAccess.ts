/**
 * Roles allowed to create (and publish) tests via POST /tests.
 *
 * Defaults to staff roles, matching the question-bank import routes. Operators can widen
 * or narrow this without a code change via TEST_CREATION_ROLES (comma separated), e.g.
 * `TEST_CREATION_ROLES=STUDENT,INSTRUCTOR,ADMIN,SUPERADMIN` to re-open creation to everyone.
 */
export const DEFAULT_TEST_CREATION_ROLES = ['INSTRUCTOR', 'ADMIN', 'SUPERADMIN'] as const

const VALID_ROLES = new Set(['STUDENT', 'INSTRUCTOR', 'ADMIN', 'SUPERADMIN'])

export function getTestCreationRoles(
  raw: string | undefined = process.env.TEST_CREATION_ROLES
): string[] {
  const parsed = (raw ?? '')
    .split(',')
    .map(r => r.trim().toUpperCase())
    .filter(r => VALID_ROLES.has(r))

  // An empty or fully invalid value must never lock everyone out or silently open the route.
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [...DEFAULT_TEST_CREATION_ROLES]
}
