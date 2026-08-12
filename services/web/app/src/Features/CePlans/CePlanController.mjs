import { expressify } from '@overleaf/promise-utils'
import CePlanHandler from './CePlanHandler.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'

const quotaFields = [
  'users',
  'projectsPerUser',
  'collaboratorsPerProject',
  'storageBytes',
  'uploadBytes',
  'compileTimeoutSeconds',
  'compileConcurrency',
  'compileRequestsPerMinute',
  'historyRetentionDays',
]
const planBody = z.object({
  name: z.string().trim().min(1).max(255),
  code: z.string().trim().regex(/^[a-z0-9][a-z0-9-]*$/),
  description: z.string().max(2000),
  isDefault: z.enum(['true', 'false']),
  enabled: z.enum(['true', 'false']),
  quotas: z.string().max(10000),
  features: z.string().max(10000),
})
const createPlanSchema = z.object({ body: planBody })
const updatePlanSchema = z.object({
  params: z.object({ planId: zz.objectId() }),
  body: planBody,
})
const assignmentSchema = z.object({
  body: z.object({
    subjectType: z.enum(['organization', 'user']),
    subject: z.string().trim().min(1).max(254),
    planId: zz.objectId(),
    expiresAt: z.string().max(64),
  }),
})
const overrideSchema = z.object({
  body: z.object({
    subjectType: z.enum(['organization', 'user']),
    subject: z.string().trim().min(1).max(254),
    quotas: z.string().max(10000),
    features: z.string().max(10000),
    expiresAt: z.string().max(64),
    reason: z.string().max(2000),
  }),
})
const deleteOverrideSchema = z.object({
  params: z.object({ overrideId: zz.objectId() }),
})

function parseObject(value, allowedFields = null) {
  const object = value.trim() ? JSON.parse(value) : {}
  if (!object || Array.isArray(object) || typeof object !== 'object') {
    throw new Error('Expected a JSON object')
  }
  if (allowedFields) {
    return Object.fromEntries(
      Object.entries(object).filter(([key]) => allowedFields.includes(key))
    )
  }
  return object
}

function getPlanAttributes(body) {
  return {
    name: body.name,
    code: body.code,
    description: body.description,
    isDefault: body.isDefault === 'true',
    enabled: body.enabled === 'true',
    quotas: parseObject(body.quotas, quotaFields),
    features: parseObject(body.features),
  }
}

async function index(req, res) {
  const result = await CePlanHandler.promises.list()
  res.render('admin/ce-plans', { title: 'Plans and Quotas', ...result })
}

async function createPlan(req, res) {
  parseReq(req, createPlanSchema)
  await CePlanHandler.promises.createPlan(getPlanAttributes(req.body))
  res.redirect('/admin/plans')
}

async function updatePlan(req, res) {
  parseReq(req, updatePlanSchema)
  await CePlanHandler.promises.updatePlan(
    req.params.planId,
    getPlanAttributes(req.body)
  )
  res.redirect('/admin/plans')
}

async function assignPlan(req, res) {
  parseReq(req, assignmentSchema)
  await CePlanHandler.promises.assignPlan(
    {
      ...req.body,
      expiresAt: req.body.expiresAt ? new Date(req.body.expiresAt) : undefined,
    },
    SessionManager.getLoggedInUserId(req.session)
  )
  res.redirect('/admin/plans')
}

async function setOverride(req, res) {
  parseReq(req, overrideSchema)
  await CePlanHandler.promises.setOverride(
    {
      ...req.body,
      quotas: parseObject(req.body.quotas, quotaFields),
      features: parseObject(req.body.features),
      expiresAt: req.body.expiresAt ? new Date(req.body.expiresAt) : undefined,
    },
    SessionManager.getLoggedInUserId(req.session)
  )
  res.redirect('/admin/plans')
}

async function deleteOverride(req, res) {
  parseReq(req, deleteOverrideSchema)
  await CePlanHandler.promises.deleteOverride(req.params.overrideId)
  res.redirect('/admin/plans')
}

export default {
  index: expressify(index),
  createPlan: expressify(createPlan),
  updatePlan: expressify(updatePlan),
  assignPlan: expressify(assignPlan),
  setOverride: expressify(setOverride),
  deleteOverride: expressify(deleteOverride),
}