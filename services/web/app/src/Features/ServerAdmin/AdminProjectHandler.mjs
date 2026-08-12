import Errors from '../Errors/Errors.js'
import OwnershipTransferHandler from '../Collaborators/OwnershipTransferHandler.mjs'
import ProjectDeleter from '../Project/ProjectDeleter.mjs'
import ProjectGetter from '../Project/ProjectGetter.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'
import UserGetter from '../User/UserGetter.mjs'

async function getProject(projectId) {
  const project = await ProjectGetter.promises.getProject(projectId, {
    _id: 1,
    name: 1,
    owner_ref: 1,
    lastUpdated: 1,
    compiler: 1,
    archived: 1,
  })
  if (!project) {
    throw new Errors.NotFoundError('Project not found')
  }
  const owner = await UserGetter.promises.getUser(project.owner_ref, {
    _id: 1,
    email: 1,
    first_name: 1,
    last_name: 1,
  })
  return { project, owner }
}

async function transferOwnership(projectId, newOwnerEmail, auditLog) {
  const { project } = await getProject(projectId)
  const newOwner = await UserGetter.promises.getUserByMainEmail(
    newOwnerEmail.trim().toLowerCase(),
    { _id: 1, email: 1 }
  )
  if (!newOwner) {
    throw new Errors.NotFoundError('New owner not found')
  }
  await OwnershipTransferHandler.promises.transferOwnership(
    projectId,
    newOwner._id,
    {
      allowTransferToNonCollaborators: true,
      sessionUserId: auditLog.initiatorId,
      ipAddress: auditLog.ip,
    }
  )
  UserAuditLogHandler.addEntryInBackground(
    project.owner_ref,
    'admin-transfer-project',
    auditLog.initiatorId,
    auditLog.ip,
    { projectId, newOwnerId: newOwner._id }
  )
}

async function deleteProject(projectId, auditLog) {
  const { project } = await getProject(projectId)
  await ProjectDeleter.promises.deleteProject(projectId, {
    deleterUser: { _id: auditLog.initiatorId },
    ipAddress: auditLog.ip,
    deletedReason: 'admin-deletion',
  })
  UserAuditLogHandler.addEntryInBackground(
    project.owner_ref,
    'admin-delete-project',
    auditLog.initiatorId,
    auditLog.ip,
    { projectId, projectName: project.name }
  )
}

async function getBulkProjects(projectIds) {
  const uniqueProjectIds = [...new Set(projectIds.map(String))]
  if (uniqueProjectIds.length === 0 || uniqueProjectIds.length > 100) {
    throw new Errors.InvalidError('Select between 1 and 100 projects')
  }
  const results = await Promise.all(
    uniqueProjectIds.map(projectId => getProject(projectId))
  )
  return results
}

function isArchivedForOwner(project) {
  if (!Array.isArray(project.archived)) return Boolean(project.archived)
  return project.archived.some(
    userId => String(userId) === String(project.owner_ref)
  )
}

async function bulkUpdateProjects(projectIds, action, auditLog, options = {}) {
  const results = await getBulkProjects(projectIds)
  const itemResults = []
  for (const [index, { project }] of results.entries()) {
    try {
      let skipped = false
      if (action === 'archive' && !isArchivedForOwner(project)) {
        await ProjectDeleter.promises.archiveProject(
          project._id,
          project.owner_ref
        )
      } else if (action === 'unarchive' && isArchivedForOwner(project)) {
        await ProjectDeleter.promises.unarchiveProject(
          project._id,
          project.owner_ref
        )
      } else if (action === 'delete') {
        await deleteProject(project._id, auditLog)
      } else if (action === 'transfer') {
        if (!options.newOwnerEmail) {
          throw new Errors.InvalidError('New owner email is required')
        }
        await transferOwnership(
          project._id,
          options.newOwnerEmail,
          auditLog
        )
      } else {
        skipped = true
      }
      if (!skipped && ['archive', 'unarchive'].includes(action)) {
        UserAuditLogHandler.addEntryInBackground(
          project.owner_ref,
          action === 'archive'
            ? 'admin-archive-project'
            : 'admin-unarchive-project',
          auditLog.initiatorId,
          auditLog.ip,
          { projectId: project._id, bulkOperation: true }
        )
      }
      itemResults.push({
        targetId: String(project._id),
        label: project.name,
        success: true,
        skipped,
      })
    } catch (error) {
      if (!options.continueOnError) throw error
      itemResults.push({
        targetId: String(project._id),
        label: project.name,
        success: false,
        error: error.message,
      })
    }
    await options.onProgress?.(
      10 + Math.round(((index + 1) / results.length) * 85)
    )
  }
  return {
    selected: results.length,
    updated: itemResults.filter(result => result.success && !result.skipped)
      .length,
    failed: itemResults.filter(result => !result.success).length,
    results: itemResults,
  }
}

export default {
  promises: {
    getProject,
    getBulkProjects,
    bulkUpdateProjects,
    transferOwnership,
    deleteProject,
  },
}
