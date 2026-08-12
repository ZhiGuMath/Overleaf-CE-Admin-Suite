import AuthorizationManager from '../Authorization/AuthorizationManager.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import { CeGroup } from '../../models/CeGroup.mjs'
import { CeMembership } from '../../models/CeMembership.mjs'
import Errors from '../Errors/Errors.js'

function getOrganizationId(req) {
  return req.params.organizationId || req.body.organizationId
}

async function ensureCanManageOrganization(req, res, next) {
  const userId = SessionManager.getLoggedInUserId(req.session)
  if (!userId) return next(new Errors.ForbiddenError('Login required'))
  if (await AuthorizationManager.promises.isUserSiteAdmin(userId)) return next()
  const organizationId = getOrganizationId(req)
  const membership = await CeMembership.findOne({
    organizationId,
    groupId: null,
    userId,
    status: 'active',
    role: { $in: ['organizationOwner', 'organizationAdmin'] },
  }).lean()
  if (membership) return next()
  return next(new Errors.ForbiddenError('Organization access denied'))
}

async function ensureCanManageGroup(req, res, next) {
  const userId = SessionManager.getLoggedInUserId(req.session)
  if (!userId) return next(new Errors.ForbiddenError('Login required'))
  if (await AuthorizationManager.promises.isUserSiteAdmin(userId)) return next()
  const groupId = req.params.groupId || req.body.groupId
  const group = await CeGroup.findById(groupId, { organizationId: 1 }).lean()
  if (!group) return next(new Errors.NotFoundError('Group not found'))
  const membership = await CeMembership.findOne({
    organizationId: group.organizationId,
    userId,
    status: 'active',
    $or: [
      {
        groupId: null,
        role: { $in: ['organizationOwner', 'organizationAdmin'] },
      },
      { groupId, role: 'groupAdmin' },
    ],
  }).lean()
  if (membership) return next()
  return next(new Errors.ForbiddenError('Group access denied'))
}

export default { ensureCanManageOrganization, ensureCanManageGroup }