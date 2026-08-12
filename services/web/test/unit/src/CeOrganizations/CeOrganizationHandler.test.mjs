import { beforeEach, describe, expect, it, vi } from 'vitest'
import mongodb from 'mongodb-legacy'

const { ObjectId } = mongodb
const MODULE_PATH =
  '../../../../app/src/Features/CeOrganizations/CeOrganizationHandler.mjs'

describe('CeOrganizationHandler', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.ownerId = new ObjectId()
    ctx.organizationId = new ObjectId()
    ctx.groupId = new ObjectId()
    ctx.membershipId = new ObjectId()
    ctx.auditLog = { initiatorId: new ObjectId(), ipAddress: '127.0.0.1' }
    ctx.createOrganization = vi.fn(async attributes => ({
      _id: ctx.organizationId,
      ...attributes,
    }))
    ctx.createMembership = vi.fn(async attributes => ({
      _id: ctx.membershipId,
      ...attributes,
    }))
    ctx.findOneAndUpdateMembership = vi.fn(async attributes => ({
      _id: ctx.membershipId,
      ...attributes,
    }))
    ctx.syncMembership = vi.fn()
    ctx.createAudit = vi.fn()

    vi.doMock('../../../../app/src/models/CeOrganization.mjs', () => ({
      CeOrganization: {
        create: ctx.createOrganization,
        findById: vi.fn(() => ({
          lean: async () => ({ _id: ctx.organizationId }),
        })),
      },
    }))
    vi.doMock('../../../../app/src/models/CeInstitution.mjs', () => ({
      CeInstitution: {},
    }))
    vi.doMock('../../../../app/src/models/CeGroup.mjs', () => ({
      CeGroup: {
        findById: vi.fn(() => ({
          lean: async () => ({
            _id: ctx.groupId,
            organizationId: ctx.organizationId,
          }),
        })),
      },
    }))
    vi.doMock('../../../../app/src/models/CeMembership.mjs', () => ({
      CeMembership: {
        create: ctx.createMembership,
        findOneAndUpdate: ctx.findOneAndUpdateMembership,
      },
    }))
    vi.doMock('../../../../app/src/models/CeGroupProject.mjs', () => ({
      CeGroupProject: {},
    }))
    vi.doMock('../../../../app/src/models/CeAuditLogEntry.mjs', () => ({
      CeAuditLogEntry: { create: ctx.createAudit },
    }))
    vi.doMock(
      '../../../../app/src/Features/CeOrganizations/CeGroupProjectAccessSync.mjs',
      () => ({
        default: { promises: { syncMembership: ctx.syncMembership } },
      })
    )
    vi.doMock('../../../../app/src/Features/User/UserGetter.mjs', () => ({
      default: {
        promises: {
          getUser: vi.fn(async () => ({ _id: ctx.ownerId })),
          getUserByAnyEmail: vi.fn(async () => ({
            _id: ctx.ownerId,
            email: 'member@example.com',
          })),
        },
      },
    }))
    vi.doMock('../../../../app/src/Features/Project/ProjectGetter.mjs', () => ({
      default: { promises: {} },
    }))

    ctx.Handler = (await import(MODULE_PATH)).default
  })

  it('creates an organization owner membership', async function (ctx) {
    await ctx.Handler.promises.createOrganization(
      { name: 'Research', slug: 'research', ownerId: ctx.ownerId },
      ctx.auditLog
    )

    expect(ctx.createMembership).toHaveBeenCalledWith({
      organizationId: ctx.organizationId,
      userId: ctx.ownerId,
      role: 'organizationOwner',
    })
    expect(ctx.createAudit).toHaveBeenCalledOnce()
  })

  it('adds a group member and synchronizes project access', async function (ctx) {
    await ctx.Handler.promises.addMember(
      {
        organizationId: ctx.organizationId,
        groupId: ctx.groupId,
        email: 'member@example.com',
        role: 'member',
      },
      ctx.auditLog
    )

    expect(ctx.findOneAndUpdateMembership).toHaveBeenCalledOnce()
    expect(ctx.syncMembership).toHaveBeenCalledWith({
      membershipId: ctx.membershipId,
      initiatorId: ctx.auditLog.initiatorId,
    })
  })
})