import { vi, expect } from 'vitest'
import sinon from 'sinon'

const MODULE_PATH =
  '../../../../app/src/Features/ServerAdmin/AdminBulkJobManager.mjs'

describe('AdminBulkJobManager', function () {
  beforeEach(async function (ctx) {
    ctx.job = {
      id: 'users-admin-operation',
      data: {
        type: 'users',
        action: 'suspend',
        targetIds: ['user-1'],
        initiatorId: 'admin',
        ip: '127.0.0.1',
        operationId: 'operation',
      },
      getState: sinon.stub().resolves('failed'),
      progress: sinon.stub().returns(50),
      returnvalue: { selected: 1, updated: 0, failed: 1, results: [] },
      timestamp: Date.now(),
      finishedOn: Date.now(),
      failedReason: 'failed',
    }
    ctx.queue = {
      add: sinon.stub().resolves(ctx.job),
      getJob: sinon.stub().resolves(ctx.job),
      process: sinon.stub(),
      close: sinon.stub().resolves(),
    }
    ctx.Queue = sinon.stub().returns(ctx.queue)
    ctx.Settings = {
      redis: {
        web: { host: 'redis', port: '6379', key_schema: { ignored: true } },
      },
      enabledServices: ['web'],
    }
    ctx.AdminUserHandler = {
      promises: { bulkUpdateUsers: sinon.stub().resolves() },
    }
    ctx.AdminProjectHandler = {
      promises: { bulkUpdateProjects: sinon.stub().resolves() },
    }

    vi.doMock('bull', () => ({ default: ctx.Queue }))
    vi.doMock('@overleaf/settings', () => ({ default: ctx.Settings }))
    vi.doMock(
      '../../../../app/src/infrastructure/GracefulShutdown.mjs',
      () => ({ addConnectionDrainer: sinon.stub() })
    )
    vi.doMock(
      '../../../../app/src/Features/ServerAdmin/AdminUserHandler.mjs',
      () => ({ default: ctx.AdminUserHandler })
    )
    vi.doMock(
      '../../../../app/src/Features/ServerAdmin/AdminProjectHandler.mjs',
      () => ({ default: ctx.AdminProjectHandler })
    )

    ctx.Manager = (await import(MODULE_PATH)).default
  })

  it('uses an idempotent job id and strips non-Redis settings', async function (ctx) {
    await ctx.Manager.promises.addJob({
      type: 'users',
      action: 'suspend',
      targetIds: ['user-1'],
      initiatorId: 'admin',
      ip: '127.0.0.1',
      operationId: 'same-operation',
    })

    expect(ctx.Queue).to.have.been.calledWithMatch('ce-admin-bulk-jobs', {
      redis: { host: 'redis', port: '6379' },
    })
    expect(ctx.queue.add).to.have.been.calledWithMatch(
      sinon.match.object,
      { jobId: 'users-admin-same-operation' }
    )
  })

  it('starts one worker in the web process', function (ctx) {
    ctx.Manager.startWorker()
    ctx.Manager.startWorker()

    expect(ctx.queue.process).to.have.been.calledOnce
  })

  it('rejects access from another administrator', async function (ctx) {
    await expect(
      ctx.Manager.promises.getJob(ctx.job.id, 'another-admin')
    ).to.be.rejectedWith('Bulk job belongs to another administrator')
  })

  it('requeues a failed job with a new operation id', async function (ctx) {
    await ctx.Manager.promises.retryJob(ctx.job.id, 'admin')

    const [, options] = ctx.queue.add.lastCall.args
    expect(options.jobId).to.match(/^users-admin-/)
    expect(options.jobId).not.to.equal('users-admin-operation')
  })

  it('rejects retry for a job that has not failed', async function (ctx) {
    ctx.job.getState.resolves('completed')

    await expect(
      ctx.Manager.promises.retryJob(ctx.job.id, 'admin')
    ).to.be.rejectedWith('Only failed jobs can be retried')
  })
})