import Fs from 'node:fs/promises'
import { DeletedProject } from '../../models/DeletedProject.mjs'
import { DeletedUser } from '../../models/DeletedUser.mjs'
import { CeAuditLogEntry } from '../../models/CeAuditLogEntry.mjs'
import {
  db,
  getCollectionInternal,
} from '../../infrastructure/mongodb.mjs'
import ProjectDeleter from '../Project/ProjectDeleter.mjs'
import UserDeleter from '../User/UserDeleter.mjs'

const STORAGE_PATH = '/var/lib/overleaf'

async function getFilesystemUsage() {
  const stat = await Fs.statfs(STORAGE_PATH, { bigint: true })
  const totalBytes = stat.blocks * stat.bsize
  const availableBytes = stat.bavail * stat.bsize
  return {
    totalBytes: totalBytes.toString(),
    availableBytes: availableBytes.toString(),
    usedBytes: (totalBytes - availableBytes).toString(),
  }
}

async function getDashboard() {
  const projectHistoryBlobs = await getCollectionInternal(
    'projectHistoryBlobs'
  )
  const [filesystem, deletedProjects, deletedUsers, history] =
    await Promise.all([
      getFilesystemUsage(),
      DeletedProject.find({ project: { $type: 'object' } })
        .sort({ 'deleterData.deletedAt': -1 })
        .limit(100)
        .lean(),
      DeletedUser.find({ user: { $type: 'object' } })
        .sort({ 'deleterData.deletedAt': -1 })
        .limit(100)
        .lean(),
      Promise.all([
        db.projectHistoryChunks.countDocuments({}),
        projectHistoryBlobs.countDocuments({}),
        db.docs.countDocuments({ deleted: true }),
      ]),
    ])
  return {
    filesystem,
    deletedProjects,
    deletedUsers,
    history: {
      chunks: history[0],
      blobs: history[1],
      deletedDocs: history[2],
    },
  }
}

async function restoreProject(projectId, userId, auditLog) {
  await ProjectDeleter.promises.undeleteProject(projectId, { userId })
  await CeAuditLogEntry.create({
    operation: 'ce-restore-project',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    projectId,
    userId,
    info: {},
  })
}

async function restoreUser(userId, auditLog) {
  await UserDeleter.promises.restoreDeletedUser(userId)
  await CeAuditLogEntry.create({
    operation: 'ce-restore-user',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    userId,
    info: {},
  })
}

export default {
  promises: { getDashboard, restoreProject, restoreUser },
}