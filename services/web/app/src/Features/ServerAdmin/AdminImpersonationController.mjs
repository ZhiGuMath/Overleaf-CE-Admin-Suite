import { expressify, promisify } from '@overleaf/promise-utils'
import AuthenticationController from '../Authentication/AuthenticationController.mjs'
import Errors from '../Errors/Errors.js'
import SessionManager from '../Authentication/SessionManager.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'
import UserGetter from '../User/UserGetter.mjs'
import UserSessionsManager from '../User/UserSessionsManager.mjs'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'
import { sanitizeControlCharacters } from '../../infrastructure/Sanitize.mjs'

const startSchema = z.object({
  params: z.object({ userId: zz.objectId() }),
})

function serializeUser(user) {
  return new Promise((resolve, reject) => {
    AuthenticationController.serializeUser(user, (error, serializedUser) => {
      if (error) return reject(error)
      resolve(serializedUser)
    })
  })
}

async function saveSession(req) {
  await promisify(req.session.save.bind(req.session))()
}

function setSessionUser(req, user) {
  req.session.passport = { user }
  delete req.session.user
}

async function start(req, res) {
  parseReq(req, startSchema)
  if (req.session.adminImpersonation) {
    throw new Errors.ForbiddenError('An impersonation session is already active')
  }

  const admin = SessionManager.getSessionUser(req.session)
  const target = await UserGetter.promises.getUser(req.params.userId, {
    _id: 1,
    email: 1,
    first_name: 1,
    last_name: 1,
    isAdmin: 1,
    suspended: 1,
    analyticsId: 1,
    overleaf: 1,
  })
  if (!target) throw new Errors.NotFoundError('User not found')
  if (target.isAdmin) {
    throw new Errors.ForbiddenError('Administrators cannot impersonate other administrators')
  }
  if (target.suspended) {
    throw new Errors.ForbiddenError('Suspended users cannot be impersonated')
  }

  target._login_req_ip = req.ip
  target._login_req_user_agent = sanitizeControlCharacters(
    req.get('User-Agent') || ''
  ).slice(0, 512)
  const targetSessionUser = await serializeUser(target)
  req.session.adminImpersonation = {
    adminId: admin._id.toString(),
    targetUserId: target._id.toString(),
    startedAt: new Date().toISOString(),
  }
  setSessionUser(req, targetSessionUser)
  await saveSession(req)
  await UserSessionsManager.promises.untrackSession(admin, req.sessionID)
  await UserSessionsManager.promises.trackSession(target, req.sessionID)
  UserAuditLogHandler.addEntryInBackground(
    target._id,
    'admin-impersonation-start',
    admin._id,
    req.ip,
    { userAgent: target._login_req_user_agent }
  )
  res.redirect('/project')
}

async function exit(req, res) {
  const impersonation = req.session.adminImpersonation
  if (!impersonation) {
    throw new Errors.ForbiddenError('No impersonation session is active')
  }

  const target = SessionManager.getSessionUser(req.session)
  const admin = await UserGetter.promises.getUser(impersonation.adminId, {
    _id: 1,
    email: 1,
    first_name: 1,
    last_name: 1,
    isAdmin: 1,
    adminRoles: 1,
    analyticsId: 1,
    overleaf: 1,
  })
  if (!admin?.isAdmin) {
    throw new Errors.ForbiddenError('The original administrator is no longer authorized')
  }

  admin._login_req_ip = req.ip
  admin._login_req_user_agent = sanitizeControlCharacters(
    req.get('User-Agent') || ''
  ).slice(0, 512)
  const adminSessionUser = await serializeUser(admin)
  setSessionUser(req, adminSessionUser)
  delete req.session.adminImpersonation
  await saveSession(req)
  await UserSessionsManager.promises.untrackSession(target, req.sessionID)
  await UserSessionsManager.promises.trackSession(admin, req.sessionID)
  UserAuditLogHandler.addEntryInBackground(
    impersonation.targetUserId,
    'admin-impersonation-end',
    admin._id,
    req.ip,
    {
      startedAt: impersonation.startedAt,
      userAgent: admin._login_req_user_agent,
    }
  )
  res.redirect(`/admin/users/${impersonation.targetUserId}`)
}

export default {
  start: expressify(start),
  exit: expressify(exit),
}