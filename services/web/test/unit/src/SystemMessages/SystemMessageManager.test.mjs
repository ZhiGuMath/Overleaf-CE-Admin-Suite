import { vi } from 'vitest'
import sinon from 'sinon'

const modulePath =
  '../../../../app/src/Features/SystemMessages/SystemMessageManager.mjs'

describe('SystemMessageManager', function () {
  beforeEach(async function (ctx) {
    ctx.messages = [
      { content: 'active' },
      { content: 'future', startsAt: new Date('2030-01-01') },
      { content: 'expired', expiresAt: new Date('2020-01-01') },
    ]
    ctx.SystemMessage = {
      find: sinon.stub().returns({
        exec: sinon.stub().resolves(ctx.messages),
      }),
    }

    vi.doMock('../../../../app/src/models/SystemMessage', () => ({
      SystemMessage: ctx.SystemMessage,
    }))

    ctx.SystemMessageManager = (await import(modulePath)).default
  })

  it('should look the messages up in the database on import', function (ctx) {
    sinon.assert.called(ctx.SystemMessage.find)
  })

  describe('getMessage', function () {
    beforeEach(async function (ctx) {
      await ctx.SystemMessageManager.promises.refreshCache()
      ctx.result = ctx.SystemMessageManager.getMessages()
    })

    it('should return only active messages', function (ctx) {
      ctx.result.should.deep.equal([{ content: 'active' }])
    })
  })

  describe('clearMessages', function () {
    beforeEach(function (ctx) {
      ctx.SystemMessage.deleteMany = sinon.stub().returns({
        exec: sinon.stub().resolves(),
      })
      ctx.SystemMessageManager.promises.clearMessages()
    })

    it('should remove the messages from the database', function (ctx) {
      ctx.SystemMessage.deleteMany.calledWith({}).should.equal(true)
    })
  })
})
