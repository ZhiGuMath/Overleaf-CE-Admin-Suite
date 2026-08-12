import Errors from '../Errors/Errors.js'
import { Project } from '../../models/Project.mjs'
import { CeTemplate } from '../../models/CeTemplate.mjs'
import ProjectDuplicator from '../Project/ProjectDuplicator.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'

async function audit(operation, auditLog, template, extra = {}) {
  await UserAuditLogHandler.promises.addEntry(
    auditLog.initiatorId,
    operation,
    auditLog.initiatorId,
    auditLog.ipAddress,
    {
      templateId: String(template._id),
      templateName: template.name,
      sourceProjectId: String(template.sourceProjectId),
      ...extra,
    }
  )
}

async function assertSourceProjectExists(sourceProjectId) {
  const project = await Project.findOne({
    _id: sourceProjectId,
    active: true,
  })
    .select({ _id: 1 })
    .lean()
  if (!project) {
    throw new Errors.NotFoundError('Template source project not found')
  }
}

async function getAdminDashboard() {
  const templates = await CeTemplate.find({})
    .sort({ category: 1, name: 1 })
    .lean()
  return { templates }
}

async function getPublishedTemplates() {
  return await CeTemplate.find({ published: true })
    .sort({ category: 1, name: 1 })
    .lean()
}

async function createTemplate(attributes, auditLog) {
  await assertSourceProjectExists(attributes.sourceProjectId)
  const template = await CeTemplate.create({
    ...attributes,
    published: false,
    createdBy: auditLog.initiatorId,
    updatedBy: auditLog.initiatorId,
  })
  await audit('ce-template-created', auditLog, template)
  return template
}

async function updateTemplate(templateId, attributes, auditLog) {
  if (attributes.sourceProjectId) {
    await assertSourceProjectExists(attributes.sourceProjectId)
  }
  const template = await CeTemplate.findByIdAndUpdate(
    templateId,
    { ...attributes, updatedBy: auditLog.initiatorId },
    { new: true, runValidators: true }
  )
  if (!template) throw new Errors.NotFoundError('Template not found')
  await audit('ce-template-updated', auditLog, template, {
    changedFields: Object.keys(attributes),
  })
  return template
}

async function setPublished(templateId, published, auditLog) {
  const template = await CeTemplate.findByIdAndUpdate(
    templateId,
    { published, updatedBy: auditLog.initiatorId },
    { new: true, runValidators: true }
  )
  if (!template) throw new Errors.NotFoundError('Template not found')
  await audit(
    published ? 'ce-template-published' : 'ce-template-unpublished',
    auditLog,
    template
  )
  return template
}

async function instantiateTemplate(templateId, owner, projectName, auditLog) {
  const template = await CeTemplate.findOne({
    _id: templateId,
    published: true,
  }).lean()
  if (!template) throw new Errors.NotFoundError('Published template not found')
  const project = await ProjectDuplicator.promises.duplicate(
    owner,
    template.sourceProjectId,
    projectName || template.name
  )
  await audit('ce-template-instantiated', auditLog, template, {
    projectId: String(project._id),
  })
  return project
}

export default {
  promises: {
    createTemplate,
    getAdminDashboard,
    getPublishedTemplates,
    instantiateTemplate,
    setPublished,
    updateTemplate,
  },
}