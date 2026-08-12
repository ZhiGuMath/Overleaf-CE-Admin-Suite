import { expect } from 'chai'
import sinon from 'sinon'
import { beforeEach, describe, it, vi } from 'vitest'

describe('CeSystemAdminHandler', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.fetchNothing = sinon.stub().resolves()
    ctx.healthCheck = sinon.stub().callsArgWith(0, null)
    ctx.adminCommand = sinon.stub().resolves()
    ctx.SystemJob = {
      find: sinon.stub().returnsThis(),
      sort: sinon.stub().returnsThis(),
      limit: sinon.stub().returnsThis(),
      lean: sinon.stub().resolves([]),
    }
    ctx.BackupJob = {
      findOne: sinon.stub().returnsThis(),
      sort: sinon.stub().returnsThis(),
      lean: sinon.stub().resolves({
        status: 'completed',
        createdAt: new Date(),
      }),
    }
    vi.doMock('@overleaf/settings', () => ({
      default: {
        apis: {
          web: { url: 'http://web' },
          clsi: { url: 'http://clsi' },
          realTime: { url: 'http://real-time' },
          project_history: { url: 'http://project-history' },
          v1_history: { url: 'http://history-v1' },
        },
      },
    }))
    vi.doMock('@overleaf/fetch-utils', () => ({
      fetchNothing: ctx.fetchNothing,
    }))
    vi.doMock('../../../../app/src/infrastructure/RedisWrapper.mjs', () => ({
      default: { client: () => ({ healthCheck: ctx.healthCheck }) },
    }))
    vi.doMock('../../../../app/src/infrastructure/Mongoose.mjs', () => ({
      default: {
        connection: { db: { admin: () => ({ command: ctx.adminCommand }) } },
      },
    }))
    vi.doMock('../../../../app/src/models/CeSystemJob.mjs', () => ({
      CeSystemJob: ctx.SystemJob,
    }))
    vi.doMock('../../../../app/src/models/CeBackupJob.mjs', () => ({
      CeBackupJob: ctx.BackupJob,
    }))
    vi.doMock('../../../../app/src/models/CeSystemSettings.mjs', () => ({
      CeSystemSettings: {},
    }))
    vi.doMock('../../../../app/src/models/CeAuditLogEntry.mjs', () => ({
      CeAuditLogEntry: {},
    }))
    vi.doMock(
      '../../../../app/src/Features/ServerAdmin/CeMaintenanceManager.mjs',
      () => ({
        default: {
          promises: {
            getSettings: sinon.stub().resolves({
              maintenance: { enabled: false, message: '' },
              operations: {},
            }),
          },
        },
      })
    )
    vi.doMock('node:fs/promises', () => ({
      default: {
        statfs: sinon.stub().resolves({
          blocks: 100n,
          bsize: 10n,
          bavail: 40n,
        }),
      },
    }))
    ctx.Handler = (
      await import(
        '../../../../app/src/Features/ServerAdmin/CeSystemAdminHandler.mjs'
      )
    ).default
  })

  it('returns healthy service probes', async function (ctx) {
    const dashboard = await ctx.Handler.promises.getDashboard()
    expect(dashboard.services).to.have.length(7)
    expect(dashboard.services.every(service => service.status === 'healthy')).to
      .be.true
    expect(dashboard.resources.disk.totalBytes).to.equal(1000)
  })

  it('isolates a failed service probe', async function (ctx) {
    ctx.fetchNothing
      .withArgs('http://clsi/health_check')
      .rejects({ code: 'ECONNREFUSED' })
    const dashboard = await ctx.Handler.promises.getDashboard()
    const clsi = dashboard.services.find(service => service.name === 'clsi')
    expect(clsi.status).to.equal('unhealthy')
    expect(clsi.errorCode).to.equal('ECONNREFUSED')
    expect(dashboard.alerts).to.include('clsi health check failed.')
  })
})