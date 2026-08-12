import { beforeEach, describe, expect, it, vi } from 'vitest'

const MODULE_PATH =
  '../../../../app/src/Features/ServerAdmin/CeMaintenanceManager.mjs'

describe('CeMaintenanceManager', function () {
  beforeEach(async function (ctx) {
    ctx.settings = null
    vi.doMock('../../../../app/src/models/CeSystemSettings.mjs', () => ({
      CeSystemSettings: {
        findOne: vi.fn(() => ({ lean: async () => ctx.settings })),
      },
    }))
    ctx.Manager = (await import(MODULE_PATH)).default
  })

  it('allows operations by default', async function (ctx) {
    const result = await ctx.Manager.promises.assertOperationEnabled('compile')
    expect(result).toBeUndefined()
  })

  it('rejects a disabled operation with a clear message', async function (ctx) {
    ctx.settings = {
      maintenance: { enabled: false },
      operations: { compile: false },
    }
    let message
    try {
      await ctx.Manager.promises.assertOperationEnabled('compile')
    } catch (error) {
      message = error.message
    }
    expect(message).toBe('compile is temporarily disabled by an administrator')
  })

  it('allows administrators during maintenance', async function (ctx) {
    ctx.settings = {
      maintenance: { enabled: true, message: 'Scheduled maintenance' },
    }
    const result = await ctx.Manager.promises.assertOperationEnabled('login', {
      isAdmin: true,
    })
    expect(result).toBeUndefined()
  })
})