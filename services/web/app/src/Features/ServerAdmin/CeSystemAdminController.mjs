import { expressify } from '@overleaf/promise-utils'
import { parseReq, z } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import CeSystemAdminHandler from './CeSystemAdminHandler.mjs'

const settingsSchema = z.object({
  body: z.object({
    maintenanceEnabled: z.enum(['true', 'false']),
    maintenanceMessage: z.string().max(2000),
    startsAt: z.string().max(40),
    endsAt: z.string().max(40),
    login: z.enum(['true', 'false']),
    projectCreation: z.enum(['true', 'false']),
    invitations: z.enum(['true', 'false']),
    compile: z.enum(['true', 'false']),
  }),
})
const jobSchema = z.object({
  body: z.object({
    operation: z.enum(['telemetry', 'logs', 'health-check', 'rollback']),
    service: z.enum([
      '',
      'sharelatex',
      'mongo',
      'redis',
      'clsi',
      'real-time',
      'history',
    ]),
  }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

function optionalDate(value) {
  return value ? new Date(value) : undefined
}

async function index(req, res) {
  const dashboard = await CeSystemAdminHandler.promises.getDashboard()
  res.render('admin/ce-system', {
    title: 'System Health and Maintenance',
    ...dashboard,
  })
}

async function updateSettings(req, res) {
  parseReq(req, settingsSchema)
  await CeSystemAdminHandler.promises.updateSettings(
    {
      maintenance: {
        enabled: req.body.maintenanceEnabled === 'true',
        message: req.body.maintenanceMessage,
        startsAt: optionalDate(req.body.startsAt),
        endsAt: optionalDate(req.body.endsAt),
      },
      operations: {
        login: req.body.login === 'true',
        projectCreation: req.body.projectCreation === 'true',
        invitations: req.body.invitations === 'true',
        compile: req.body.compile === 'true',
      },
    },
    getAuditLog(req)
  )
  res.redirect('/admin/system')
}

async function requestJob(req, res) {
  parseReq(req, jobSchema)
  await CeSystemAdminHandler.promises.requestJob(
    {
      operation: req.body.operation,
      service: req.body.service || undefined,
    },
    getAuditLog(req)
  )
  res.redirect('/admin/system')
}

export default {
  index: expressify(index),
  requestJob: expressify(requestJob),
  updateSettings: expressify(updateSettings),
}