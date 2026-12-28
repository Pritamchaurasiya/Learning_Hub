import { getTestCreationRoles, DEFAULT_TEST_CREATION_ROLES } from '../../utils/testsAccess'

describe('getTestCreationRoles', () => {
  it('defaults to staff roles when unset or empty', () => {
    expect(getTestCreationRoles(undefined)).toEqual([...DEFAULT_TEST_CREATION_ROLES])
    expect(getTestCreationRoles('')).toEqual([...DEFAULT_TEST_CREATION_ROLES])
  })

  it('parses, trims, upper-cases and de-duplicates configured roles', () => {
    expect(getTestCreationRoles(' student , admin,ADMIN ')).toEqual(['STUDENT', 'ADMIN'])
  })

  it('ignores unknown roles and falls back to defaults if none are valid', () => {
    expect(getTestCreationRoles('root,hacker')).toEqual([...DEFAULT_TEST_CREATION_ROLES])
    expect(getTestCreationRoles('root,instructor')).toEqual(['INSTRUCTOR'])
  })
})
