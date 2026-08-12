import { expect } from 'chai'
import sinon from 'sinon'
import { beforeEach, describe, it, vi } from 'vitest'

describe('CeTemplatesHandler', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.Template = {
      findOne: sinon.stub(),
    }
    ctx.Project = {
      findOne: sinon.stub().returnsThis(),
      select: sinon.stub().returnsThis(),
      lean: sinon.stub().resolves({ _id: 'source-project-id' }),
    }
    ctx.ProjectDuplicator = {
      promises: { duplicate: sinon.stub().resolves({ _id: 'new-project-id' }) },
    }
    ctx.UserAuditLogHandler = {
      promises: { addEntry: sinon.stub().resolves() },
    }
    vi.doMock('../../../../app/src/models/CeTemplate.mjs', () => ({
      CeTemplate: ctx.Template,
    }))
    vi.doMock('../../../../app/src/models/Project.mjs', () => ({
      Project: ctx.Project,
    }))
    vi.doMock(
      '../../../../app/src/Features/Project/ProjectDuplicator.mjs',
      () => ({ default: ctx.ProjectDuplicator })
    )
    vi.doMock(
      '../../../../app/src/Features/User/UserAuditLogHandler.mjs',
      () => ({ default: ctx.UserAuditLogHandler })
    )
    ctx.Handler = (
      await import(
        '../../../../app/src/Features/Templates/CeTemplatesHandler.mjs'
      )
    ).default
  })

  it('duplicates a published local template', async function (ctx) {
    ctx.Template.findOne.returns({
      lean: sinon.stub().resolves({
        _id: 'template-id',
        name: 'Article',
        sourceProjectId: 'source-project-id',
      }),
    })
    const owner = { _id: 'owner-id' }
    const project = await ctx.Handler.promises.instantiateTemplate(
      'template-id',
      owner,
      'My Article',
      { initiatorId: owner._id, ipAddress: '127.0.0.1' }
    )
    expect(project._id).to.equal('new-project-id')
    sinon.assert.calledWith(
      ctx.ProjectDuplicator.promises.duplicate,
      owner,
      'source-project-id',
      'My Article'
    )
  })

  it('rejects an unpublished or missing template', async function (ctx) {
    ctx.Template.findOne.returns({ lean: sinon.stub().resolves(null) })
    let error
    try {
      await ctx.Handler.promises.instantiateTemplate(
        'template-id',
        { _id: 'owner-id' },
        'Copy',
        { initiatorId: 'owner-id', ipAddress: '127.0.0.1' }
      )
    } catch (caughtError) {
      error = caughtError
    }
    expect(error).to.have.property('name', 'NotFoundError')
    sinon.assert.notCalled(ctx.ProjectDuplicator.promises.duplicate)
  })
})