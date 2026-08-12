import { beforeEach, expect, it, vi } from 'vitest'

const MODULE_PATH =
  '../../../../app/src/Features/CeOrganizations/CeOrganizationAuthorization.mjs'

beforeEach(() => vi.resetModules())

it('rejects a user without an organization management role', async function () {
  vi.doMock(
    '../../../../app/src/Features/Authorization/AuthorizationManager.mjs',
    () => ({
      default: { promises: { isUserSiteAdmin: vi.fn(async () => false) } },
    })
  )
  vi.doMock(
    '../../../../app/src/Features/Authentication/SessionManager.mjs',
    () => ({ default: { getLoggedInUserId: () => 'user-id' } })
  )
  vi.doMock('../../../../app/src/models/CeGroup.mjs', () => ({ CeGroup: {} }))
  vi.doMock('../../../../app/src/models/CeMembership.mjs', () => ({
    CeMembership: {
      findOne: vi.fn(() => ({ lean: async () => null })),
    },
  }))

  const Authorization = (await import(MODULE_PATH)).default
  const next = vi.fn()
  await Authorization.ensureCanManageOrganization(
    {
      params: { organizationId: 'organization-id' },
      body: {},
      session: {},
    },
    {},
    next
  )

  expect(next).toHaveBeenCalledOnce()
  expect(next.mock.calls[0][0].name).toBe('ForbiddenError')
})