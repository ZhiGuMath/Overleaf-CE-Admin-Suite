import { beforeEach, describe, expect, it, vi } from 'vitest'
import mongodb from 'mongodb-legacy'

const { ObjectId } = mongodb
const MODULE_PATH =
  '../../../../app/src/Features/CeOrganizations/CeGroupProjectAccessSync.mjs'

describe('CeGroupProjectAccessSync', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.userId = new ObjectId()
    ctx.projectId = new ObjectId()
    ctx.groupA = new ObjectId()
    ctx.groupB = new ObjectId()
    ctx.initiatorId = new ObjectId()
    ctx.project = {
      _id: ctx.projectId,
      owner_ref: new ObjectId(),
      collaberator_refs: [],
      reviewer_refs: [],
      readOnly_refs: [],
    }
    ctx.memberships = [
      { groupId: ctx.groupA },
      { groupId: ctx.groupB },
    ]
    ctx.bindings = [
      { groupId: ctx.groupA, privilegeLevel: 'readOnly' },
      { groupId: ctx.groupB, privilegeLevel: 'readAndWrite' },
    ]
    ctx.grant = null
    ctx.savedGrant = null
    ctx.addUserIdToProject = vi.fn()
    ctx.removeUserFromProject = vi.fn()
    ctx.setCollaboratorPrivilegeLevel = vi.fn()
    ctx.deleteOne = vi.fn()

    class Grant {
      constructor(attributes) {
        Object.assign(this, attributes, { _id: new ObjectId() })
      }

      async save() {
        ctx.savedGrant = this
      }

      static async findOne() {
        return ctx.grant
      }

      static async deleteOne(query) {
        return await ctx.deleteOne(query)
      }
    }

    vi.doMock(
      '../../../../app/src/Features/Collaborators/CollaboratorsHandler.mjs',
      () => ({
        default: {
          promises: {
            addUserIdToProject: ctx.addUserIdToProject,
            removeUserFromProject: ctx.removeUserFromProject,
            setCollaboratorPrivilegeLevel: ctx.setCollaboratorPrivilegeLevel,
          },
        },
      })
    )
    vi.doMock('../../../../app/src/models/Project.mjs', () => ({
      Project: {
        findById: vi.fn(() => ({ lean: async () => ctx.project })),
      },
    }))
    vi.doMock('../../../../app/src/models/CeMembership.mjs', () => ({
      CeMembership: {
        find: vi.fn(() => ({ lean: async () => ctx.memberships })),
      },
    }))
    vi.doMock('../../../../app/src/models/CeGroupProject.mjs', () => ({
      CeGroupProject: {
        find: vi.fn(() => ({ lean: async () => ctx.bindings })),
      },
    }))
    vi.doMock('../../../../app/src/models/CeProjectAccessGrant.mjs', () => ({
      CeProjectAccessGrant: Grant,
    }))

    ctx.Sync = (await import(MODULE_PATH)).default
  })

  it('applies the highest privilege across multiple group sources', async function (ctx) {
    const result = await ctx.Sync.promises.reconcileUserProject({
      userId: ctx.userId,
      projectId: ctx.projectId,
      initiatorId: ctx.initiatorId,
    })

    expect(result).toEqual({ status: 'active', privilegeLevel: 'readAndWrite' })
    expect(ctx.addUserIdToProject).toHaveBeenCalledWith(
      ctx.projectId,
      ctx.initiatorId,
      ctx.userId,
      'readAndWrite'
    )
    expect(ctx.savedGrant.sources).toHaveLength(2)
    expect(ctx.savedGrant.previousPrivilegeLevel).toBe(false)
  })

  it('restores direct access when the last group source is removed', async function (ctx) {
    ctx.memberships = []
    ctx.project.readOnly_refs = [ctx.userId]
    ctx.grant = {
      _id: new ObjectId(),
      appliedPrivilegeLevel: 'readOnly',
      previousPrivilegeLevel: 'readAndWrite',
      save: vi.fn(),
    }

    const result = await ctx.Sync.promises.reconcileUserProject({
      userId: ctx.userId,
      projectId: ctx.projectId,
      initiatorId: ctx.initiatorId,
    })

    expect(result).toEqual({
      status: 'restored',
      privilegeLevel: 'readAndWrite',
    })
    expect(ctx.setCollaboratorPrivilegeLevel).toHaveBeenCalledWith(
      ctx.projectId,
      ctx.userId,
      'readAndWrite'
    )
    expect(ctx.deleteOne).toHaveBeenCalledWith({ _id: ctx.grant._id })
  })

  it('does not revoke access when the project privilege has drifted', async function (ctx) {
    ctx.memberships = []
    ctx.project.collaberator_refs = [ctx.userId]
    ctx.grant = {
      _id: new ObjectId(),
      appliedPrivilegeLevel: 'readOnly',
      previousPrivilegeLevel: false,
      status: 'active',
      save: vi.fn(),
    }

    const result = await ctx.Sync.promises.reconcileUserProject({
      userId: ctx.userId,
      projectId: ctx.projectId,
      initiatorId: ctx.initiatorId,
    })

    expect(result).toEqual({
      status: 'drifted',
      privilegeLevel: 'readAndWrite',
    })
    expect(ctx.removeUserFromProject).not.toHaveBeenCalled()
    expect(ctx.grant.status).toBe('drifted')
    expect(ctx.grant.save).toHaveBeenCalledOnce()
  })
})