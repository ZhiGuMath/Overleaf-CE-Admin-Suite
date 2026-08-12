import { beforeEach, describe, expect, it, vi } from 'vitest'

const MODULE_PATH =
  '../../../../app/src/Features/Compile/CeCompileJobManager.mjs'

describe('CeCompileJobManager', function () {
  beforeEach(async function (ctx) {
    ctx.values = new Map()
    ctx.active = []
    ctx.recent = []
    ctx.rclient = {
      set: vi.fn(async (key, value) => ctx.values.set(key, value)),
      get: vi.fn(async key => ctx.values.get(key)),
      zadd: vi.fn(async (key, score, value) => {
        const target = key.endsWith('active') ? ctx.active : ctx.recent
        if (!target.includes(value)) target.push(value)
      }),
      zrem: vi.fn(async (key, value) => {
        ctx.active = ctx.active.filter(item => item !== value)
      }),
      zremrangebyrank: vi.fn(),
      zrevrange: vi.fn(async key =>
        key.endsWith('active') ? [...ctx.active].reverse() : [...ctx.recent].reverse()
      ),
      mget: vi.fn(async keys => keys.map(key => ctx.values.get(key))),
    }
    vi.doMock('../../../../app/src/infrastructure/RedisWrapper.mjs', () => ({
      default: { client: () => ctx.rclient },
    }))
    ctx.Manager = (await import(MODULE_PATH)).default
  })

  it('tracks active and completed jobs', async function (ctx) {
    const startedAt = new Date('2026-08-11T00:00:00.000Z')
    await ctx.Manager.promises.startJob({
      jobId: 'job-1',
      projectId: 'project-1',
      ownerId: 'owner-1',
      userId: 'user-1',
      startedAt,
    })

    let dashboard = await ctx.Manager.promises.getDashboard()
    expect(dashboard.active).toHaveLength(1)
    expect(dashboard.active[0].status).toBe('running')

    await ctx.Manager.promises.finishJob(
      'job-1',
      'success',
      new Date('2026-08-11T00:00:02.000Z')
    )
    dashboard = await ctx.Manager.promises.getDashboard()
    expect(dashboard.active).toHaveLength(0)
    expect(dashboard.recent[0]).toMatchObject({
      status: 'success',
      durationMs: 2000,
    })
  })
})