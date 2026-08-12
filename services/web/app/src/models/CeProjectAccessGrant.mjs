import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

const SourceSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'CeGroup', required: true },
    privilegeLevel: {
      type: String,
      enum: ['readOnly', 'readAndWrite'],
      required: true,
    },
  },
  { _id: false }
)

export const CeProjectAccessGrantSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    sources: { type: [SourceSchema], default: [] },
    previousPrivilegeLevel: {
      type: Schema.Types.Mixed,
      enum: [false, 'readOnly', 'readAndWrite', 'review'],
      default: false,
    },
    appliedPrivilegeLevel: {
      type: Schema.Types.Mixed,
      enum: [false, 'readOnly', 'readAndWrite'],
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'drifted', 'error'],
      default: 'active',
    },
    lastError: { type: String, maxlength: 2000 },
    reconciledAt: { type: Date },
  },
  {
    collection: 'ce_project_access_grants',
    minimize: false,
    timestamps: true,
  }
)

CeProjectAccessGrantSchema.index({ userId: 1, projectId: 1 }, { unique: true })
CeProjectAccessGrantSchema.index({ 'sources.groupId': 1 })

export const CeProjectAccessGrant = mongoose.model(
  'CeProjectAccessGrant',
  CeProjectAccessGrantSchema
)