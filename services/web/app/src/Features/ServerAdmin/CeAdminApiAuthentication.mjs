import { CeAdminApiToken } from '../../models/CeAdminApiToken.mjs'
import UserGetter from '../User/UserGetter.mjs'
import CeAdminApiTokenHandler from './CeAdminApiTokenHandler.mjs'

function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } })
}

async function authenticate(req, res, next) {
  const match = /^Bearer ceat_([a-f0-9]{32})_([A-Za-z0-9_-]{40,})$/.exec(
    req.get('Authorization') || ''
  )
  if (!match) {
    return sendError(res, 401, 'invalid_token', 'The API token is invalid or expired')
  }
  const [, tokenId, secret] = match
  const token = await CeAdminApiToken.findOne({ tokenId }).lean()
  if (
    !token ||
    token.revokedAt ||
    token.expiresAt <= new Date() ||
    !CeAdminApiTokenHandler.secretsMatch(secret, token.secretHash)
  ) {
    return sendError(res, 401, 'invalid_token', 'The API token is invalid or expired')
  }
  const actor = await UserGetter.promises.getUser(token.createdBy, {
    _id: 1,
    isAdmin: 1,
    suspended: 1,
  })
  if (!actor?.isAdmin || actor.suspended) {
    return sendError(res, 401, 'invalid_token', 'The API token is invalid or expired')
  }
  await CeAdminApiToken.updateOne(
    { _id: token._id },
    { $set: { lastUsedAt: new Date() } }
  ).exec()
  req.adminApiToken = token
  req.adminApiActor = actor
  next()
}

function requireScope(scope) {
  return (req, res, next) => {
    if (!req.adminApiToken?.scopes?.includes(scope)) {
      return sendError(res, 403, 'insufficient_scope', 'The API token lacks the required scope')
    }
    next()
  }
}

export default { authenticate, requireScope }