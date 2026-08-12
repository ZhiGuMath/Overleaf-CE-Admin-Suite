import { expressify } from '@overleaf/promise-utils'
import { parseReq, z } from '../../infrastructure/Validation.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import CeAnalyticsHandler from './CeAnalyticsHandler.mjs'

const controlsSchema = z.object({
  body: z.object({
    retentionDays: z.coerce.number().int().min(7).max(730),
    minimumCohortSize: z.coerce.number().int().min(1).max(100),
    exportEnabled: z.enum(['true', 'false']),
  }),
})

function auditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

async function index(req, res) {
  res.render('admin/ce-analytics', {
    title: 'Analytics and Reports',
    report: await CeAnalyticsHandler.promises.getReport(),
  })
}

async function updateControls(req, res) {
  parseReq(req, controlsSchema)
  await CeAnalyticsHandler.promises.updateControls(
    {
      retentionDays: req.body.retentionDays,
      minimumCohortSize: req.body.minimumCohortSize,
      exportEnabled: req.body.exportEnabled === 'true',
    },
    auditLog(req)
  )
  res.redirect('/admin/analytics')
}

async function exportJson(req, res) {
  const report = await CeAnalyticsHandler.promises.getReport()
  CeAnalyticsHandler.assertExportEnabled(report.controls)
  res.json(report)
}

async function exportCsv(req, res) {
  const report = await CeAnalyticsHandler.promises.getReport()
  CeAnalyticsHandler.assertExportEnabled(report.controls)
  const rows = [
    ['day', 'users_total', 'dau', 'mau', 'projects_total', 'mongo_data_bytes'],
    ...report.history.map(item => [
      new Date(item.day).toISOString().slice(0, 10),
      item.users.total ?? '',
      item.users.activeDaily ?? '',
      item.users.activeMonthly ?? '',
      item.projects.total ?? '',
      item.storage.mongoDataBytes,
    ]),
  ]
  res.type('text/csv').send(rows.map(row => row.join(',')).join('\n'))
}

export default {
  exportCsv: expressify(exportCsv),
  exportJson: expressify(exportJson),
  index: expressify(index),
  updateControls: expressify(updateControls),
}