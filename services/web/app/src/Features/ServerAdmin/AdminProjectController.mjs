import crypto from 'node:crypto'
import { expressify } from '@overleaf/promise-utils'
import AdminBulkJobManager from './AdminBulkJobManager.mjs'
import AdminProjectHandler from './AdminProjectHandler.mjs'
import Errors from '../Errors/Errors.js'
import ProjectGetter from '../Project/ProjectGetter.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'

const projectIdSchema = z.object({
  params: z.object({ projectId: zz.objectId() }),
})
const transferOwnershipSchema = z.object({
  params: z.object({ projectId: zz.objectId() }),
  body: z.object({ newOwnerEmail: z.string().max(254) }),
})
const deleteProjectSchema = z.object({
  params: z.object({ projectId: zz.objectId() }),
  body: z.object({ confirmName: z.string().max(255) }),
})
const bulkProjectSchema = z.object({
  body: z.object({
    action: z.enum(['archive', 'unarchive', 'transfer', 'delete']),
    projectIds: z.union([zz.objectId(), z.array(zz.objectId()).max(100)]),
    newOwnerEmail: z.string().max(254).optional(),
  }),
})
const executeBulkProjectSchema = z.object({
  body: bulkProjectSchema.shape.body.extend({
    confirm: z.literal('APPLY'),
    operationId: z.string().uuid(),
  }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ip: req.ip,
  }
}

async function index(req, res) {
  const result = await ProjectGetter.promises.getAdminProjects({
    search: req.query.search,
    ownerEmail: req.query.ownerEmail,
    page: req.query.page,
    limit: req.query.limit,
  })
  res.render('admin/projects', {
    title: 'Manage Projects',
    ...result,
    search: (req.query.search || '').trim(),
    ownerEmail: (req.query.ownerEmail || '').trim(),
    totalPages: Math.max(Math.ceil(result.total / result.limit), 1),
    bulkSelected: req.query.bulkSelected,
    bulkUpdated: req.query.bulkUpdated,
  })
}

async function show(req, res) {
  parseReq(req, projectIdSchema)
  const result = await AdminProjectHandler.promises.getProject(
    req.params.projectId
  )
  res.render('admin/project', { title: 'Manage Project', ...result })
}

async function transferOwnership(req, res) {
  parseReq(req, transferOwnershipSchema)
  await AdminProjectHandler.promises.transferOwnership(
    req.params.projectId,
    req.body.newOwnerEmail,
    getAuditLog(req)
  )
  res.redirect(`/admin/projects/${req.params.projectId}`)
}

async function deleteProject(req, res) {
  parseReq(req, deleteProjectSchema)
  const { project } = await AdminProjectHandler.promises.getProject(
    req.params.projectId
  )
  if (req.body.confirmName !== project.name) {
    throw new Errors.ForbiddenError('Project name confirmation did not match')
  }
  await AdminProjectHandler.promises.deleteProject(
    req.params.projectId,
    getAuditLog(req)
  )
  res.redirect('/admin/projects')
}

function normalizeProjectIds(projectIds) {
  return Array.isArray(projectIds) ? projectIds : [projectIds]
}

async function previewBulkProjects(req, res) {
  parseReq(req, bulkProjectSchema)
  if (req.body.action === 'transfer' && !req.body.newOwnerEmail?.trim()) {
    throw new Errors.InvalidError('New owner email is required')
  }
  const results = await AdminProjectHandler.promises.getBulkProjects(
    normalizeProjectIds(req.body.projectIds)
  )
  res.render('admin/projects-bulk-preview', {
    title: 'Confirm Bulk Project Operation',
    action: req.body.action,
    results,
    operationId: crypto.randomUUID(),
    newOwnerEmail: req.body.newOwnerEmail?.trim().toLowerCase(),
  })
}

async function executeBulkProjects(req, res) {
  parseReq(req, executeBulkProjectSchema)
  const auditLog = getAuditLog(req)
  const job = await AdminBulkJobManager.promises.addJob({
    type: 'projects',
    action: req.body.action,
    targetIds: normalizeProjectIds(req.body.projectIds),
    initiatorId: auditLog.initiatorId,
    ip: auditLog.ip,
    operationId: req.body.operationId,
    options: { newOwnerEmail: req.body.newOwnerEmail },
  })
  res.redirect(`/admin/bulk-jobs/${job.id}`)
}

export default {
  index: expressify(index),
  show: expressify(show),
  transferOwnership: expressify(transferOwnership),
  deleteProject: expressify(deleteProject),
  previewBulkProjects: expressify(previewBulkProjects),
  executeBulkProjects: expressify(executeBulkProjects),
}
