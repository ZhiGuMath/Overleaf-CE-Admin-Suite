import { CeOrganization } from '../../models/CeOrganization.mjs'
import { CeInstitution } from '../../models/CeInstitution.mjs'
import { CeGroup } from '../../models/CeGroup.mjs'
import { CeMembership } from '../../models/CeMembership.mjs'
import { CeGroupProject } from '../../models/CeGroupProject.mjs'
import { CeAuditLogEntry } from '../../models/CeAuditLogEntry.mjs'
import CeGroupProjectAccessSync from './CeGroupProjectAccessSync.mjs'
import UserGetter from '../User/UserGetter.mjs'
import ProjectGetter from '../Project/ProjectGetter.mjs'
import Errors from '../Errors/Errors.js'

async function audit(operation, auditLog, details = {}) {
  await CeAuditLogEntry.create({
    operation,
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    ...details,
  })
}

async function getOrganization(organizationId) {
  const organization = await CeOrganization.findById(organizationId).lean()
  if (!organization) throw new Errors.NotFoundError('Organization not found')
  return organization
}

async function getGroup(groupId) {
  const group = await CeGroup.findById(groupId).lean()
  if (!group) throw new Errors.NotFoundError('Group not found')
  return group
}

async function listOrganizations() {
  const [organizations, institutions] = await Promise.all([
    CeOrganization.find({}).sort({ name: 1 }).lean(),
    CeInstitution.find({}).sort({ name: 1 }).lean(),
  ])
  return { organizations, institutions }
}

async function createInstitution(attributes, auditLog) {
  const institution = await CeInstitution.create(attributes)
  await audit('ce-create-institution', auditLog, {
    info: { institutionId: institution._id, name: institution.name },
  })
  return institution
}

async function createOrganization(attributes, auditLog) {
  const owner = await UserGetter.promises.getUser(attributes.ownerId, { _id: 1 })
  if (!owner) throw new Errors.NotFoundError('Organization owner not found')
  const organization = await CeOrganization.create(attributes)
  await CeMembership.create({
    organizationId: organization._id,
    userId: owner._id,
    role: 'organizationOwner',
  })
  await audit('ce-create-organization', auditLog, {
    organizationId: organization._id,
    userId: owner._id,
    info: { name: organization.name },
  })
  return organization
}

async function updateOrganization(organizationId, attributes, auditLog) {
  const organization = await CeOrganization.findByIdAndUpdate(
    organizationId,
    { $set: attributes },
    { new: true, runValidators: true }
  ).lean()
  if (!organization) throw new Errors.NotFoundError('Organization not found')
  await audit('ce-update-organization', auditLog, {
    organizationId,
    info: { changedFields: Object.keys(attributes) },
  })
  return organization
}

async function getOrganizationDetails(organizationId) {
  const organization = await getOrganization(organizationId)
  const [institution, groups, memberships] = await Promise.all([
    organization.institutionId
      ? CeInstitution.findById(organization.institutionId).lean()
      : null,
    CeGroup.find({ organizationId }).sort({ name: 1 }).lean(),
    CeMembership.find({ organizationId }).sort({ createdAt: 1 }).lean(),
  ])
  const userIdsByValue = new Map(
    memberships.map(item => [String(item.userId), item.userId])
  )
  const userIds = [...userIdsByValue.values()]
  const users = userIds.length
    ? await UserGetter.promises.getUsers(
        { _id: { $in: userIds } },
        { _id: 1, email: 1, first_name: 1, last_name: 1 }
      )
    : []
  return {
    organization,
    institution,
    groups,
    memberships,
    users: new Map(users.map(user => [String(user._id), user])),
  }
}

async function createGroup(organizationId, attributes, auditLog) {
  await getOrganization(organizationId)
  const group = await CeGroup.create({ organizationId, ...attributes })
  await audit('ce-create-group', auditLog, {
    organizationId,
    groupId: group._id,
    info: { name: group.name },
  })
  return group
}

async function updateGroup(groupId, attributes, auditLog) {
  const group = await CeGroup.findByIdAndUpdate(
    groupId,
    { $set: attributes },
    { new: true, runValidators: true }
  ).lean()
  if (!group) throw new Errors.NotFoundError('Group not found')
  await audit('ce-update-group', auditLog, {
    organizationId: group.organizationId,
    groupId,
    info: { changedFields: Object.keys(attributes) },
  })
  return group
}

async function getGroupDetails(groupId) {
  const group = await getGroup(groupId)
  const [organization, memberships, bindings] = await Promise.all([
    getOrganization(group.organizationId),
    CeMembership.find({ groupId }).sort({ createdAt: 1 }).lean(),
    CeGroupProject.find({ groupId }).sort({ createdAt: 1 }).lean(),
  ])
  const userIds = memberships.map(item => item.userId)
  const projectIds = bindings.map(item => item.projectId)
  const [users, projects] = await Promise.all([
    userIds.length
      ? UserGetter.promises.getUsers(
          { _id: { $in: userIds } },
          { _id: 1, email: 1, first_name: 1, last_name: 1 }
        )
      : [],
    projectIds.length
      ? Promise.all(
          projectIds.map(projectId =>
            ProjectGetter.promises.getProject(projectId, {
              _id: 1,
              name: 1,
              owner_ref: 1,
            })
          )
        )
      : [],
  ])
  return {
    organization,
    group,
    memberships,
    bindings,
    users: new Map(users.map(user => [String(user._id), user])),
    projects: new Map(projects.map(project => [String(project._id), project])),
  }
}

async function addMember(
  { organizationId, groupId = null, email, role },
  auditLog
) {
  const organization = await getOrganization(organizationId)
  if (groupId) {
    const group = await getGroup(groupId)
    if (String(group.organizationId) !== String(organization._id)) {
      throw new Errors.InvalidError('Group does not belong to organization')
    }
  }
  const user = await UserGetter.promises.getUserByAnyEmail(email, {
    _id: 1,
    email: 1,
  })
  if (!user) throw new Errors.NotFoundError(`User not found: ${email}`)
  const membership = await CeMembership.findOneAndUpdate(
    { organizationId, groupId, userId: user._id },
    { $set: { role, status: 'active' } },
    { new: true, upsert: true, runValidators: true }
  )
  if (groupId) {
    await CeGroupProjectAccessSync.promises.syncMembership({
      membershipId: membership._id,
      initiatorId: auditLog.initiatorId,
    })
  }
  await audit('ce-add-member', auditLog, {
    organizationId,
    groupId,
    userId: user._id,
    info: { role },
  })
  return membership
}

async function removeMember(membershipId, auditLog) {
  const membership = await CeMembership.findById(membershipId).lean()
  if (!membership) throw new Errors.NotFoundError('Membership not found')
  if (membership.role === 'organizationOwner') {
    throw new Errors.ForbiddenError('The organization owner cannot be removed')
  }
  await CeMembership.deleteOne({ _id: membershipId })
  if (membership.groupId) {
    const bindings = await CeGroupProject.find(
      { groupId: membership.groupId },
      { projectId: 1 }
    ).lean()
    for (const binding of bindings) {
      await CeGroupProjectAccessSync.promises.reconcileUserProject({
        userId: membership.userId,
        projectId: binding.projectId,
        initiatorId: auditLog.initiatorId,
      })
    }
  }
  await audit('ce-remove-member', auditLog, {
    organizationId: membership.organizationId,
    groupId: membership.groupId,
    userId: membership.userId,
    info: { role: membership.role },
  })
}

async function addGroupProject(
  { organizationId, groupId, projectId, privilegeLevel },
  auditLog
) {
  const group = await getGroup(groupId)
  if (String(group.organizationId) !== String(organizationId)) {
    throw new Errors.InvalidError('Group does not belong to organization')
  }
  const project = await ProjectGetter.promises.getProject(projectId, {
    _id: 1,
    name: 1,
  })
  if (!project) throw new Errors.NotFoundError('Project not found')
  const binding = await CeGroupProject.findOneAndUpdate(
    { groupId, projectId },
    { $set: { organizationId, privilegeLevel } },
    { new: true, upsert: true, runValidators: true }
  )
  await CeGroupProjectAccessSync.promises.syncGroupProject({
    groupProjectId: binding._id,
    initiatorId: auditLog.initiatorId,
  })
  await audit('ce-add-group-project', auditLog, {
    organizationId,
    groupId,
    projectId,
    info: { privilegeLevel, projectName: project.name },
  })
  return binding
}

async function removeGroupProject(groupProjectId, auditLog) {
  const binding = await CeGroupProject.findById(groupProjectId).lean()
  if (!binding) throw new Errors.NotFoundError('Group project not found')
  const memberships = await CeMembership.find(
    { groupId: binding.groupId, status: 'active' },
    { userId: 1 }
  ).lean()
  await CeGroupProject.deleteOne({ _id: groupProjectId })
  for (const membership of memberships) {
    await CeGroupProjectAccessSync.promises.reconcileUserProject({
      userId: membership.userId,
      projectId: binding.projectId,
      initiatorId: auditLog.initiatorId,
    })
  }
  await audit('ce-remove-group-project', auditLog, {
    organizationId: binding.organizationId,
    groupId: binding.groupId,
    projectId: binding.projectId,
    info: { privilegeLevel: binding.privilegeLevel },
  })
}

export default {
  promises: {
    listOrganizations,
    createInstitution,
    createOrganization,
    updateOrganization,
    getOrganization,
    getOrganizationDetails,
    createGroup,
    updateGroup,
    getGroup,
    getGroupDetails,
    addMember,
    removeMember,
    addGroupProject,
    removeGroupProject,
  },
}