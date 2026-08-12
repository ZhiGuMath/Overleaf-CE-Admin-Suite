import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'
import Settings from '@overleaf/settings'
import { CeAuditLogEntry } from '../../models/CeAuditLogEntry.mjs'
import { CeSystemSettings } from '../../models/CeSystemSettings.mjs'

const DEFAULT_BRANDING = {
  siteName: Settings.appName,
  logoUrl: '',
  faviconUrl: '',
  footerText: '',
  helpUrl: '/help',
  termsUrl: '',
  privacyUrl: '',
  defaultLanguage: 'en',
  timeZone: 'UTC',
  helpMarkdown: '',
}

function safeUrl(value) {
  if (!value) return ''
  if (value.startsWith('/') && !value.startsWith('//')) return value
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? value : ''
  } catch {
    return ''
  }
}

function normalizeBranding(branding = {}) {
  return {
    ...DEFAULT_BRANDING,
    ...branding,
    siteName: branding.siteName?.trim() || DEFAULT_BRANDING.siteName,
    logoUrl: safeUrl(branding.logoUrl),
    faviconUrl: safeUrl(branding.faviconUrl),
    helpUrl: safeUrl(branding.helpUrl) || '/help',
    termsUrl: safeUrl(branding.termsUrl),
    privacyUrl: safeUrl(branding.privacyUrl),
  }
}

async function getBranding() {
  const settings = await CeSystemSettings.findOne({ key: 'singleton' })
    .select({ branding: 1 })
    .lean()
  return normalizeBranding(settings?.branding)
}

function renderHelp(markdown) {
  return sanitizeHtml(marked.parse(markdown || ''), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['h1', 'h2']),
    allowedAttributes: { a: ['href', 'title'] },
    allowedSchemes: ['http', 'https', 'mailto'],
  })
}

async function updateBranding(attributes, auditLog) {
  const branding = normalizeBranding(attributes)
  await CeSystemSettings.findOneAndUpdate(
    { key: 'singleton' },
    { branding, updatedBy: auditLog.initiatorId },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )
  await CeAuditLogEntry.create({
    operation: 'ce-update-branding',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    info: { ...branding, helpMarkdown: undefined },
  })
  return branding
}

export default {
  normalizeBranding,
  renderHelp,
  promises: { getBranding, updateBranding },
}