import AuthenticationManager from '../Authentication/AuthenticationManager.mjs'
import Errors from '../Errors/Errors.js'
import LockManager from '../../infrastructure/LockManager.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'
import UserDeleter from '../User/UserDeleter.mjs'
import UserGetter from '../User/UserGetter.mjs'
import UserSessionsManager from '../User/UserSessionsManager.mjs'
import UserUpdater from '../User/UserUpdater.mjs'
import { db, ObjectId } from '../../infrastructure/mongodb.mjs'
import { sanitizeControlCharacters } from '../../infrastructure/Sanitize.mjs'

const ADMIN_LOCK_NAMESPACE = 'ce-admin-users'
const ADMIN_LOCK_ID = 'site-admin-role'

async function getUser(userId) {
  const user = await UserGetter.promises.getUser(userId, {
    _id: 1,
    email: 1,
    first_name: 1,
    last_name: 1,
    isAdmin: 1,
    suspended: 1,
    lastLoggedIn: 1,
    lastLoginIp: 1,
    loginCount: 1,
    failedLoginCount: 1,
    lastFailedLogin: 1,
    lockedAt: 1,
    signUpDate: 1,
  })
  if (!user) {
    throw new Errors.NotFoundError('User not found')
  }
  return user
}

async function updateProfile(userId, { firstName, lastName, email }, auditLog) {
  const user = await getUser(userId)
  const first_name = sanitizeControlCharacters(firstName || '').trim()
  const last_name = sanitizeControlCharacters(lastName || '').trim()
  if (first_name.length > 255 || last_name.length > 255) {
    throw new Error('name is too long')
  }

  const namesChanged =
    first_name !== (user.first_name || '') ||
    last_name !== (user.last_name || '')
  const normalizedEmail = email?.trim().toLowerCase()
  const emailChanged = normalizedEmail && normalizedEmail !== user.email
  let userChanged = false
  try {
    if (namesChanged) {
      await UserUpdater.promises.updateUser(userId, {
        $set: { first_name, last_name },
      })
      userChanged = true
      await UserAuditLogHandler.promises.addEntry(
        userId,
        'admin-update-profile',
        auditLog.initiatorId,
        auditLog.ip,
        { ...auditLog.info, changedFields: ['first_name', 'last_name'] }
      )
    }
    if (emailChanged) {
      await UserUpdater.promises.changeEmailAddress(userId, normalizedEmail, {
        initiatorId: auditLog.initiatorId,
        ipAddress: auditLog.ip,
        info: auditLog.info,
      })
      userChanged = true
    }
  } finally {
    if (userChanged) {
      await UserSessionsManager.promises.removeSessionsFromRedis({
        _id: userId,
      })
    }
  }
}

async function setPassword(userId, password, auditLog) {
  const user = await getUser(userId)
  await AuthenticationManager.promises.setUserPassword(user, password)
  try {
    await UserAuditLogHandler.promises.addEntry(
      userId,
      'admin-set-password',
      auditLog.initiatorId,
      auditLog.ip,
      auditLog.info
    )
  } finally {
    await UserSessionsManager.promises.removeSessionsFromRedis(user)
  }
}

async function unlockUser(userId, auditLog) {
  const user = await getUser(userId)
  await UserUpdater.promises.updateUser(userId, {
    $set: { failedLoginCount: 0 },
    $unset: { lockedAt: true, lastFailedLogin: true },
  })
  try {
    await UserAuditLogHandler.promises.addEntry(
      userId,
      'admin-unlock-account',
      auditLog.initiatorId,
      auditLog.ip,
      auditLog.info
    )
  } finally {
    await UserSessionsManager.promises.removeSessionsFromRedis(user)
  }
}

async function setAdmin(userId, isAdmin, auditLog) {
  await LockManager.promises.runWithLock(
    ADMIN_LOCK_NAMESPACE,
    ADMIN_LOCK_ID,
    async () => {
      const user = await getUser(userId)
      if (Boolean(user.isAdmin) === isAdmin) return

      if (!isAdmin) {
        const adminCount = await db.users.countDocuments({ isAdmin: true })
        if (adminCount <= 1) {
          throw new Errors.ForbiddenError(
            'The final administrator cannot be demoted'
          )
        }
      }

      await UserUpdater.promises.updateUser(userId, {
        $set: { isAdmin },
        ...(isAdmin ? {} : { $unset: { adminRoles: true } }),
      })
      try {
        await UserAuditLogHandler.promises.addEntry(
          userId,
          isAdmin ? 'admin-role-granted' : 'admin-role-revoked',
          auditLog.initiatorId,
          auditLog.ip,
          auditLog.info
        )
      } finally {
        await UserSessionsManager.promises.removeSessionsFromRedis(user)
      }
    }
  )
}

async function deleteUser(userId, auditLog) {
  await LockManager.promises.runWithLock(
    ADMIN_LOCK_NAMESPACE,
    ADMIN_LOCK_ID,
    async () => {
      const user = await getUser(userId)
      if (user.isAdmin) {
        throw new Errors.ForbiddenError(
          'Administrator accounts must be demoted before deletion'
        )
      }
      await UserDeleter.promises.deleteUser(userId, {
        deleterUser: { _id: auditLog.initiatorId },
        ipAddress: auditLog.ip,
        force: true,
        skipEmail: true,
      })
    }
  )
}

async function getBulkUsers(userIds) {
  const uniqueUserIds = [...new Set(userIds.map(String))]
  if (uniqueUserIds.length === 0 || uniqueUserIds.length > 100) {
    throw new Errors.InvalidError('Select between 1 and 100 users')
  }
  const users = await UserGetter.promises.getUsers(
    { _id: { $in: uniqueUserIds.map(userId => new ObjectId(userId)) } },
    {
      _id: 1,
      email: 1,
      first_name: 1,
      last_name: 1,
      isAdmin: 1,
      suspended: 1,
    }
  )
  if (users.length !== uniqueUserIds.length) {
    throw new Errors.NotFoundError('One or more users were not found')
  }
  return users
}

async function bulkUpdateUsers(userIds, action, auditLog, options = {}) {
  const users = await getBulkUsers(userIds)
  if (users.some(user => String(user._id) === String(auditLog.initiatorId))) {
    throw new Errors.ForbiddenError(
      'Bulk operations cannot include the current administrator'
    )
  }

  const results = []
  for (const [index, user] of users.entries()) {
    try {
      let skipped = false
      if (action === 'suspend' && !user.suspended) {
        await UserUpdater.promises.suspendUser(user._id, auditLog)
      } else if (action === 'unsuspend' && user.suspended) {
        await UserUpdater.promises.unsuspendUser(user._id, auditLog)
      } else if (action === 'clear-sessions') {
        const sessionCount =
          await UserSessionsManager.promises.removeSessionsFromRedis(user)
        await UserAuditLogHandler.promises.addEntry(
          user._id,
          'admin-clear-sessions',
          auditLog.initiatorId,
          auditLog.ip,
          { ...auditLog.info, sessionCount, bulkOperation: true }
        )
      } else if (action === 'delete') {
        await deleteUser(user._id, auditLog)
      } else {
        skipped = true
      }
      results.push({
        targetId: String(user._id),
        label: user.email,
        success: true,
        skipped,
      })
    } catch (error) {
      if (!options.continueOnError) throw error
      results.push({
        targetId: String(user._id),
        label: user.email,
        success: false,
        error: error.message,
      })
    }
    await options.onProgress?.(
      10 + Math.round(((index + 1) / users.length) * 85)
    )
  }
  return {
    selected: users.length,
    updated: results.filter(result => result.success && !result.skipped).length,
    failed: results.filter(result => !result.success).length,
    results,
  }
}

export default {
  promises: {
    getUser,
    getBulkUsers,
    bulkUpdateUsers,
    updateProfile,
    setPassword,
    unlockUser,
    setAdmin,
    deleteUser,
  },
}
