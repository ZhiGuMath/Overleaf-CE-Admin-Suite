import { vi, expect } from 'vitest'
import mongodb from 'mongodb-legacy'
import sinon from 'sinon'
import Errors from '../../../../app/src/Features/Errors/Errors.js'

const { ObjectId } = mongodb
const MODULE_PATH =
  '../../../../app/src/Features/ServerAdmin/AdminUserHandler.mjs'

vi.mock('../../../../app/src/Features/Errors/Errors.js', () =>
  vi.importActual('../../../../app/src/Features/Errors/Errors.js')
)

describe('AdminUserHandler', function () {
  beforeEach(async function (ctx) {
    ctx.user = {
      _id: new ObjectId(),
      email: 'user@example.com',
      first_name: 'Old',
      last_name: 'Name',
      isAdmin: false,
    }
    ctx.auditLog = {
      initiatorId: new ObjectId(),
      ip: '127.0.0.1',
      info: { adminAction: true },
    }
    ctx.UserGetter = {
      promises: {
        getUser: sinon.stub().resolves(ctx.user),
        getUsers: sinon.stub().resolves([ctx.user]),
      },
    }
    ctx.UserUpdater = {
      promises: {
        updateUser: sinon.stub().resolves({ matchedCount: 1 }),
        changeEmailAddress: sinon.stub().resolves(),
        suspendUser: sinon.stub().resolves(),
        unsuspendUser: sinon.stub().resolves(),
      },
    }
    ctx.UserSessionsManager = {
      promises: { removeSessionsFromRedis: sinon.stub().resolves() },
    }
    ctx.UserAuditLogHandler = {
      promises: { addEntry: sinon.stub().resolves() },
    }
    ctx.AuthenticationManager = {
      promises: { setUserPassword: sinon.stub().resolves() },
    }
    ctx.UserDeleter = {
      promises: { deleteUser: sinon.stub().resolves() },
    }
    ctx.countDocuments = sinon.stub().resolves(2)
    ctx.LockManager = {
      promises: {
        runWithLock: sinon.stub().callsFake(async (_namespace, _id, runner) => {
          await runner()
        }),
      },
    }

    vi.doMock(
      '../../../../app/src/Features/Authentication/AuthenticationManager.mjs',
      () => ({ default: ctx.AuthenticationManager })
    )
    vi.doMock('../../../../app/src/infrastructure/LockManager.mjs', () => ({
      default: ctx.LockManager,
    }))
    vi.doMock(
      '../../../../app/src/Features/User/UserAuditLogHandler.mjs',
      () => ({ default: ctx.UserAuditLogHandler })
    )
    vi.doMock('../../../../app/src/Features/User/UserDeleter.mjs', () => ({
      default: ctx.UserDeleter,
    }))
    vi.doMock('../../../../app/src/Features/User/UserGetter.mjs', () => ({
      default: ctx.UserGetter,
    }))
    vi.doMock(
      '../../../../app/src/Features/User/UserSessionsManager.mjs',
      () => ({ default: ctx.UserSessionsManager })
    )
    vi.doMock('../../../../app/src/Features/User/UserUpdater.mjs', () => ({
      default: ctx.UserUpdater,
    }))
    vi.doMock('../../../../app/src/infrastructure/mongodb.mjs', () => ({
      ObjectId,
      db: { users: { countDocuments: ctx.countDocuments } },
    }))

    ctx.AdminUserHandler = (await import(MODULE_PATH)).default
  })

  it('updates profile data, audits it, and clears sessions', async function (ctx) {
    await ctx.AdminUserHandler.promises.updateProfile(
      ctx.user._id,
      {
        firstName: 'New',
        lastName: 'Person',
        email: 'new@example.com',
      },
      ctx.auditLog
    )

    expect(ctx.UserUpdater.promises.updateUser).to.have.been.calledWith(
      ctx.user._id,
      { $set: { first_name: 'New', last_name: 'Person' } }
    )
    expect(
      ctx.UserUpdater.promises.changeEmailAddress
    ).to.have.been.calledWithMatch(ctx.user._id, 'new@example.com')
    expect(
      ctx.UserAuditLogHandler.promises.addEntry
    ).to.have.been.calledWithMatch(ctx.user._id, 'admin-update-profile')
    expect(
      ctx.UserSessionsManager.promises.removeSessionsFromRedis
    ).to.have.been.calledWith({ _id: ctx.user._id })
  })

  it('sets a password and clears existing sessions', async function (ctx) {
    await ctx.AdminUserHandler.promises.setPassword(
      ctx.user._id,
      'new password',
      ctx.auditLog
    )

    expect(
      ctx.AuthenticationManager.promises.setUserPassword
    ).to.have.been.calledWith(ctx.user, 'new password')
    expect(
      ctx.UserSessionsManager.promises.removeSessionsFromRedis
    ).to.have.been.calledWith(ctx.user)
  })

  it('clears sessions when password audit logging fails', async function (ctx) {
    ctx.UserAuditLogHandler.promises.addEntry.rejects(new Error('audit failed'))

    await expect(
      ctx.AdminUserHandler.promises.setPassword(
        ctx.user._id,
        'new password',
        ctx.auditLog
      )
    ).to.be.rejectedWith('audit failed')
    expect(
      ctx.UserSessionsManager.promises.removeSessionsFromRedis
    ).to.have.been.calledWith(ctx.user)
  })

  it('unlocks an account, audits it, and clears sessions', async function (ctx) {
    await ctx.AdminUserHandler.promises.unlockUser(
      ctx.user._id,
      ctx.auditLog
    )

    expect(ctx.UserUpdater.promises.updateUser).to.have.been.calledWith(
      ctx.user._id,
      {
        $set: { failedLoginCount: 0 },
        $unset: { lockedAt: true, lastFailedLogin: true },
      }
    )
    expect(
      ctx.UserAuditLogHandler.promises.addEntry
    ).to.have.been.calledWithMatch(ctx.user._id, 'admin-unlock-account')
    expect(
      ctx.UserSessionsManager.promises.removeSessionsFromRedis
    ).to.have.been.calledWith(ctx.user)
  })

  it('serializes administrator role changes under a lock', async function (ctx) {
    await ctx.AdminUserHandler.promises.setAdmin(
      ctx.user._id,
      true,
      ctx.auditLog
    )

    expect(ctx.LockManager.promises.runWithLock).to.have.been.calledOnce
    expect(ctx.UserUpdater.promises.updateUser).to.have.been.calledWith(
      ctx.user._id,
      { $set: { isAdmin: true } }
    )
  })

  it('does not demote the final administrator', async function (ctx) {
    ctx.user.isAdmin = true
    ctx.countDocuments.resolves(1)

    await expect(
      ctx.AdminUserHandler.promises.setAdmin(ctx.user._id, false, ctx.auditLog)
    ).to.be.rejectedWith(Errors.ForbiddenError)
    expect(ctx.UserUpdater.promises.updateUser).not.to.have.been.called
  })

  it('clears sessions when administrator role audit logging fails', async function (ctx) {
    ctx.UserAuditLogHandler.promises.addEntry.rejects(new Error('audit failed'))

    await expect(
      ctx.AdminUserHandler.promises.setAdmin(ctx.user._id, true, ctx.auditLog)
    ).to.be.rejectedWith('audit failed')
    expect(
      ctx.UserSessionsManager.promises.removeSessionsFromRedis
    ).to.have.been.calledWith(ctx.user)
  })

  it('requires an administrator to be demoted before deletion', async function (ctx) {
    ctx.user.isAdmin = true

    await expect(
      ctx.AdminUserHandler.promises.deleteUser(ctx.user._id, ctx.auditLog)
    ).to.be.rejectedWith(Errors.ForbiddenError)
    expect(ctx.UserDeleter.promises.deleteUser).not.to.have.been.called
  })

  it('deletes a non-administrator under the administrator lock', async function (ctx) {
    await ctx.AdminUserHandler.promises.deleteUser(ctx.user._id, ctx.auditLog)

    expect(ctx.LockManager.promises.runWithLock).to.have.been.calledOnce
    expect(ctx.UserDeleter.promises.deleteUser).to.have.been.calledWith(
      ctx.user._id,
      {
        deleterUser: { _id: ctx.auditLog.initiatorId },
        ipAddress: ctx.auditLog.ip,
        force: true,
        skipEmail: true,
      }
    )
  })

  it('rejects bulk operations containing the current administrator', async function (ctx) {
    ctx.user._id = ctx.auditLog.initiatorId

    await expect(
      ctx.AdminUserHandler.promises.bulkUpdateUsers(
        [ctx.user._id],
        'suspend',
        ctx.auditLog
      )
    ).to.be.rejectedWith(Errors.ForbiddenError)
    expect(ctx.UserUpdater.promises.suspendUser).not.to.have.been.called
  })

  it('suspends active users and skips users already suspended', async function (ctx) {
    const suspendedUser = {
      ...ctx.user,
      _id: new ObjectId(),
      email: 'suspended@example.com',
      suspended: true,
    }
    ctx.UserGetter.promises.getUsers.resolves([ctx.user, suspendedUser])

    const result = await ctx.AdminUserHandler.promises.bulkUpdateUsers(
      [ctx.user._id, suspendedUser._id],
      'suspend',
      ctx.auditLog
    )

    expect(result).to.include({ selected: 2, updated: 1, failed: 0 })
    expect(result.results).to.have.length(2)
    expect(ctx.UserUpdater.promises.suspendUser).to.have.been.calledOnceWith(
      ctx.user._id,
      ctx.auditLog
    )
    const [query] = ctx.UserGetter.promises.getUsers.firstCall.args
    expect(query._id.$in[0]).to.be.instanceOf(ObjectId)
  })

  it('clears sessions and writes a bulk audit entry for every user', async function (ctx) {
    ctx.UserSessionsManager.promises.removeSessionsFromRedis.resolves(3)

    const result = await ctx.AdminUserHandler.promises.bulkUpdateUsers(
      [ctx.user._id],
      'clear-sessions',
      ctx.auditLog
    )

    expect(result).to.include({ selected: 1, updated: 1, failed: 0 })
    expect(
      ctx.UserAuditLogHandler.promises.addEntry
    ).to.have.been.calledWithMatch(
      ctx.user._id,
      'admin-clear-sessions',
      ctx.auditLog.initiatorId,
      ctx.auditLog.ip,
      { sessionCount: 3, bulkOperation: true }
    )
  })

  it('rejects a bulk request larger than 100 unique users', async function (ctx) {
    const userIds = Array.from({ length: 101 }, () => new ObjectId())

    await expect(
      ctx.AdminUserHandler.promises.getBulkUsers(userIds)
    ).to.be.rejectedWith(Errors.InvalidError)
    expect(ctx.UserGetter.promises.getUsers).not.to.have.been.called
  })

  it('collects item failures when queue processing continues', async function (ctx) {
    const secondUser = {
      ...ctx.user,
      _id: new ObjectId(),
      email: 'second@example.com',
    }
    ctx.UserGetter.promises.getUsers.resolves([ctx.user, secondUser])
    ctx.UserUpdater.promises.suspendUser
      .onFirstCall()
      .rejects(new Error('update failed'))
      .onSecondCall()
      .resolves()

    const result = await ctx.AdminUserHandler.promises.bulkUpdateUsers(
      [ctx.user._id, secondUser._id],
      'suspend',
      ctx.auditLog,
      { continueOnError: true }
    )

    expect(result).to.include({ selected: 2, updated: 1, failed: 1 })
    expect(result.results[0]).to.include({
      success: false,
      error: 'update failed',
    })
    expect(result.results[1].success).to.equal(true)
  })

  it('deletes selected non-administrator users', async function (ctx) {
    const result = await ctx.AdminUserHandler.promises.bulkUpdateUsers(
      [ctx.user._id],
      'delete',
      ctx.auditLog
    )

    expect(result).to.include({ selected: 1, updated: 1, failed: 0 })
    expect(ctx.UserDeleter.promises.deleteUser).to.have.been.calledOnce
  })
})
