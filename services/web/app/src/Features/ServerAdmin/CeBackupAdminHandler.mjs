import { CeAuditLogEntry } from '../../models/CeAuditLogEntry.mjs'
import { CeBackupJob } from '../../models/CeBackupJob.mjs'
import { CeBackupSchedule } from '../../models/CeBackupSchedule.mjs'

async function getDashboard() {
  const [jobs, schedule] = await Promise.all([
    CeBackupJob.find({}).sort({ createdAt: -1 }).limit(100).lean(),
    CeBackupSchedule.findOne({}).lean(),
  ])
  return { jobs, schedule }
}

async function requestJob(attributes, auditLog) {
  const job = await CeBackupJob.create({
    operation: attributes.operation,
    destination: attributes.destination || 'local',
    backupJobId: attributes.backupJobId,
    status: 'pending',
    requestedBy: auditLog.initiatorId,
  })
  await CeAuditLogEntry.create({
    operation: `ce-${attributes.operation}`,
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    info: {
      backupJobId: String(job._id),
      destination: job.destination,
      sourceBackupJobId: attributes.backupJobId,
    },
  })
  return job
}

async function updateSchedule(attributes, auditLog) {
  const nextRunAt = attributes.enabled
    ? new Date(Date.now() + attributes.intervalHours * 60 * 60 * 1000)
    : undefined
  await CeBackupSchedule.findOneAndUpdate(
    {},
    {
      ...attributes,
      nextRunAt,
      updatedBy: auditLog.initiatorId,
    },
    { upsert: true, new: true }
  )
  await CeAuditLogEntry.create({
    operation: 'ce-update-backup-schedule',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    info: attributes,
  })
}

export default {
  promises: { getDashboard, requestJob, updateSchedule },
}