import CollaboratorsHandler from '../Collaborators/CollaboratorsHandler.mjs'
import PrivilegeLevels from '../Authorization/PrivilegeLevels.mjs'
import { Project } from '../../models/Project.mjs'
import { CeMembership } from '../../models/CeMembership.mjs'
import { CeGroupProject } from '../../models/CeGroupProject.mjs'
import { CeProjectAccessGrant } from '../../models/CeProjectAccessGrant.mjs'
import Errors from '../Errors/Errors.js'

const PRIVILEGE_WEIGHT = {
  [PrivilegeLevels.READ_ONLY]: 1,
  [PrivilegeLevels.READ_AND_WRITE]: 2,
}

function getProjectPrivilege(project, userId) {
  const targetId = String(userId)
  if (String(project.owner_ref) === targetId) return PrivilegeLevels.OWNER
  if (project.collaberator_refs?.some(id => String(id) === targetId)) {
    return PrivilegeLevels.READ_AND_WRITE
  }
  if (project.reviewer_refs?.some(id => String(id) === targetId)) {
    return PrivilegeLevels.REVIEW
  }
  if (project.readOnly_refs?.some(id => String(id) === targetId)) {
    return PrivilegeLevels.READ_ONLY
  }
  return PrivilegeLevels.NONE
}

function getEffectivePrivilege(sources) {
  return sources.reduce(
    (current, source) =>
      PRIVILEGE_WEIGHT[source.privilegeLevel] > PRIVILEGE_WEIGHT[current]
        ? source.privilegeLevel
        : current,
    PrivilegeLevels.READ_ONLY
  )
}

async function applyPrivilege({ projectId, initiatorId, userId, current, next }) {
  if (current === next) return
  if (next === PrivilegeLevels.NONE) {
    await CollaboratorsHandler.promises.removeUserFromProject(projectId, userId)
    return
  }
  if (current === PrivilegeLevels.NONE) {
    await CollaboratorsHandler.promises.addUserIdToProject(
      projectId,
      initiatorId,
      userId,
      next
    )
    return
  }
  await CollaboratorsHandler.promises.setCollaboratorPrivilegeLevel(
    projectId,
    userId,
    next
  )
}

async function getSources(userId, projectId) {
  const memberships = await CeMembership.find(
    { userId, groupId: { $ne: null }, status: 'active' },
    { groupId: 1 }
  ).lean()
  if (!memberships.length) return []
  const groupIds = memberships.map(membership => membership.groupId)
  const bindings = await CeGroupProject.find(
    { groupId: { $in: groupIds }, projectId },
    { groupId: 1, privilegeLevel: 1 }
  ).lean()
  return bindings.map(binding => ({
    groupId: binding.groupId,
    privilegeLevel: binding.privilegeLevel,
  }))
}

async function reconcileUserProject({ userId, projectId, initiatorId }) {
  const project = await Project.findById(projectId, {
    owner_ref: 1,
    collaberator_refs: 1,
    reviewer_refs: 1,
    readOnly_refs: 1,
  }).lean()
  if (!project) throw new Errors.NotFoundError('Project not found')

  const currentPrivilege = getProjectPrivilege(project, userId)
  if (currentPrivilege === PrivilegeLevels.OWNER) {
    return { status: 'owner', privilegeLevel: PrivilegeLevels.OWNER }
  }

  const sources = await getSources(userId, projectId)
  let grant = await CeProjectAccessGrant.findOne({ userId, projectId })

  if (!sources.length) {
    if (!grant) {
      return { status: 'unchanged', privilegeLevel: currentPrivilege }
    }
    if (currentPrivilege !== grant.appliedPrivilegeLevel) {
      grant.status = 'drifted'
      grant.reconciledAt = new Date()
      await grant.save()
      return { status: 'drifted', privilegeLevel: currentPrivilege }
    }
    await applyPrivilege({
      projectId,
      initiatorId,
      userId,
      current: currentPrivilege,
      next: grant.previousPrivilegeLevel,
    })
    await CeProjectAccessGrant.deleteOne({ _id: grant._id })
    return { status: 'restored', privilegeLevel: grant.previousPrivilegeLevel }
  }

  const effectivePrivilege = getEffectivePrivilege(sources)
  if (!grant) {
    grant = new CeProjectAccessGrant({
      userId,
      projectId,
      previousPrivilegeLevel: currentPrivilege,
    })
  } else if (
    currentPrivilege !== grant.appliedPrivilegeLevel &&
    currentPrivilege !== effectivePrivilege
  ) {
    grant.sources = sources
    grant.status = 'drifted'
    grant.reconciledAt = new Date()
    await grant.save()
    return { status: 'drifted', privilegeLevel: currentPrivilege }
  }

  await applyPrivilege({
    projectId,
    initiatorId,
    userId,
    current: currentPrivilege,
    next: effectivePrivilege,
  })
  grant.sources = sources
  grant.appliedPrivilegeLevel = effectivePrivilege
  grant.status = 'active'
  grant.lastError = undefined
  grant.reconciledAt = new Date()
  await grant.save()
  return { status: 'active', privilegeLevel: effectivePrivilege }
}

async function syncMembership({ membershipId, initiatorId }) {
  const membership = await CeMembership.findById(membershipId).lean()
  if (!membership?.groupId) return []
  const bindings = await CeGroupProject.find(
    { groupId: membership.groupId },
    { projectId: 1 }
  ).lean()
  const results = []
  for (const binding of bindings) {
    results.push(
      await reconcileUserProject({
        userId: membership.userId,
        projectId: binding.projectId,
        initiatorId,
      })
    )
  }
  return results
}

async function syncGroupProject({ groupProjectId, initiatorId }) {
  const binding = await CeGroupProject.findById(groupProjectId).lean()
  if (!binding) return []
  const memberships = await CeMembership.find(
    { groupId: binding.groupId, status: 'active' },
    { userId: 1 }
  ).lean()
  const results = []
  for (const membership of memberships) {
    results.push(
      await reconcileUserProject({
        userId: membership.userId,
        projectId: binding.projectId,
        initiatorId,
      })
    )
  }
  return results
}

export default {
  promises: { reconcileUserProject, syncMembership, syncGroupProject },
}