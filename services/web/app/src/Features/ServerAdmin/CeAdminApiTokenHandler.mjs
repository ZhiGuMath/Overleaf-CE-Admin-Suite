import crypto from 'node:crypto'
import { CeAdminApiToken } from '../../models/CeAdminApiToken.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'

function hashSecret(secret) {
  return crypto.createHash('sha256').update(secret).digest('hex')
}

function secretsMatch(secret, expectedHash) {
  const actual = Buffer.from(hashSecret(secret), 'hex')
  const expected = Buffer.from(expectedHash || '', 'hex')
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
}

async function createToken(attributes, auditLog) {
  const tokenId = crypto.randomBytes(16).toString('hex')
  const secret = crypto.randomBytes(32).toString('base64url')
  const token = await CeAdminApiToken.create({
    tokenId,
    name: attributes.name,
    secretHash: hashSecret(secret),
    secretPrefix: secret.slice(0, 8),
    scopes: attributes.scopes,
    createdBy: auditLog.initiatorId,
    expiresAt: new Date(
      Date.now() + attributes.expiresInDays * 24 * 60 * 60 * 1000
    ),
  })
  await UserAuditLogHandler.promises.addEntry(
    auditLog.initiatorId,
    'admin-api-token-created',
    auditLog.initiatorId,
    auditLog.ipAddress,
    { adminAction: true, tokenId, scopes: token.scopes }
  )
  return { token, plaintext: `ceat_${tokenId}_${secret}` }
}

async function getTokens() {
  return await CeAdminApiToken.find({})
    .select({ secretHash: 0 })
    .sort({ createdAt: -1 })
    .lean()
}

async function revokeToken(tokenId, auditLog) {
  const token = await CeAdminApiToken.findOneAndUpdate(
    { tokenId, revokedAt: { $exists: false } },
    { revokedAt: new Date(), revokedBy: auditLog.initiatorId },
    { new: true }
  )
  if (token) {
    await UserAuditLogHandler.promises.addEntry(
      auditLog.initiatorId,
      'admin-api-token-revoked',
      auditLog.initiatorId,
      auditLog.ipAddress,
      { adminAction: true, tokenId, scopes: token.scopes }
    )
  }
  return token
}

export default {
  hashSecret,
  secretsMatch,
  promises: { createToken, getTokens, revokeToken },
}