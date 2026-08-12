import { expect } from 'chai'
import sinon from 'sinon'
import { beforeEach, describe, it, vi } from 'vitest'

describe('CeAdminStatsApiHandler', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.userCount = sinon.stub().onCall(0).resolves(10).onCall(1).resolves(2).onCall(2).resolves(1)
    ctx.projectCount = sinon.stub().onCall(0).resolves(20).onCall(1).resolves(18).onCall(2).resolves(2)
    vi.doMock('../../../../app/src/infrastructure/mongodb.mjs', () => ({
      db: {
        users: { countDocuments: ctx.userCount },
        projects: { countDocuments: ctx.projectCount },
      },
    }))
    vi.doMock('../../../../app/src/models/CeOrganization.mjs', () => ({
      CeOrganization: { countDocuments: sinon.stub().resolves(3) },
    }))
    vi.doMock('../../../../app/src/models/CeGroup.mjs', () => ({
      CeGroup: { countDocuments: sinon.stub().resolves(4) },
    }))
    ctx.Handler = (
      await import(
        '../../../../app/src/Features/ServerAdmin/CeAdminStatsApiHandler.mjs'
      )
    ).default
  })

  it('returns only aggregate allowlisted statistics', async function (ctx) {
    const result = await ctx.Handler.promises.getStats()
    expect(result.users).to.deep.equal({ total: 10, admins: 2, suspended: 1 })
    expect(result.projects).to.deep.equal({ total: 20, active: 18, inactive: 2 })
    expect(result.organizations.total).to.equal(3)
    expect(result.groups.total).to.equal(4)
  })
})