import Settings from '@overleaf/settings'
import { fetchNothing } from '@overleaf/fetch-utils'
import fs from 'node:fs/promises'
import os from 'node:os'
import mongoose from '../../infrastructure/Mongoose.mjs'
import RedisWrapper from '../../infrastructure/RedisWrapper.mjs'
import { CeAuditLogEntry } from '../../models/CeAuditLogEntry.mjs'
import { CeBackupJob } from '../../models/CeBackupJob.mjs'
import { CeSystemJob } from '../../models/CeSystemJob.mjs'
import { CeSystemSettings } from '../../models/CeSystemSettings.mjs'
import CeMaintenanceManager from './CeMaintenanceManager.mjs'

const rclient = RedisWrapper.client('health_check')
const PROBE_TIMEOUT_MS = 3000

function serviceUrl(baseUrl, pathname) {
  const url = new URL(baseUrl)
  url.pathname = pathname
  return url.href
}

const SERVICE_PROBES = [
  ['clsi', serviceUrl(Settings.apis.clsi.url, '/health_check')],
  ['real-time', serviceUrl(Settings.apis.realTime.url, '/health_check')],
  [
    'project-history',
    serviceUrl(Settings.apis.project_history.url, '/health_check'),
  ],
  ['history-v1', serviceUrl(Settings.apis.v1_history.url, '/status')],
]

async function probe(name, check) {
  const startedAt = Date.now()
  try {
    await check()
    return { name, status: 'healthy', latencyMs: Date.now() - startedAt }
  } catch (error) {
    return {
      name,
      status: 'unhealthy',
      latencyMs: Date.now() - startedAt,
      errorCode: error?.code || error?.name || 'unknown',
    }
  }
}

function checkRedis() {
  return new Promise((resolve, reject) => {
    rclient.healthCheck(error => (error ? reject(error) : resolve()))
  })
}

async function getResourceSnapshot() {
  const memory = process.memoryUsage()
  let disk
  try {
    const stats = await fs.statfs('/var/lib/overleaf', { bigint: true })
    disk = {
      totalBytes: Number(stats.blocks * stats.bsize),
      availableBytes: Number(stats.bavail * stats.bsize),
    }
  } catch (error) {
    disk = { errorCode: error?.code || error?.name || 'unknown' }
  }
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    residentMemoryBytes: memory.rss,
    heapUsedBytes: memory.heapUsed,
    loadAverage: os.loadavg(),
    cpuCount: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    freeMemoryBytes: os.freemem(),
    disk,
  }
}

async function getDashboard() {
  const [systemSettings, resources, jobs, latestBackup, ...services] =
    await Promise.all([
      CeMaintenanceManager.promises.getSettings(),
      getResourceSnapshot(),
      CeSystemJob.find({}).sort({ createdAt: -1 }).limit(50).lean(),
      CeBackupJob.findOne({ operation: 'backup' })
        .sort({ createdAt: -1 })
        .lean(),
      probe('mongo', () => mongoose.connection.db.admin().command({ ping: 1 })),
      probe('redis', checkRedis),
      probe('web', async () => {}),
      ...SERVICE_PROBES.map(([name, url]) =>
        probe(name, () =>
          fetchNothing(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })
        )
      ),
    ])
  const alerts = []
  if (!latestBackup || latestBackup.status !== 'completed') {
    alerts.push('No completed backup is available.')
  } else if (Date.now() - latestBackup.createdAt.getTime() > 48 * 60 * 60 * 1000) {
    alerts.push('The latest completed backup is older than 48 hours.')
  }
  for (const service of services) {
    if (service.status !== 'healthy') {
      alerts.push(`${service.name} health check failed.`)
    }
  }
  return {
    systemSettings,
    resources,
    jobs,
    latestBackup,
    services,
    alerts,
    deployment: {
      sourceCommit: process.env.OVERLEAF_SOURCE_COMMIT || 'unknown',
      imageVersion: process.env.OVERLEAF_IMAGE_VERSION || 'unknown',
      deployedAt: process.env.OVERLEAF_DEPLOYED_AT || 'unknown',
    },
  }
}

async function updateSettings(attributes, auditLog) {
  await CeSystemSettings.findOneAndUpdate(
    { key: 'singleton' },
    { ...attributes, key: 'singleton', updatedBy: auditLog.initiatorId },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )
  await CeAuditLogEntry.create({
    operation: 'ce-update-system-settings',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    info: attributes,
  })
}

async function requestJob(attributes, auditLog) {
  const job = await CeSystemJob.create({
    operation: attributes.operation,
    service: attributes.service,
    status: 'pending',
    requestedBy: auditLog.initiatorId,
  })
  await CeAuditLogEntry.create({
    operation: `ce-system-${attributes.operation}`,
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    info: { systemJobId: String(job._id), service: attributes.service },
  })
  return job
}

export default {
  promises: { getDashboard, getResourceSnapshot, requestJob, updateSettings },
}