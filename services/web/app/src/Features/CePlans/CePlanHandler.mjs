import { CePlan } from '../../models/CePlan.mjs'
import { CePlanAssignment } from '../../models/CePlanAssignment.mjs'
import { CeQuotaOverride } from '../../models/CeQuotaOverride.mjs'
import { CeOrganization } from '../../models/CeOrganization.mjs'
import UserGetter from '../User/UserGetter.mjs'
import Errors from '../Errors/Errors.js'

async function list() {
  const [plans, assignments, overrides, organizations] = await Promise.all([
    CePlan.find({}).sort({ isDefault: -1, name: 1 }).lean(),
    CePlanAssignment.find({}).sort({ updatedAt: -1 }).lean(),
    CeQuotaOverride.find({}).sort({ updatedAt: -1 }).lean(),
    CeOrganization.find({}).sort({ name: 1 }).lean(),
  ])
  return { plans, assignments, overrides, organizations }
}

async function createPlan(attributes) {
  if (attributes.isDefault) {
    await CePlan.updateMany({}, { $set: { isDefault: false } })
  }
  return await CePlan.create(attributes)
}

async function updatePlan(planId, attributes) {
  if (attributes.isDefault) {
    await CePlan.updateMany(
      { _id: { $ne: planId } },
      { $set: { isDefault: false } }
    )
  }
  const plan = await CePlan.findByIdAndUpdate(
    planId,
    { $set: attributes },
    { new: true, runValidators: true }
  ).lean()
  if (!plan) throw new Errors.NotFoundError('Plan not found')
  return plan
}

async function resolveSubject(subjectType, subject) {
  if (subjectType === 'organization') {
    const organization = await CeOrganization.findById(subject).lean()
    if (!organization) throw new Errors.NotFoundError('Organization not found')
    return organization._id
  }
  const user = await UserGetter.promises.getUserByAnyEmail(subject, { _id: 1 })
  if (!user) throw new Errors.NotFoundError('User not found')
  return user._id
}

async function assignPlan(
  { subjectType, subject, planId, expiresAt },
  initiatorId
) {
  const [subjectId, plan] = await Promise.all([
    resolveSubject(subjectType, subject),
    CePlan.findById(planId).lean(),
  ])
  if (!plan) throw new Errors.NotFoundError('Plan not found')
  return await CePlanAssignment.findOneAndUpdate(
    { subjectType, subjectId },
    {
      $set: {
        planId,
        expiresAt: expiresAt || undefined,
        assignedBy: initiatorId,
      },
    },
    { new: true, upsert: true, runValidators: true }
  )
}

async function setOverride(attributes, initiatorId) {
  const subjectId = await resolveSubject(
    attributes.subjectType,
    attributes.subject
  )
  return await CeQuotaOverride.create({
    subjectType: attributes.subjectType,
    subjectId,
    quotas: attributes.quotas,
    features: attributes.features,
    expiresAt: attributes.expiresAt || undefined,
    reason: attributes.reason,
    assignedBy: initiatorId,
  })
}

async function deleteOverride(overrideId) {
  const result = await CeQuotaOverride.deleteOne({ _id: overrideId })
  if (!result.deletedCount) throw new Errors.NotFoundError('Override not found')
}

export default {
  promises: { list, createPlan, updatePlan, assignPlan, setOverride, deleteOverride },
}