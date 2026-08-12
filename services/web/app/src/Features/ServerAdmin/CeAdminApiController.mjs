import { expressify } from '@overleaf/promise-utils'
import { parseReq, z } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'
import CeAdminApiTokenHandler from './CeAdminApiTokenHandler.mjs'
import CeAdminStatsApiHandler from './CeAdminStatsApiHandler.mjs'

const createSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(255),
    scope: z.literal('stats:read'),
    expiresInDays: z.coerce.number().int().min(1).max(365),
  }),
})
const revokeSchema = z.object({
  params: z.object({ tokenId: z.string().regex(/^[a-f0-9]{32}$/) }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

async function index(req, res) {
  const tokens = await CeAdminApiTokenHandler.promises.getTokens()
  const plaintextToken = req.session.ceAdminApiPlaintextToken
  delete req.session.ceAdminApiPlaintextToken
  res.render('admin/ce-api-tokens', {
    title: 'Administrator API Tokens',
    tokens,
    plaintextToken,
  })
}

async function createToken(req, res) {
  parseReq(req, createSchema)
  const result = await CeAdminApiTokenHandler.promises.createToken(
    {
      name: req.body.name,
      scopes: [req.body.scope],
      expiresInDays: req.body.expiresInDays,
    },
    getAuditLog(req)
  )
  req.session.ceAdminApiPlaintextToken = result.plaintext
  res.redirect('/admin/api-tokens')
}

async function revokeToken(req, res) {
  parseReq(req, revokeSchema)
  await CeAdminApiTokenHandler.promises.revokeToken(
    req.params.tokenId,
    getAuditLog(req)
  )
  res.redirect('/admin/api-tokens')
}

async function getStats(req, res) {
  const stats = await CeAdminStatsApiHandler.promises.getStats()
  UserAuditLogHandler.addEntryInBackground(
    req.adminApiActor._id,
    'admin-api-stats-read',
    req.adminApiActor._id,
    req.ip,
    {
      adminAction: true,
      apiAction: true,
      tokenId: req.adminApiToken.tokenId,
      scopes: req.adminApiToken.scopes,
      requestId: req.id,
    }
  )
  res.json(stats)
}

export default {
  createToken: expressify(createToken),
  getStats: expressify(getStats),
  index: expressify(index),
  revokeToken: expressify(revokeToken),
}