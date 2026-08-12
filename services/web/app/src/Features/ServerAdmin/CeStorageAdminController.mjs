import { expressify } from '@overleaf/promise-utils'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import CeStorageAdminHandler from './CeStorageAdminHandler.mjs'

const restoreProjectSchema = z.object({
  body: z.object({ projectId: zz.objectId(), userId: zz.objectId() }),
})
const restoreUserSchema = z.object({
  body: z.object({ userId: zz.objectId() }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

async function index(req, res) {
  const dashboard = await CeStorageAdminHandler.promises.getDashboard()
  res.render('admin/ce-storage', {
    title: 'Storage and Recycle Bin',
    ...dashboard,
  })
}

async function restoreProject(req, res) {
  parseReq(req, restoreProjectSchema)
  await CeStorageAdminHandler.promises.restoreProject(
    req.body.projectId,
    req.body.userId,
    getAuditLog(req)
  )
  res.redirect('/admin/storage')
}

async function restoreUser(req, res) {
  parseReq(req, restoreUserSchema)
  await CeStorageAdminHandler.promises.restoreUser(
    req.body.userId,
    getAuditLog(req)
  )
  res.redirect('/admin/storage')
}

export default {
  index: expressify(index),
  restoreProject: expressify(restoreProject),
  restoreUser: expressify(restoreUser),
}