import { expressify } from '@overleaf/promise-utils'
import { parseReq, z } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import CeBrandingHandler from './CeBrandingHandler.mjs'

const brandingSchema = z.object({
  body: z.object({
    siteName: z.string().max(120),
    logoUrl: z.string().max(2000),
    faviconUrl: z.string().max(2000),
    footerText: z.string().max(500),
    helpUrl: z.string().max(2000),
    termsUrl: z.string().max(2000),
    privacyUrl: z.string().max(2000),
    defaultLanguage: z.string().max(20),
    timeZone: z.string().max(100),
    helpMarkdown: z.string().max(50000),
  }),
})

async function adminIndex(req, res) {
  res.render('admin/ce-branding', {
    title: 'Branding and Help',
    branding: await CeBrandingHandler.promises.getBranding(),
  })
}

async function update(req, res) {
  parseReq(req, brandingSchema)
  await CeBrandingHandler.promises.updateBranding(req.body, {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  })
  res.redirect('/admin/branding')
}

async function help(req, res) {
  const branding = await CeBrandingHandler.promises.getBranding()
  res.render('help/ce-help', {
    title: 'Help',
    helpHtml: CeBrandingHandler.renderHelp(branding.helpMarkdown),
  })
}

export default {
  adminIndex: expressify(adminIndex),
  help: expressify(help),
  update: expressify(update),
}