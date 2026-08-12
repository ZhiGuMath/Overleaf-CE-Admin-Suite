import { expressify } from '@overleaf/promise-utils'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import CeBackupAdminHandler from './CeBackupAdminHandler.mjs'

const requestSchema = z.object({
  body: z.object({
    operation: z.enum(['backup', 'verify', 'recovery-drill', 'restore-plan']),
    destination: z.enum(['local', 's3']),
    backupJobId: z.union([zz.objectId(), z.literal('')]),
  }),
})
const scheduleSchema = z.object({
  body: z.object({
    enabled: z.enum(['true', 'false']),
    destination: z.enum(['local', 's3']),
    intervalHours: z.enum(['6', '12', '24', '168']),
    retentionCount: z.coerce.number().int().min(1).max(100),
  }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

async function index(req, res) {
  const dashboard = await CeBackupAdminHandler.promises.getDashboard()
  res.render('admin/ce-backups', {
    title: 'Backup and Recovery',
    ...dashboard,
  })
}

async function requestJob(req, res) {
  parseReq(req, requestSchema)
  await CeBackupAdminHandler.promises.requestJob(
    {
      ...req.body,
      backupJobId: req.body.backupJobId || undefined,
    },
    getAuditLog(req)
  )
  res.redirect('/admin/backups')
}

async function updateSchedule(req, res) {
  parseReq(req, scheduleSchema)
  await CeBackupAdminHandler.promises.updateSchedule(
    {
      enabled: req.body.enabled === 'true',
      destination: req.body.destination,
      intervalHours: Number(req.body.intervalHours),
      retentionCount: req.body.retentionCount,
    },
    getAuditLog(req)
  )
  res.redirect('/admin/backups')
}

export default {
  index: expressify(index),
  requestJob: expressify(requestJob),
  updateSchedule: expressify(updateSchedule),
}