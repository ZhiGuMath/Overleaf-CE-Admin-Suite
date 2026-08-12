import { vi, expect } from 'vitest'
import mongodb from 'mongodb-legacy'
import sinon from 'sinon'
import Errors from '../../../../app/src/Features/Errors/Errors.js'

const { ObjectId } = mongodb
const MODULE_PATH =
  '../../../../app/src/Features/ServerAdmin/AdminImpersonationController.mjs'

vi.mock('../../../../app/src/Features/Errors/Errors.js', () =>
  vi.importActual('../../../../app/src/Features/Errors/Errors.js')
)

describe('AdminImpersonationController', function () {
  beforeEach(async function (ctx) {
    ctx.admin = {
      _id: new ObjectId(),
      email: 'admin@example.com',
      isAdmin: true,
    }
    ctx.target = {
      _id: new ObjectId(),
      email: 'user@example.com',
      first_name: 'User',
      last_name: 'Example',
      isAdmin: false,
      suspended: false,
    }
    ctx.serializedTarget = {
      _id: ctx.target._id,
      email: ctx.target.email,
    }
    ctx.serializedAdmin = {
      _id: ctx.admin._id,
      email: ctx.admin.email,
      isAdmin: true,
    }
    ctx.AuthenticationController = {
      serializeUser: sinon.stub().callsFake((user, callback) => {
        callback(
          null,
          user.isAdmin ? ctx.serializedAdmin : ctx.serializedTarget
        )
      }),
    }
    ctx.SessionManager = {
      getSessionUser: sinon.stub().returns(ctx.admin),
    }
    ctx.UserGetter = {
      promises: { getUser: sinon.stub().resolves(ctx.target) },
    }
    ctx.UserSessionsManager = {
      promises: {
        untrackSession: sinon.stub().resolves(),
        trackSession: sinon.stub().resolves(),
      },
    }
    ctx.UserAuditLogHandler = { addEntryInBackground: sinon.stub() }
    ctx.req = {
      params: { userId: ctx.target._id.toString() },
      sessionID: 'session-id',
      session: {
        passport: { user: ctx.admin },
        save: sinon.stub().yields(null),
      },
      ip: '192.0.2.10',
      get: sinon.stub().withArgs('User-Agent').returns('Test Browser'),
    }
    ctx.res = { redirect: sinon.stub() }

    vi.doMock('@overleaf/promise-utils', () => ({
      expressify: handler => handler,
      promisify: functionToPromisify =>
        (...args) =>
          new Promise((resolve, reject) => {
            functionToPromisify(...args, error => {
              if (error) reject(error)
              else resolve()
            })
          }),
    }))
    vi.doMock(
      '../../../../app/src/Features/Authentication/AuthenticationController.mjs',
      () => ({ default: ctx.AuthenticationController })
    )
    vi.doMock(
      '../../../../app/src/Features/Authentication/SessionManager.mjs',
      () => ({ default: ctx.SessionManager })
    )
    vi.doMock(
      '../../../../app/src/Features/User/UserAuditLogHandler.mjs',
      () => ({ default: ctx.UserAuditLogHandler })
    )
    vi.doMock('../../../../app/src/Features/User/UserGetter.mjs', () => ({
      default: ctx.UserGetter,
    }))
    vi.doMock(
      '../../../../app/src/Features/User/UserSessionsManager.mjs',
      () => ({ default: ctx.UserSessionsManager })
    )
    vi.doMock('../../../../app/src/infrastructure/Validation.mjs', () => ({
      parseReq: sinon.stub(),
      z: {
        object: sinon.stub().returns({}),
      },
      zz: { objectId: sinon.stub().returns({}) },
    }))

    ctx.Controller = (await import(MODULE_PATH)).default
  })

  it('starts impersonation and migrates the session index', async function (ctx) {
    await ctx.Controller.start(ctx.req, ctx.res)

    expect(ctx.req.session.passport.user).to.equal(ctx.serializedTarget)
    expect(ctx.req.session.adminImpersonation).to.include({
      adminId: ctx.admin._id.toString(),
      targetUserId: ctx.target._id.toString(),
    })
    expect(
      ctx.UserSessionsManager.promises.untrackSession
    ).to.have.been.calledWith(ctx.admin, ctx.req.sessionID)
    expect(
      ctx.UserSessionsManager.promises.trackSession
    ).to.have.been.calledWith(ctx.target, ctx.req.sessionID)
    expect(ctx.UserAuditLogHandler.addEntryInBackground).to.have.been.calledWithMatch(
      ctx.target._id,
      'admin-impersonation-start',
      ctx.admin._id
    )
    expect(ctx.res.redirect).to.have.been.calledWith('/project')
  })

  it('does not impersonate another administrator', async function (ctx) {
    ctx.target.isAdmin = true

    await expect(ctx.Controller.start(ctx.req, ctx.res)).to.be.rejectedWith(
      Errors.ForbiddenError
    )
    expect(ctx.req.session.save).not.to.have.been.called
  })

  it('does not impersonate a suspended user', async function (ctx) {
    ctx.target.suspended = true

    await expect(ctx.Controller.start(ctx.req, ctx.res)).to.be.rejectedWith(
      Errors.ForbiddenError
    )
    expect(ctx.req.session.save).not.to.have.been.called
  })

  it('restores the original administrator and migrates the session index', async function (ctx) {
    ctx.req.session.passport.user = ctx.target
    ctx.req.session.adminImpersonation = {
      adminId: ctx.admin._id.toString(),
      targetUserId: ctx.target._id.toString(),
      startedAt: '2026-08-10T10:00:00.000Z',
    }
    ctx.SessionManager.getSessionUser.returns(ctx.target)
    ctx.UserGetter.promises.getUser.resolves(ctx.admin)

    await ctx.Controller.exit(ctx.req, ctx.res)

    expect(ctx.req.session.passport.user).to.equal(ctx.serializedAdmin)
    expect(ctx.req.session.adminImpersonation).to.equal(undefined)
    expect(
      ctx.UserSessionsManager.promises.untrackSession
    ).to.have.been.calledWith(ctx.target, ctx.req.sessionID)
    expect(
      ctx.UserSessionsManager.promises.trackSession
    ).to.have.been.calledWith(ctx.admin, ctx.req.sessionID)
    expect(ctx.res.redirect).to.have.been.calledWith(
      `/admin/users/${ctx.target._id}`
    )
  })

  it('does not restore an administrator whose access was revoked', async function (ctx) {
    ctx.req.session.passport.user = ctx.target
    ctx.req.session.adminImpersonation = {
      adminId: ctx.admin._id.toString(),
      targetUserId: ctx.target._id.toString(),
      startedAt: '2026-08-10T10:00:00.000Z',
    }
    ctx.UserGetter.promises.getUser.resolves({ ...ctx.admin, isAdmin: false })

    await expect(ctx.Controller.exit(ctx.req, ctx.res)).to.be.rejectedWith(
      Errors.ForbiddenError
    )
    expect(ctx.req.session.save).not.to.have.been.called
  })
})