import crypto from 'node:crypto'
import multer from 'multer'
import { Parser as CSVParser } from 'json2csv'
import { expressify } from '@overleaf/promise-utils'
import AdminDataHandler from './AdminDataHandler.mjs'
import { csvAttachment } from '../../infrastructure/Response.mjs'
import { db, ObjectId } from '../../infrastructure/mongodb.mjs'
import Errors from '../Errors/Errors.js'
import SessionManager from '../Authentication/SessionManager.mjs'
import UserAuditLogHandler from '../User/UserAuditLogHandler.mjs'
import UserRegistrationHandler from '../User/UserRegistrationHandler.mjs'
import { parseReq, z } from '../../infrastructure/Validation.mjs'

const MAX_CSV_BYTES = 256 * 1024
const USER_EXPORT_FIELDS = [
  'user_id',
  'email',
  'first_name',
  'last_name',
  'administrator',
  'suspended',
  'sign_up_date',
  'last_login',
  'login_count',
]
const PROJECT_EXPORT_FIELDS = [
  'project_id',
  'name',
  'owner_id',
  'owner_email',
  'compiler',
  'archived',
  'last_updated',
]
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CSV_BYTES, files: 1 },
})
const executeImportSchema = z.object({
  body: z.object({
    confirm: z.literal('IMPORT'),
    rows: z.string().max(MAX_CSV_BYTES),
  }),
})

function csvUpload(req, res, next) {
  upload.single('csvFile')(req, res, error => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return next(new Errors.InvalidError('CSV file exceeds 256 KiB'))
    }
    if (error) return next(error)
    if (!req.file?.buffer) {
      return next(new Errors.InvalidError('Select a CSV file'))
    }
    next()
  })
}

async function exportUsers(req, res) {
  const users = await db.users
    .find(
      {},
      {
        projection: {
          _id: 1,
          email: 1,
          first_name: 1,
          last_name: 1,
          isAdmin: 1,
          suspended: 1,
          signUpDate: 1,
          lastLoggedIn: 1,
          loginCount: 1,
        },
      }
    )
    .sort({ _id: 1 })
    .toArray()
  const rows = users.map(user => ({
    user_id: user._id,
    email: user.email,
    first_name: user.first_name || '',
    last_name: user.last_name || '',
    administrator: Boolean(user.isAdmin),
    suspended: Boolean(user.suspended),
    sign_up_date: user.signUpDate || '',
    last_login: user.lastLoggedIn || '',
    login_count: user.loginCount || 0,
  }))
  csvAttachment(
    res,
    new CSVParser({ fields: USER_EXPORT_FIELDS }).parse(rows),
    'overleaf-users.csv'
  )
}

async function exportProjects(req, res) {
  const projects = await db.projects
    .find(
      {},
      {
        projection: {
          _id: 1,
          name: 1,
          owner_ref: 1,
          compiler: 1,
          archived: 1,
          lastUpdated: 1,
        },
      }
    )
    .sort({ _id: 1 })
    .toArray()
  const ownerIds = [...new Set(projects.map(project => String(project.owner_ref)))]
  const owners = ownerIds.length
    ? await db.users
        .find(
          { _id: { $in: ownerIds.map(ownerId => new ObjectId(ownerId)) } },
          { projection: { email: 1 } }
        )
        .toArray()
    : []
  const ownerEmails = new Map(
    owners.map(owner => [String(owner._id), owner.email])
  )
  const rows = projects.map(project => ({
    project_id: project._id,
    name: project.name,
    owner_id: project.owner_ref,
    owner_email: ownerEmails.get(String(project.owner_ref)) || '',
    compiler: project.compiler || '',
    archived: Boolean(project.archived),
    last_updated: project.lastUpdated || '',
  }))
  csvAttachment(
    res,
    new CSVParser({ fields: PROJECT_EXPORT_FIELDS }).parse(rows),
    'overleaf-projects.csv'
  )
}

async function previewUserImport(req, res) {
  const rows = await AdminDataHandler.promises.parseUserCsv(req.file.buffer)
  res.render('admin/users-import-preview', {
    title: 'Preview User Import',
    rows,
    hasErrors: rows.some(row => row.error),
    serializedRows: JSON.stringify(rows),
  })
}

async function executeUserImport(req, res) {
  parseReq(req, executeImportSchema)
  let rows
  try {
    rows = await AdminDataHandler.promises.normalizeImportRows(
      JSON.parse(req.body.rows)
    )
  } catch (error) {
    if (error instanceof Errors.InvalidError) throw error
    throw new Errors.InvalidError('Invalid import preview data')
  }
  if (rows.some(row => row.error)) {
    throw new Errors.InvalidError('Import contains invalid rows')
  }
  const initiatorId = SessionManager.getLoggedInUserId(req.session)
  const importId = crypto.randomUUID()
  const results = []
  for (const row of rows) {
    try {
      const { user, setNewPasswordUrl } =
        await UserRegistrationHandler.promises.registerNewUserAndSendActivationEmail(
          row.email
        )
      if (row.firstName || row.lastName) {
        await db.users.updateOne(
          { _id: user._id },
          { $set: { first_name: row.firstName, last_name: row.lastName } }
        )
      }
      await UserAuditLogHandler.promises.addEntry(
        user._id,
        'admin-csv-import-user',
        initiatorId,
        req.ip,
        { adminAction: true, importId }
      )
      results.push({ email: row.email, setNewPasswordUrl, success: true })
    } catch (error) {
      results.push({ email: row.email, error: error.message, success: false })
    }
  }
  res.render('admin/users-import-result', {
    title: 'User Import Results',
    results,
  })
}

export default {
  csvUpload,
  exportUsers: expressify(exportUsers),
  exportProjects: expressify(exportProjects),
  previewUserImport: expressify(previewUserImport),
  executeUserImport: expressify(executeUserImport),
}