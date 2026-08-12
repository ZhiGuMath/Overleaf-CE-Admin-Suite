import { beforeEach, describe, expect, it, vi } from 'vitest'

const MODULE_PATH = '../../../../app/src/Features/CePlans/CePolicyResolver.mjs'

describe('CePolicyResolver', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.plans = {
      default: { quotas: { projectsPerUser: 2, uploadBytes: 100 } },
      organization: { quotas: { projectsPerUser: 5 } },
      user: { quotas: { projectsPerUser: 8 } },
    }
    ctx.assignments = {
      organization: { planId: 'organization-plan' },
      user: { planId: 'user-plan' },
    }
    ctx.overrides = {
      organization: [{ quotas: { uploadBytes: 200 } }],
      user: [{ quotas: { projectsPerUser: 9 } }],
    }
    ctx.projectCount = 0
    ctx.inviteCount = 0

    vi.doMock('@overleaf/settings', () => ({
      default: {
        maxUploadSize: 50,
        defaultFeatures: { compileTimeout: 10 },
      },
    }))
    vi.doMock('../../../../app/src/models/CeMembership.mjs', () => ({
      CeMembership: {
        findOne: vi.fn(() => ({
          sort: () => ({ lean: async () => ({ organizationId: 'org-id' }) }),
        })),
      },
    }))
    vi.doMock('../../../../app/src/models/CePlan.mjs', () => ({
      CePlan: {
        findOne: vi.fn(query => ({
          lean: async () => {
            if (query.isDefault) return ctx.plans.default
            if (query._id === 'organization-plan') return ctx.plans.organization
            if (query._id === 'user-plan') return ctx.plans.user
            return null
          },
        })),
      },
    }))
    vi.doMock('../../../../app/src/models/CePlanAssignment.mjs', () => ({
      CePlanAssignment: {
        findOne: vi.fn(query => ({
          lean: async () => ctx.assignments[query.subjectType],
        })),
      },
    }))
    vi.doMock('../../../../app/src/models/CeQuotaOverride.mjs', () => ({
      CeQuotaOverride: {
        find: vi.fn(query => ({
          sort: () => ({
            lean: async () => ctx.overrides[query.subjectType],
          }),
        })),
      },
    }))
    vi.doMock('../../../../app/src/models/Project.mjs', () => ({
      Project: {
        countDocuments: vi.fn(async () => ctx.projectCount),
        findById: vi.fn(),
      },
    }))
    vi.doMock('../../../../app/src/models/ProjectInvite.mjs', () => ({
      ProjectInvite: {
        countDocuments: vi.fn(async () => ctx.inviteCount),
      },
    }))
    vi.doMock('../../../../app/src/infrastructure/mongodb.mjs', () => ({
      db: { users: { countDocuments: vi.fn(async () => 0) } },
    }))

    ctx.Resolver = (await import(MODULE_PATH)).default
  })

  it('applies user overrides after organization and plan values', async function (ctx) {
    const policy = await ctx.Resolver.promises.getEffectivePolicy('user-id')
    expect(policy.quotas.projectsPerUser).toBe(9)
    expect(policy.quotas.uploadBytes).toBe(200)
  })

  it('returns a clear project quota error', async function (ctx) {
    ctx.projectCount = 9
    let message
    try {
      await ctx.Resolver.promises.assertCanCreateProject('user-id')
    } catch (error) {
      message = error.message
    }
    expect(message).toBe('Project limit reached (9)')
  })

  it('returns a clear upload quota error', async function (ctx) {
    let message
    try {
      await ctx.Resolver.promises.assertCanUpload('user-id', 201)
    } catch (error) {
      message = error.message
    }
    expect(message).toBe('Upload exceeds the 200 byte limit')
  })

  it('counts active invites toward the collaborator quota', async function (ctx) {
    ctx.plans.user.quotas.collaboratorsPerProject = 1
    ctx.inviteCount = 1
    const { Project } = await import('../../../../app/src/models/Project.mjs')
    Project.findById.mockReturnValue({
      lean: async () => ({
        owner_ref: 'project-owner-id',
        collaberator_refs: [],
        reviewer_refs: [],
        readOnly_refs: [],
      }),
    })

    let message
    try {
      await ctx.Resolver.promises.assertCanAddCollaborator(
        'project-id',
        'user-id'
      )
    } catch (error) {
      message = error.message
    }
    expect(message).toBe('Collaborator limit reached (1)')
  })
})