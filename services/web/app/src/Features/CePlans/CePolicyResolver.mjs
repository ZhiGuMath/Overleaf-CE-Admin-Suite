import Settings from '@overleaf/settings'
import { Project } from '../../models/Project.mjs'
import { ProjectInvite } from '../../models/ProjectInvite.mjs'
import { CeMembership } from '../../models/CeMembership.mjs'
import { CePlan } from '../../models/CePlan.mjs'
import { CePlanAssignment } from '../../models/CePlanAssignment.mjs'
import { CeQuotaOverride } from '../../models/CeQuotaOverride.mjs'
import { db } from '../../infrastructure/mongodb.mjs'
import Errors from '../Errors/Errors.js'

const DEFAULT_QUOTAS = {
  users: null,
  projectsPerUser: null,
  collaboratorsPerProject: null,
  storageBytes: null,
  uploadBytes: Settings.maxUploadSize,
  compileTimeoutSeconds: Settings.defaultFeatures.compileTimeout,
  compileConcurrency: 1,
  compileRequestsPerMinute: null,
  historyRetentionDays: null,
}

function isActive(item, now = new Date()) {
  return (
    (!item.startsAt || item.startsAt <= now) &&
    (!item.expiresAt || item.expiresAt > now)
  )
}

function mergePolicy(policy, source) {
  if (!source) return policy
  return {
    quotas: { ...policy.quotas, ...(source.quotas || {}) },
    features: { ...policy.features, ...(source.features || {}) },
  }
}

async function getAssignment(subjectType, subjectId) {
  if (!subjectId) return null
  const assignment = await CePlanAssignment.findOne({
    subjectType,
    subjectId,
  }).lean()
  if (!assignment || !isActive(assignment)) return null
  return await CePlan.findOne({ _id: assignment.planId, enabled: true }).lean()
}

async function getOverride(subjectType, subjectId) {
  if (!subjectId) return null
  const overrides = await CeQuotaOverride.find({
    subjectType,
    subjectId,
  })
    .sort({ createdAt: 1 })
    .lean()
  return overrides
    .filter(item => isActive(item))
    .reduce(mergePolicy, { quotas: {}, features: {} })
}

async function getOrganizationIdForUser(userId) {
  const membership = await CeMembership.findOne({
    userId,
    status: 'active',
  })
    .sort({ role: 1 })
    .lean()
  return membership?.organizationId
}

async function getEffectivePolicy(userId) {
  const organizationId = await getOrganizationIdForUser(userId)
  const [defaultPlan, organizationPlan, userPlan, organizationOverride, userOverride] =
    await Promise.all([
      CePlan.findOne({ isDefault: true, enabled: true }).lean(),
      getAssignment('organization', organizationId),
      getAssignment('user', userId),
      getOverride('organization', organizationId),
      getOverride('user', userId),
    ])
  let policy = { quotas: { ...DEFAULT_QUOTAS }, features: {} }
  policy = mergePolicy(policy, defaultPlan)
  policy = mergePolicy(policy, organizationPlan)
  policy = mergePolicy(policy, organizationOverride)
  policy = mergePolicy(policy, userPlan)
  policy = mergePolicy(policy, userOverride)
  return { ...policy, organizationId }
}

function assertBelowLimit(current, limit, message) {
  if (limit != null && current >= limit) {
    throw new Errors.ForbiddenError(message)
  }
}

async function assertCanCreateUser() {
  const defaultPlan = await CePlan.findOne({
    isDefault: true,
    enabled: true,
  }).lean()
  const limit = defaultPlan?.quotas?.users
  if (limit == null) return
  const count = await db.users.countDocuments({})
  assertBelowLimit(count, limit, `User limit reached (${limit})`)
}

async function assertCanCreateProject(userId) {
  const policy = await getEffectivePolicy(userId)
  const count = await Project.countDocuments({ owner_ref: userId })
  assertBelowLimit(
    count,
    policy.quotas.projectsPerUser,
    `Project limit reached (${policy.quotas.projectsPerUser})`
  )
}

async function assertCanAddCollaborator(projectId, userId) {
  const project = await Project.findById(projectId, {
    owner_ref: 1,
    collaberator_refs: 1,
    reviewer_refs: 1,
    readOnly_refs: 1,
  }).lean()
  if (!project) throw new Errors.NotFoundError('Project not found')
  if (String(project.owner_ref) === String(userId)) return
  const existing = [
    ...(project.collaberator_refs || []),
    ...(project.reviewer_refs || []),
    ...(project.readOnly_refs || []),
  ]
  if (existing.some(id => String(id) === String(userId))) return
  const policy = await getEffectivePolicy(project.owner_ref)
  const inviteCount = await ProjectInvite.countDocuments({
    projectId,
    reusable: false,
    expires: { $gt: new Date() },
  })
  assertBelowLimit(
    new Set(existing.map(String)).size + inviteCount,
    policy.quotas.collaboratorsPerProject,
    `Collaborator limit reached (${policy.quotas.collaboratorsPerProject})`
  )
}

async function assertCanUpload(userId, bytes) {
  const policy = await getEffectivePolicy(userId)
  const limit = policy.quotas.uploadBytes
  if (limit != null && bytes > limit) {
    throw new Errors.ForbiddenError(`Upload exceeds the ${limit} byte limit`)
  }
}

async function getCompileLimits(userId) {
  const policy = await getEffectivePolicy(userId)
  return {
    timeout: policy.quotas.compileTimeoutSeconds,
    concurrency: policy.quotas.compileConcurrency,
    requestsPerMinute: policy.quotas.compileRequestsPerMinute,
  }
}

export default {
  promises: {
    getEffectivePolicy,
    assertCanCreateUser,
    assertCanCreateProject,
    assertCanAddCollaborator,
    assertCanUpload,
    getCompileLimits,
  },
}