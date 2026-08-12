import { expressify } from '@overleaf/promise-utils'
import { parseReq, z } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import CeCompileAdminHandler from './CeCompileAdminHandler.mjs'

const stopSchema = z.object({
  params: z.object({ jobId: z.string().regex(/^[a-f0-9]+-[a-f0-9]+$/) }),
})
const cleanupSchema = z.object({
  body: z.object({ ageHours: z.enum(['24', '72', '168', '720']) }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

async function index(req, res) {
  const dashboard = await CeCompileAdminHandler.promises.getDashboard()
  res.render('admin/ce-compile', {
    title: 'Compilation and TeX Live',
    ...dashboard,
  })
}

async function stopJob(req, res) {
  parseReq(req, stopSchema)
  await CeCompileAdminHandler.promises.stopJob(
    req.params.jobId,
    getAuditLog(req)
  )
  res.redirect('/admin/compile')
}

async function cleanup(req, res) {
  parseReq(req, cleanupSchema)
  await CeCompileAdminHandler.promises.cleanupExpired(
    Number(req.body.ageHours),
    getAuditLog(req)
  )
  res.redirect('/admin/compile')
}

export default {
  cleanup: expressify(cleanup),
  index: expressify(index),
  stopJob: expressify(stopJob),
}