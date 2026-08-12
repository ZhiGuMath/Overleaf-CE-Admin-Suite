import { expect } from 'chai'
import sinon from 'sinon'
import { beforeEach, describe, it, vi } from 'vitest'

describe('CeBrandingHandler', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.findOneAndUpdate = sinon.stub().resolves()
    ctx.createAudit = sinon.stub().resolves()
    vi.doMock('@overleaf/settings', () => ({
      default: { appName: 'Overleaf Community Edition' },
    }))
    vi.doMock('../../../../app/src/models/CeSystemSettings.mjs', () => ({
      CeSystemSettings: {
        findOneAndUpdate: ctx.findOneAndUpdate,
      },
    }))
    vi.doMock('../../../../app/src/models/CeAuditLogEntry.mjs', () => ({
      CeAuditLogEntry: { create: ctx.createAudit },
    }))
    ctx.Handler = (
      await import(
        '../../../../app/src/Features/ServerAdmin/CeBrandingHandler.mjs'
      )
    ).default
  })

  it('rejects dangerous branding URLs', function (ctx) {
    const branding = ctx.Handler.normalizeBranding({
      siteName: ' CE Lab ',
      logoUrl: 'javascript:alert(1)',
      faviconUrl: 'data:text/html,bad',
      helpUrl: '/help',
      termsUrl: 'https://example.com/terms',
    })
    expect(branding.siteName).to.equal('CE Lab')
    expect(branding.logoUrl).to.equal('')
    expect(branding.faviconUrl).to.equal('')
    expect(branding.helpUrl).to.equal('/help')
    expect(branding.termsUrl).to.equal('https://example.com/terms')
  })

  it('sanitizes help center Markdown', function (ctx) {
    const html = ctx.Handler.renderHelp(
      '# Safe\n<script>alert(1)</script>[bad](javascript:alert(2))'
    )
    expect(html).to.include('<h1>Safe</h1>')
    expect(html).to.not.include('<script')
    expect(html).to.not.include('href="javascript:')
  })

  it('persists normalized branding without help text in audit info', async function (ctx) {
    await ctx.Handler.promises.updateBranding(
      {
        siteName: 'CE Lab',
        helpUrl: '/help',
        helpMarkdown: '# Internal details',
      },
      { initiatorId: 'admin-id', ipAddress: '127.0.0.1' }
    )
    expect(ctx.findOneAndUpdate.calledOnce).to.be.true
    expect(ctx.createAudit.calledOnce).to.be.true
    const auditEntry = ctx.createAudit.firstCall.args[0]
    expect(auditEntry.operation).to.equal('ce-update-branding')
    expect(auditEntry.info.siteName).to.equal('CE Lab')
    expect(auditEntry.info.helpMarkdown).to.be.undefined
  })
})