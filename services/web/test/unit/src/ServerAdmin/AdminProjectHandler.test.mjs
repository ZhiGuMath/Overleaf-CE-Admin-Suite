import { vi, expect } from 'vitest'
import mongodb from 'mongodb-legacy'
import sinon from 'sinon'

const { ObjectId } = mongodb
const MODULE_PATH =
  '../../../../app/src/Features/ServerAdmin/AdminProjectHandler.mjs'

describe('AdminProjectHandler', function () {
  beforeEach(async function (ctx) {
    ctx.owner = { _id: new ObjectId(), email: 'owner@example.com' }
    ctx.newOwner = { _id: new ObjectId(), email: 'new@example.com' }
    ctx.project = {
      _id: new ObjectId(),
      name: 'Project',
      owner_ref: ctx.owner._id,
    }
    ctx.auditLog = { initiatorId: new ObjectId(), ip: '127.0.0.1' }
    ctx.ProjectGetter = {
      promises: { getProject: sinon.stub().resolves(ctx.project) },
    }
    ctx.UserGetter = {
      promises: {
        getUser: sinon.stub().resolves(ctx.owner),
        getUserByMainEmail: sinon.stub().resolves(ctx.newOwner),
      },
    }
    ctx.OwnershipTransferHandler = {
      promises: { transferOwnership: sinon.stub().resolves() },
    }
    ctx.ProjectDeleter = {
      promises: {
        archiveProject: sinon.stub().resolves(),
        unarchiveProject: sinon.stub().resolves(),
        deleteProject: sinon.stub().resolves(),
      },
    }
    ctx.UserAuditLogHandler = {
      addEntryInBackground: sinon.stub(),
    }

    vi.doMock(
      '../../../../app/src/Features/Collaborators/OwnershipTransferHandler.mjs',
      () => ({ default: ctx.OwnershipTransferHandler })
    )
    vi.doMock(
      '../../../../app/src/Features/Project/ProjectDeleter.mjs',
      () => ({ default: ctx.ProjectDeleter })
    )
    vi.doMock('../../../../app/src/Features/Project/ProjectGetter.mjs', () => ({
      default: ctx.ProjectGetter,
    }))
    vi.doMock(
      '../../../../app/src/Features/User/UserAuditLogHandler.mjs',
      () => ({ default: ctx.UserAuditLogHandler })
    )
    vi.doMock('../../../../app/src/Features/User/UserGetter.mjs', () => ({
      default: ctx.UserGetter,
    }))

    ctx.AdminProjectHandler = (await import(MODULE_PATH)).default
  })

  it('transfers ownership through the existing handler and audits it', async function (ctx) {
    await ctx.AdminProjectHandler.promises.transferOwnership(
      ctx.project._id,
      ctx.newOwner.email,
      ctx.auditLog
    )

    expect(
      ctx.OwnershipTransferHandler.promises.transferOwnership
    ).to.have.been.calledWith(ctx.project._id, ctx.newOwner._id, {
      allowTransferToNonCollaborators: true,
      sessionUserId: ctx.auditLog.initiatorId,
      ipAddress: ctx.auditLog.ip,
    })
    expect(
      ctx.UserAuditLogHandler.addEntryInBackground
    ).to.have.been.calledWithMatch(
      ctx.owner._id,
      'admin-transfer-project',
      ctx.auditLog.initiatorId,
      ctx.auditLog.ip
    )
  })

  it('soft-deletes a project with administrator attribution', async function (ctx) {
    await ctx.AdminProjectHandler.promises.deleteProject(
      ctx.project._id,
      ctx.auditLog
    )

    expect(ctx.ProjectDeleter.promises.deleteProject).to.have.been.calledWith(
      ctx.project._id,
      {
        deleterUser: { _id: ctx.auditLog.initiatorId },
        ipAddress: ctx.auditLog.ip,
        deletedReason: 'admin-deletion',
      }
    )
    expect(
      ctx.UserAuditLogHandler.addEntryInBackground
    ).to.have.been.calledWithMatch(
      ctx.owner._id,
      'admin-delete-project',
      ctx.auditLog.initiatorId,
      ctx.auditLog.ip
    )
  })

  it('archives active projects for their owners', async function (ctx) {
    const result = await ctx.AdminProjectHandler.promises.bulkUpdateProjects(
      [ctx.project._id],
      'archive',
      ctx.auditLog
    )

    expect(result).to.include({ selected: 1, updated: 1, failed: 0 })
    expect(
      ctx.ProjectDeleter.promises.archiveProject
    ).to.have.been.calledWith(ctx.project._id, ctx.owner._id)
    expect(
      ctx.UserAuditLogHandler.addEntryInBackground
    ).to.have.been.calledWithMatch(
      ctx.owner._id,
      'admin-archive-project',
      ctx.auditLog.initiatorId
    )
  })

  it('skips projects already archived for their owners', async function (ctx) {
    ctx.project.archived = [ctx.owner._id]

    const result = await ctx.AdminProjectHandler.promises.bulkUpdateProjects(
      [ctx.project._id],
      'archive',
      ctx.auditLog
    )

    expect(result).to.include({ selected: 1, updated: 0, failed: 0 })
    expect(ctx.ProjectDeleter.promises.archiveProject).not.to.have.been.called
  })

  it('restores archived projects for their owners', async function (ctx) {
    ctx.project.archived = [ctx.owner._id]

    const result = await ctx.AdminProjectHandler.promises.bulkUpdateProjects(
      [ctx.project._id],
      'unarchive',
      ctx.auditLog
    )

    expect(result).to.include({ selected: 1, updated: 1, failed: 0 })
    expect(
      ctx.ProjectDeleter.promises.unarchiveProject
    ).to.have.been.calledWith(ctx.project._id, ctx.owner._id)
  })

  it('soft-deletes every selected project', async function (ctx) {
    const result = await ctx.AdminProjectHandler.promises.bulkUpdateProjects(
      [ctx.project._id],
      'delete',
      ctx.auditLog
    )

    expect(result).to.include({ selected: 1, updated: 1, failed: 0 })
    expect(ctx.ProjectDeleter.promises.deleteProject).to.have.been.calledOnce
  })

  it('transfers every selected project to the requested owner', async function (ctx) {
    const result = await ctx.AdminProjectHandler.promises.bulkUpdateProjects(
      [ctx.project._id],
      'transfer',
      ctx.auditLog,
      { newOwnerEmail: ctx.newOwner.email }
    )

    expect(result).to.include({ selected: 1, updated: 1, failed: 0 })
    expect(
      ctx.OwnershipTransferHandler.promises.transferOwnership
    ).to.have.been.calledWith(ctx.project._id, ctx.newOwner._id, {
      allowTransferToNonCollaborators: true,
      sessionUserId: ctx.auditLog.initiatorId,
      ipAddress: ctx.auditLog.ip,
    })
  })
})
