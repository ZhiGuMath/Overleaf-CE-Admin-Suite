import multer from 'multer'
import { expressify } from '@overleaf/promise-utils'
import CeOrganizationHandler from './CeOrganizationHandler.mjs'
import CeMemberCsvHandler from './CeMemberCsvHandler.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import Errors from '../Errors/Errors.js'
import { parseReq, z, zz } from '../../infrastructure/Validation.mjs'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 256 * 1024, files: 1 },
})
const organizationIdSchema = z.object({
  params: z.object({ organizationId: zz.objectId() }),
})
const groupIdSchema = z.object({ params: z.object({ groupId: zz.objectId() }) })
const createInstitutionSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(255),
    countryCode: z.string().trim().max(2),
    domains: z.string().max(2000),
  }),
})
const createOrganizationSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(255),
    slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]*$/),
    ownerId: zz.objectId(),
    institutionId: z.union([zz.objectId(), z.literal('')]),
  }),
})
const updateOrganizationSchema = z.object({
  params: organizationIdSchema.shape.params,
  body: z.object({
    displayName: z.string().max(255),
    logoUrl: z.string().max(2048),
    primaryColor: z.string().max(32),
    announcementEnabled: z.enum(['true', 'false']),
    announcementMessage: z.string().max(2000),
    allowedEmailDomains: z.string().max(2000),
    externalCollaboratorsAllowed: z.enum(['true', 'false']),
  }),
})
const createGroupSchema = z.object({
  params: organizationIdSchema.shape.params,
  body: z.object({
    name: z.string().trim().min(1).max(255),
    description: z.string().max(2000),
  }),
})
const addOrganizationAdminSchema = z.object({
  params: organizationIdSchema.shape.params,
  body: z.object({ email: z.string().trim().min(3).max(254) }),
})
const removeOrganizationAdminSchema = z.object({
  params: z.object({
    organizationId: zz.objectId(),
    membershipId: zz.objectId(),
  }),
})
const updateGroupSchema = z.object({
  params: groupIdSchema.shape.params,
  body: z.object({
    description: z.string().max(2000),
    templateProjectId: z.union([zz.objectId(), z.literal('')]),
    announcementEnabled: z.enum(['true', 'false']),
    announcementMessage: z.string().max(2000),
    defaultProjectPrivilege: z.enum(['readOnly', 'readAndWrite']),
  }),
})
const addMemberSchema = z.object({
  params: groupIdSchema.shape.params,
  body: z.object({
    organizationId: zz.objectId(),
    email: z.string().trim().min(3).max(254),
    role: z.enum(['groupAdmin', 'member']),
  }),
})
const removeMemberSchema = z.object({
  params: z.object({ groupId: zz.objectId(), membershipId: zz.objectId() }),
})
const addProjectSchema = z.object({
  params: groupIdSchema.shape.params,
  body: z.object({
    organizationId: zz.objectId(),
    projectId: zz.objectId(),
    privilegeLevel: z.enum(['readOnly', 'readAndWrite']),
  }),
})
const removeProjectSchema = z.object({
  params: z.object({ groupId: zz.objectId(), groupProjectId: zz.objectId() }),
})

function getAuditLog(req) {
  return {
    initiatorId: SessionManager.getLoggedInUserId(req.session),
    ipAddress: req.ip,
  }
}

function splitValues(value) {
  return value
    .split(/[\s,]+/)
    .map(item => item.trim().toLowerCase())
    .filter(Boolean)
}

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

async function index(req, res) {
  const result = await CeOrganizationHandler.promises.listOrganizations()
  res.render('admin/ce-organizations', {
    title: 'Organizations and Institutions',
    ...result,
  })
}

async function createInstitution(req, res) {
  parseReq(req, createInstitutionSchema)
  await CeOrganizationHandler.promises.createInstitution(
    {
      name: req.body.name,
      countryCode: req.body.countryCode || undefined,
      domains: splitValues(req.body.domains),
    },
    getAuditLog(req)
  )
  res.redirect('/manage/organizations')
}

async function createOrganization(req, res) {
  parseReq(req, createOrganizationSchema)
  const organization =
    await CeOrganizationHandler.promises.createOrganization(
      {
        name: req.body.name,
        slug: req.body.slug,
        ownerId: req.body.ownerId,
        institutionId: req.body.institutionId || undefined,
      },
      getAuditLog(req)
    )
  res.redirect(`/manage/organizations/${organization._id}`)
}

async function showOrganization(req, res) {
  parseReq(req, organizationIdSchema)
  const result = await CeOrganizationHandler.promises.getOrganizationDetails(
    req.params.organizationId
  )
  res.render('admin/ce-organization', {
    title: result.organization.name,
    ...result,
  })
}

async function updateOrganization(req, res) {
  parseReq(req, updateOrganizationSchema)
  await CeOrganizationHandler.promises.updateOrganization(
    req.params.organizationId,
    {
      branding: {
        displayName: req.body.displayName,
        logoUrl: req.body.logoUrl,
        primaryColor: req.body.primaryColor,
      },
      announcement: {
        enabled: req.body.announcementEnabled === 'true',
        message: req.body.announcementMessage,
      },
      accessPolicy: {
        allowedEmailDomains: splitValues(req.body.allowedEmailDomains),
        externalCollaboratorsAllowed:
          req.body.externalCollaboratorsAllowed === 'true',
      },
    },
    getAuditLog(req)
  )
  res.redirect(`/manage/organizations/${req.params.organizationId}`)
}

async function createGroup(req, res) {
  parseReq(req, createGroupSchema)
  const group = await CeOrganizationHandler.promises.createGroup(
    req.params.organizationId,
    { name: req.body.name, description: req.body.description },
    getAuditLog(req)
  )
  res.redirect(`/manage/groups/${group._id}`)
}

async function addOrganizationAdmin(req, res) {
  parseReq(req, addOrganizationAdminSchema)
  await CeOrganizationHandler.promises.addMember(
    {
      organizationId: req.params.organizationId,
      email: req.body.email,
      role: 'organizationAdmin',
    },
    getAuditLog(req)
  )
  res.redirect(`/manage/organizations/${req.params.organizationId}`)
}

async function removeOrganizationAdmin(req, res) {
  parseReq(req, removeOrganizationAdminSchema)
  await CeOrganizationHandler.promises.removeMember(
    req.params.membershipId,
    getAuditLog(req)
  )
  res.redirect(`/manage/organizations/${req.params.organizationId}`)
}

async function showGroup(req, res) {
  parseReq(req, groupIdSchema)
  const result = await CeOrganizationHandler.promises.getGroupDetails(
    req.params.groupId
  )
  res.render('admin/ce-group', { title: result.group.name, ...result })
}

async function updateGroup(req, res) {
  parseReq(req, updateGroupSchema)
  await CeOrganizationHandler.promises.updateGroup(
    req.params.groupId,
    {
      description: req.body.description,
      templateProjectId: req.body.templateProjectId || undefined,
      announcement: {
        enabled: req.body.announcementEnabled === 'true',
        message: req.body.announcementMessage,
      },
      accessPolicy: {
        defaultProjectPrivilege: req.body.defaultProjectPrivilege,
      },
    },
    getAuditLog(req)
  )
  res.redirect(`/manage/groups/${req.params.groupId}`)
}

async function addMember(req, res) {
  parseReq(req, addMemberSchema)
  await CeOrganizationHandler.promises.addMember(
    {
      organizationId: req.body.organizationId,
      groupId: req.params.groupId,
      email: req.body.email,
      role: req.body.role,
    },
    getAuditLog(req)
  )
  res.redirect(`/manage/groups/${req.params.groupId}`)
}

async function importMembers(req, res) {
  parseReq(req, groupIdSchema)
  const group = await CeOrganizationHandler.promises.getGroup(req.params.groupId)
  const rows = await CeMemberCsvHandler.promises.parseMembers(req.file.buffer)
  const results = []
  for (const row of rows) {
    if (row.error) {
      results.push({ ...row, success: false })
      continue
    }
    try {
      await CeOrganizationHandler.promises.addMember(
        {
          organizationId: group.organizationId,
          groupId: group._id,
          email: row.email,
          role: row.role,
        },
        getAuditLog(req)
      )
      results.push({ ...row, success: true })
    } catch (error) {
      results.push({ ...row, error: error.message, success: false })
    }
  }
  res.render('admin/ce-members-import-result', {
    title: 'Member Import Results',
    group,
    results,
  })
}

async function removeMember(req, res) {
  parseReq(req, removeMemberSchema)
  await CeOrganizationHandler.promises.removeMember(
    req.params.membershipId,
    getAuditLog(req)
  )
  res.redirect(`/manage/groups/${req.params.groupId}`)
}

async function addProject(req, res) {
  parseReq(req, addProjectSchema)
  await CeOrganizationHandler.promises.addGroupProject(
    {
      organizationId: req.body.organizationId,
      groupId: req.params.groupId,
      projectId: req.body.projectId,
      privilegeLevel: req.body.privilegeLevel,
    },
    getAuditLog(req)
  )
  res.redirect(`/manage/groups/${req.params.groupId}`)
}

async function removeProject(req, res) {
  parseReq(req, removeProjectSchema)
  await CeOrganizationHandler.promises.removeGroupProject(
    req.params.groupProjectId,
    getAuditLog(req)
  )
  res.redirect(`/manage/groups/${req.params.groupId}`)
}

export default {
  csvUpload,
  index: expressify(index),
  createInstitution: expressify(createInstitution),
  createOrganization: expressify(createOrganization),
  showOrganization: expressify(showOrganization),
  updateOrganization: expressify(updateOrganization),
  createGroup: expressify(createGroup),
  addOrganizationAdmin: expressify(addOrganizationAdmin),
  removeOrganizationAdmin: expressify(removeOrganizationAdmin),
  showGroup: expressify(showGroup),
  updateGroup: expressify(updateGroup),
  addMember: expressify(addMember),
  importMembers: expressify(importMembers),
  removeMember: expressify(removeMember),
  addProject: expressify(addProject),
  removeProject: expressify(removeProject),
}