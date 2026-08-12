import { expect } from 'chai'
import sinon from 'sinon'
import { beforeEach, describe, it, vi } from 'vitest'

describe('CeAdminApiAuthentication', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.token = {
      _id: 'mongo-id',
      tokenId: 'a'.repeat(32),
      secretHash: 'hash',
      scopes: ['stats:read'],
      createdBy: 'admin-id',
      expiresAt: new Date(Date.now() + 60_000),
    }
    ctx.Token = {
      findOne: sinon.stub().returns({ lean: sinon.stub().resolves(ctx.token) }),
      updateOne: sinon.stub().returns({ exec: sinon.stub().resolves() }),
    }
    ctx.UserGetter = {
      promises: {
        getUser: sinon.stub().resolves({ _id: 'admin-id', isAdmin: true }),
      },
    }
    ctx.TokenHandler = { secretsMatch: sinon.stub().returns(true) }
    vi.doMock('../../../../app/src/models/CeAdminApiToken.mjs', () => ({
      CeAdminApiToken: ctx.Token,
    }))
    vi.doMock('../../../../app/src/Features/User/UserGetter.mjs', () => ({
      default: ctx.UserGetter,
    }))
    vi.doMock(
      '../../../../app/src/Features/ServerAdmin/CeAdminApiTokenHandler.mjs',
      () => ({ default: ctx.TokenHandler })
    )
    ctx.Authentication = (
      await import(
        '../../../../app/src/Features/ServerAdmin/CeAdminApiAuthentication.mjs'
      )
    ).default
    ctx.req = {
      get: sinon.stub().returns(`Bearer ceat_${ctx.token.tokenId}_${'s'.repeat(43)}`),
    }
    ctx.res = {
      status: sinon.stub().returnsThis(),
      json: sinon.stub().returnsThis(),
    }
    ctx.next = sinon.stub()
  })

  it('authenticates a valid active administrator token', async function (ctx) {
    await ctx.Authentication.authenticate(ctx.req, ctx.res, ctx.next)
    sinon.assert.calledOnce(ctx.next)
    expect(ctx.req.adminApiToken).to.equal(ctx.token)
  })

  for (const state of ['revoked', 'expired', 'wrong-secret']) {
    it(`rejects a ${state} token`, async function (ctx) {
      if (state === 'revoked') ctx.token.revokedAt = new Date()
      if (state === 'expired') ctx.token.expiresAt = new Date(0)
      if (state === 'wrong-secret') ctx.TokenHandler.secretsMatch.returns(false)
      await ctx.Authentication.authenticate(ctx.req, ctx.res, ctx.next)
      sinon.assert.calledWith(ctx.res.status, 401)
      sinon.assert.notCalled(ctx.next)
    })
  }

  it('rejects missing scope', function (ctx) {
    ctx.req.adminApiToken = { scopes: [] }
    const middleware = ctx.Authentication.requireScope('stats:read')
    middleware(ctx.req, ctx.res, ctx.next)
    sinon.assert.calledWith(ctx.res.status, 403)
    sinon.assert.notCalled(ctx.next)
  })
})