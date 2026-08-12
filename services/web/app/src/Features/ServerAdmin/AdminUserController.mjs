import crypto from 'node:crypto'
import { expressify } from '@overleaf/promise-utils'
import AdminBulkJobManager from './AdminBulkJobManager.mjs'
import AdminUserHandler from './AdminUserHandler.mjs'
import Errors from '../Errors/Errors.js'
import SessionManager from '../Authentication/SessionManager.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'
import UserGetter from '../User/UserGetter.mjs'
import UserSessionsManager from '../User/UserSessionsManager.mjs'
import UserUpdater from '../User/UserUpdater.mjs'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'
import { sanitizeControlCharacters } from '../../infrastructure/Sanitize.mjs'

const userIdSchema = z.object({
  params: z.object({ userId: zz.objectId() }),
})
const updateProfileSchema = z.object({
  params: z.object({ userId: zz.objectId() }),
  body: z.object({
    first_name: z.string().max(255),
    last_name: z.string().max(255),
    email: z.string().max(254),
  }),
})
const setPasswordSchema = z.object({
  params: z.object({ userId: zz.objectId() }),
  body: z.object({ password: z.string().min(1) }),
})
const setAdminSchema = z.object({
  params: z.object({ userId: zz.objectId() }),
  body: z.object({ isAdmin: z.enum(['true', 'false']) }),
})
const deleteUserSchema = z.object({
  params: z.object({ userId: zz.objectId() }),
  body: z.object({ confirmEmail: z.string().max(254) }),
})
const managedSessionSchema = z.object({
  params: z.object({
    userId: zz.objectId(),
    managementId: z.string().regex(/^[a-f0-9]{24}$/),
  }),
})
const bulkUserSchema = z.object({
  body: z.object({
    action: z.enum(['suspend', 'unsuspend', 'clear-sessions', 'delete']),
    userIds: z.union([zz.objectId(), z.array(zz.objectId()).max(100)]),
  }),
})
const executeBulkUserSchema = z.object({
  body: bulkUserSchema.shape.body.extend({
    confirm: z.literal('APPLY'),
    operationId: z.string().uuid(),
  }),
})

function getAuditLog(req) {
  const initiatorId = SessionManager.getLoggedInUserId(req.session)
  const userAgent = sanitizeControlCharacters(
    req.get('User-Agent') || ''
  ).slice(0, 512)
  return {
    initiatorId,
    ip: req.ip,
    ipAddress: req.ip,
    info: {
      adminAction: true,
      userAgent,
    },
  }
}

function ensureNotCurrentUser(req, message) {
  const currentUserId = SessionManager.getLoggedInUserId(req.session)
  if (currentUserId?.toString() === req.params.userId) {
    throw new Errors.ForbiddenError(message)
  }
}

async function index(req, res) {
  const result = await UserGetter.promises.getAdminUsers({
    search: req.query.search,
    page: req.query.page,
    limit: req.query.limit,
  })
  res.render('admin/users', {
    title: 'Manage Users',
    users: result.users,
    search: (req.query.search || '').trim(),
    page: result.page,
    limit: result.limit,
    total: result.total,
    totalPages: Math.max(Math.ceil(result.total / result.limit), 1),
    bulkSelected: req.query.bulkSelected,
    bulkUpdated: req.query.bulkUpdated,
  })
}

async function show(req, res) {
  parseReq(req, userIdSchema)
  const user = await AdminUserHandler.promises.getUser(req.params.userId)
  const sessions = await UserSessionsManager.promises.getManagedSessions(user)
  res.render('admin/user', { title: 'Manage User', user, sessions })
}

async function updateProfile(req, res) {
  parseReq(req, updateProfileSchema)
  await AdminUserHandler.promises.updateProfile(
    req.params.userId,
    {
      firstName: req.body.first_name,
      lastName: req.body.last_name,
      email: req.body.email,
    },
    getAuditLog(req)
  )
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function suspend(req, res) {
  parseReq(req, userIdSchema)
  ensureNotCurrentUser(req, 'Administrators cannot suspend themselves')
  await UserUpdater.promises.suspendUser(req.params.userId, getAuditLog(req))
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function unsuspend(req, res) {
  parseReq(req, userIdSchema)
  await UserUpdater.promises.unsuspendUser(req.params.userId, getAuditLog(req))
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function clearSessions(req, res) {
  parseReq(req, userIdSchema)
  const user = await UserGetter.promises.getUser(req.params.userId, { _id: 1 })
  if (!user) {
    throw new Errors.NotFoundError('User not found')
  }
  const sessionCount =
    await UserSessionsManager.promises.removeSessionsFromRedis(user)
  const auditLog = getAuditLog(req)
  await UserAuditLogHandler.promises.addEntry(
    user._id,
    'admin-clear-sessions',
    auditLog.initiatorId,
    auditLog.ip,
    { ...auditLog.info, sessionCount }
  )
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function clearManagedSession(req, res) {
  parseReq(req, managedSessionSchema)
  const user = await UserGetter.promises.getUser(req.params.userId, { _id: 1 })
  if (!user) {
    throw new Errors.NotFoundError('User not found')
  }
  const removed = await UserSessionsManager.promises.removeManagedSession(
    user,
    req.params.managementId
  )
  if (!removed) {
    throw new Errors.NotFoundError('Session not found')
  }
  const auditLog = getAuditLog(req)
  await UserAuditLogHandler.promises.addEntry(
    user._id,
    'admin-clear-session',
    auditLog.initiatorId,
    auditLog.ip,
    { ...auditLog.info, managementId: req.params.managementId }
  )
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function retainManagedSession(req, res) {
  parseReq(req, managedSessionSchema)
  const user = await UserGetter.promises.getUser(req.params.userId, { _id: 1 })
  if (!user) {
    throw new Errors.NotFoundError('User not found')
  }
  const sessionCount =
    await UserSessionsManager.promises.removeManagedSessionsExcept(
      user,
      req.params.managementId
    )
  if (sessionCount == null) {
    throw new Errors.NotFoundError('Session not found')
  }
  const auditLog = getAuditLog(req)
  await UserAuditLogHandler.promises.addEntry(
    user._id,
    'admin-retain-session',
    auditLog.initiatorId,
    auditLog.ip,
    {
      ...auditLog.info,
      managementId: req.params.managementId,
      sessionCount,
    }
  )
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function setPassword(req, res) {
  parseReq(req, setPasswordSchema)
  await AdminUserHandler.promises.setPassword(
    req.params.userId,
    req.body.password,
    getAuditLog(req)
  )
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function unlockUser(req, res) {
  parseReq(req, userIdSchema)
  await AdminUserHandler.promises.unlockUser(
    req.params.userId,
    getAuditLog(req)
  )
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function setAdmin(req, res) {
  parseReq(req, setAdminSchema)
  ensureNotCurrentUser(
    req,
    'Administrators cannot change their own administrator role'
  )
  await AdminUserHandler.promises.setAdmin(
    req.params.userId,
    req.body.isAdmin === 'true',
    getAuditLog(req)
  )
  res.redirect(`/admin/users/${req.params.userId}`)
}

async function deleteUser(req, res) {
  parseReq(req, deleteUserSchema)
  ensureNotCurrentUser(req, 'Administrators cannot delete themselves')
  const user = await AdminUserHandler.promises.getUser(req.params.userId)
  if (req.body.confirmEmail?.trim().toLowerCase() !== user.email) {
    throw new Errors.ForbiddenError('Email confirmation did not match')
  }
  await AdminUserHandler.promises.deleteUser(
    req.params.userId,
    getAuditLog(req)
  )
  res.redirect('/admin/users')
}

function normalizeUserIds(userIds) {
  return Array.isArray(userIds) ? userIds : [userIds]
}

async function previewBulkUsers(req, res) {
  parseReq(req, bulkUserSchema)
  const userIds = normalizeUserIds(req.body.userIds)
  const users = await AdminUserHandler.promises.getBulkUsers(userIds)
  const currentUserId = SessionManager.getLoggedInUserId(req.session)
  if (users.some(user => String(user._id) === String(currentUserId))) {
    throw new Errors.ForbiddenError(
      'Bulk operations cannot include the current administrator'
    )
  }
  res.render('admin/users-bulk-preview', {
    title: 'Confirm Bulk User Operation',
    action: req.body.action,
    users,
    operationId: crypto.randomUUID(),
  })
}

async function executeBulkUsers(req, res) {
  parseReq(req, executeBulkUserSchema)
  const auditLog = getAuditLog(req)
  const job = await AdminBulkJobManager.promises.addJob({
    type: 'users',
    action: req.body.action,
    targetIds: normalizeUserIds(req.body.userIds),
    initiatorId: auditLog.initiatorId,
    ip: auditLog.ip,
    operationId: req.body.operationId,
  })
  res.redirect(`/admin/bulk-jobs/${job.id}`)
}

export default {
  index: expressify(index),
  show: expressify(show),
  updateProfile: expressify(updateProfile),
  suspend: expressify(suspend),
  unsuspend: expressify(unsuspend),
  clearSessions: expressify(clearSessions),
  clearManagedSession: expressify(clearManagedSession),
  retainManagedSession: expressify(retainManagedSession),
  setPassword: expressify(setPassword),
  unlockUser: expressify(unlockUser),
  setAdmin: expressify(setAdmin),
  deleteUser: expressify(deleteUser),
  previewBulkUsers: expressify(previewBulkUsers),
  executeBulkUsers: expressify(executeBulkUsers),
}
