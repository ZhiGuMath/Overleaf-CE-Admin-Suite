import { db, ObjectId } from '../../infrastructure/mongodb.mjs'
import UserGetter from '../User/UserGetter.mjs'

const SAFE_INFO_FIELDS = [
  'adminAction',
  'changedFields',
  'managementId',
  'sessionCount',
  'startedAt',
  'userAgent',
  'newSecondaryEmail',
  'newPrimaryEmail',
  'oldPrimaryEmail',
  'removedEmail',
  'projectId',
  'projectName',
  'previousOwnerId',
  'newOwnerId',
  'templateId',
  'templateName',
  'sourceProjectId',
  'apiAction',
  'tokenId',
  'scopes',
  'requestId',
]

function sanitizeInfo(info = {}) {
  return Object.fromEntries(
    SAFE_INFO_FIELDS.filter((field) => info[field] !== undefined).map(
      (field) => [field, info[field]]
    )
  )
}

async function getEntries({
  userEmail = '',
  operation = '',
  page = 1,
  limit = 50,
} = {}) {
  page = Math.max(Number.parseInt(page, 10) || 1, 1)
  limit = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100)
  userEmail = userEmail.trim().toLowerCase()
  operation = operation.trim()

  const query = {}
  if (userEmail) {
    const user = await UserGetter.promises.getUserByMainEmail(userEmail, {
      _id: 1,
    })
    if (!user) {
      return { entries: [], users: new Map(), total: 0, page, limit }
    }
    query.userId = user._id
  }
  if (operation) query.operation = operation

  const [rawEntries, total] = await Promise.all([
    db.userAuditLogEntries
      .find(query, {
        projection: {
          userId: 1,
          initiatorId: 1,
          ipAddress: 1,
          operation: 1,
          timestamp: 1,
          info: 1,
        },
      })
      .sort({ timestamp: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    db.userAuditLogEntries.countDocuments(query),
  ])

  const userIds = [
    ...new Set(
      rawEntries
        .flatMap((entry) => [entry.userId, entry.initiatorId])
        .filter(Boolean)
        .map((userId) => userId.toString())
    ),
  ].map((userId) => new ObjectId(userId))
  const userList = userIds.length
    ? await db.users
        .find(
          { _id: { $in: userIds } },
          { projection: { email: 1, first_name: 1, last_name: 1 } }
        )
        .toArray()
    : []
  const users = new Map(userList.map((user) => [user._id.toString(), user]))
  const entries = rawEntries.map((entry) => ({
    ...entry,
    info: sanitizeInfo(entry.info),
  }))

  return { entries, users, total, page, limit }
}

export default { promises: { getEntries } }
