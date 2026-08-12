import { expressify } from '@overleaf/promise-utils'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import CeTemplatesHandler from './CeTemplatesHandler.mjs'

const templateSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(255),
    category: z.string().trim().min(1).max(100),
    description: z.string().trim().max(2000),
    sourceProjectId: zz.objectId(),
  }),
})
const instantiateSchema = z.object({
  params: z.object({ templateId: zz.objectId() }),
  body: z.object({ projectName: z.string().trim().min(1).max(255) }),
})
const updateSchema = templateSchema.extend({
  params: z.object({ templateId: zz.objectId() }),
})
const publishSchema = z.object({
  params: z.object({
    templateId: zz.objectId(),
    action: z.enum(['publish', 'unpublish']),
  }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

async function adminIndex(req, res) {
  const dashboard = await CeTemplatesHandler.promises.getAdminDashboard()
  res.render('admin/ce-templates', {
    title: 'Local Templates',
    ...dashboard,
  })
}

async function index(req, res) {
  const templates = await CeTemplatesHandler.promises.getPublishedTemplates()
  res.render('templates/local', { title: 'Local Templates', templates })
}

async function createTemplate(req, res) {
  parseReq(req, templateSchema)
  await CeTemplatesHandler.promises.createTemplate(req.body, getAuditLog(req))
  res.redirect('/admin/templates')
}

async function updateTemplate(req, res) {
  parseReq(req, updateSchema)
  await CeTemplatesHandler.promises.updateTemplate(
    req.params.templateId,
    req.body,
    getAuditLog(req)
  )
  res.redirect('/admin/templates')
}

async function setPublished(req, res) {
  parseReq(req, publishSchema)
  await CeTemplatesHandler.promises.setPublished(
    req.params.templateId,
    req.params.action === 'publish',
    getAuditLog(req)
  )
  res.redirect('/admin/templates')
}

async function instantiateTemplate(req, res) {
  parseReq(req, instantiateSchema)
  const owner = SessionManager.getSessionUser(req.session)
  const project = await CeTemplatesHandler.promises.instantiateTemplate(
    req.params.templateId,
    owner,
    req.body.projectName,
    getAuditLog(req)
  )
  res.redirect(`/project/${project._id}`)
}

export default {
  adminIndex: expressify(adminIndex),
  createTemplate: expressify(createTemplate),
  index: expressify(index),
  instantiateTemplate: expressify(instantiateTemplate),
  setPublished: expressify(setPublished),
  updateTemplate: expressify(updateTemplate),
}