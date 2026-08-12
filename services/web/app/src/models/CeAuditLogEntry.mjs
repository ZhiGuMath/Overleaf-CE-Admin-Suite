import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeAuditLogEntrySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'CeOrganization' },
    groupId: { type: Schema.Types.ObjectId, ref: 'CeGroup' },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project' },
    operation: { type: String, required: true, maxlength: 255 },
    initiatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ipAddress: { type: String, maxlength: 255 },
    info: { type: Object, default: {} },
    timestamp: { type: Date, default: Date.now, required: true },
  },
  { collection: 'ce_audit_log_entries', minimize: false }
)

CeAuditLogEntrySchema.index({ organizationId: 1, timestamp: -1 })
CeAuditLogEntrySchema.index({ groupId: 1, timestamp: -1 })
CeAuditLogEntrySchema.index({ initiatorId: 1, timestamp: -1 })

export const CeAuditLogEntry = mongoose.model(
  'CeAuditLogEntry',
  CeAuditLogEntrySchema
)