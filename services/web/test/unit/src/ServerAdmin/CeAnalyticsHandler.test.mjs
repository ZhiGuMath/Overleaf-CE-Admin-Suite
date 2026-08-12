import { expect } from 'chai'
import sinon from 'sinon'
import { beforeEach, describe, it, vi } from 'vitest'

describe('CeAnalyticsHandler', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.findOneAndUpdate = sinon.stub().resolves()
    ctx.createAudit = sinon.stub().resolves()
    vi.doMock('../../../../app/src/infrastructure/Mongoose.mjs', () => ({
      default: { connection: { db: {} } },
    }))
    vi.doMock('../../../../app/src/models/CeAnalyticsSnapshot.mjs', () => ({
      CeAnalyticsSnapshot: {},
    }))
    vi.doMock('../../../../app/src/models/CeSystemSettings.mjs', () => ({
      CeSystemSettings: { findOneAndUpdate: ctx.findOneAndUpdate },
    }))
    vi.doMock('../../../../app/src/models/CeAuditLogEntry.mjs', () => ({
      CeAuditLogEntry: { create: ctx.createAudit },
    }))
    vi.doMock(
      '../../../../app/src/Features/Compile/CeCompileJobManager.mjs',
      () => ({ default: { promises: {} } })
    )
    ctx.Handler = (
      await import(
        '../../../../app/src/Features/ServerAdmin/CeAnalyticsHandler.mjs'
      )
    ).default
  })

  it('suppresses small non-zero cohorts while preserving zero', function (ctx) {
    const snapshot = {
      users: { total: 8, activeDaily: 2, activeMonthly: 0 },
      projects: { total: 12 },
      organizations: { total: 1 },
      compiles: { recent: 0, failed: 1 },
      storage: { mongoDataBytes: 123 },
    }
    const result = ctx.Handler.applyAnonymization(snapshot, 5)
    expect(result.users.total).to.equal(8)
    expect(result.users.activeDaily).to.be.null
    expect(result.users.activeMonthly).to.equal(0)
    expect(result.organizations.total).to.be.null
    expect(result.compiles.recent).to.equal(0)
    expect(result.storage.mongoDataBytes).to.equal(123)
  })

  it('rejects exports when disabled', function (ctx) {
    expect(() => ctx.Handler.assertExportEnabled({ exportEnabled: false })).to
      .throw('Analytics export is disabled')
  })

  it('audits retention and export control changes', async function (ctx) {
    await ctx.Handler.promises.updateControls(
      { retentionDays: 30, minimumCohortSize: 10, exportEnabled: true },
      { initiatorId: 'admin-id', ipAddress: '127.0.0.1' }
    )
    expect(ctx.findOneAndUpdate.calledOnce).to.be.true
    const auditEntry = ctx.createAudit.firstCall.args[0]
    expect(auditEntry.operation).to.equal('ce-update-analytics-controls')
    expect(auditEntry.info).to.deep.equal({
      retentionDays: 30,
      minimumCohortSize: 10,
      exportEnabled: true,
    })
  })
})