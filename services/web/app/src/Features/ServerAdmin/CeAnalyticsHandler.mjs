import Errors from '../Errors/Errors.js'
import mongoose from '../../infrastructure/Mongoose.mjs'
import { CeAnalyticsSnapshot } from '../../models/CeAnalyticsSnapshot.mjs'
import { CeAuditLogEntry } from '../../models/CeAuditLogEntry.mjs'
import { CeSystemSettings } from '../../models/CeSystemSettings.mjs'
import CeCompileJobManager from '../Compile/CeCompileJobManager.mjs'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_CONTROLS = {
  retentionDays: 90,
  minimumCohortSize: 5,
  exportEnabled: false,
}

function startOfDay(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

function anonymize(value, minimumCohortSize) {
  return value > 0 && value < minimumCohortSize ? null : value
}

function applyAnonymization(snapshot, minimumCohortSize) {
  const result = structuredClone(snapshot)
  for (const section of ['users', 'projects', 'organizations', 'compiles']) {
    for (const [key, value] of Object.entries(result[section])) {
      result[section][key] = anonymize(value, minimumCohortSize)
    }
  }
  return result
}

async function getControls() {
  const settings = await CeSystemSettings.findOne({ key: 'singleton' })
    .select({ analytics: 1 })
    .lean()
  return { ...DEFAULT_CONTROLS, ...(settings?.analytics || {}) }
}

async function collectSnapshot(now = new Date()) {
  const db = mongoose.connection.db
  const daily = new Date(now.getTime() - DAY_MS)
  const monthly = new Date(now.getTime() - 30 * DAY_MS)
  const [
    userCounts,
    projectCounts,
    organizationCounts,
    compileDashboard,
    dbStats,
  ] = await Promise.all([
    Promise.all([
      db.collection('users').countDocuments({}),
      db.collection('users').countDocuments({ lastActive: { $gte: daily } }),
      db.collection('users').countDocuments({ lastActive: { $gte: monthly } }),
      db.collection('users').countDocuments({ signUpDate: { $gte: daily } }),
      db.collection('users').countDocuments({ signUpDate: { $gte: monthly } }),
    ]),
    Promise.all([
      db.collection('projects').countDocuments({}),
      db.collection('projects').countDocuments({ active: true }),
      db.collection('projects').countDocuments({ lastUpdated: { $gte: daily } }),
      db.collection('projects').countDocuments({ lastUpdated: { $gte: monthly } }),
    ]),
    Promise.all([
      db.collection('ce_organizations').countDocuments({}),
      db.collection('ce_groups').countDocuments({}),
      db.collection('ce_memberships').countDocuments({ status: 'active' }),
    ]),
    CeCompileJobManager.promises.getDashboard(),
    db.stats(),
  ])
  const recentCompiles = compileDashboard.recent || []
  return {
    day: startOfDay(now),
    generatedAt: now,
    users: {
      total: userCounts[0],
      activeDaily: userCounts[1],
      activeMonthly: userCounts[2],
      registeredDaily: userCounts[3],
      registeredMonthly: userCounts[4],
    },
    projects: {
      total: projectCounts[0],
      active: projectCounts[1],
      updatedDaily: projectCounts[2],
      updatedMonthly: projectCounts[3],
    },
    organizations: {
      total: organizationCounts[0],
      groups: organizationCounts[1],
      memberships: organizationCounts[2],
    },
    compiles: {
      recent: recentCompiles.length,
      failed: recentCompiles.filter(job => job.status === 'failed').length,
      running: (compileDashboard.active || []).length,
    },
    storage: {
      mongoDataBytes: dbStats.dataSize || 0,
      mongoStorageBytes: dbStats.storageSize || 0,
    },
  }
}

async function getReport(now = new Date()) {
  const controls = await getControls()
  const snapshot = await collectSnapshot(now)
  await Promise.all([
    CeAnalyticsSnapshot.findOneAndUpdate(
      { day: snapshot.day },
      snapshot,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ),
    CeAnalyticsSnapshot.deleteMany({
      day: { $lt: new Date(snapshot.day.getTime() - controls.retentionDays * DAY_MS) },
    }),
  ])
  const history = await CeAnalyticsSnapshot.find({})
    .sort({ day: -1 })
    .limit(31)
    .lean()
  return {
    controls,
    snapshot: applyAnonymization(snapshot, controls.minimumCohortSize),
    history: history.map(item =>
      applyAnonymization(item, controls.minimumCohortSize)
    ),
  }
}

async function updateControls(attributes, auditLog) {
  const analytics = {
    retentionDays: attributes.retentionDays,
    minimumCohortSize: attributes.minimumCohortSize,
    exportEnabled: attributes.exportEnabled,
  }
  await CeSystemSettings.findOneAndUpdate(
    { key: 'singleton' },
    { analytics, updatedBy: auditLog.initiatorId },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )
  await CeAuditLogEntry.create({
    operation: 'ce-update-analytics-controls',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    info: analytics,
  })
}

function assertExportEnabled(controls) {
  if (!controls.exportEnabled) {
    throw new Errors.ForbiddenError('Analytics export is disabled')
  }
}

export default {
  applyAnonymization,
  promises: { getControls, getReport, updateControls },
  assertExportEnabled,
}