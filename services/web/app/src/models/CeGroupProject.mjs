import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeGroupProjectSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'CeOrganization',
      required: true,
    },
    groupId: { type: Schema.Types.ObjectId, ref: 'CeGroup', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    privilegeLevel: {
      type: String,
      enum: ['readOnly', 'readAndWrite'],
      required: true,
    },
  },
  {
    collection: 'ce_group_projects',
    minimize: false,
    timestamps: true,
  }
)

CeGroupProjectSchema.index({ groupId: 1, projectId: 1 }, { unique: true })
CeGroupProjectSchema.index({ organizationId: 1, projectId: 1 })

export const CeGroupProject = mongoose.model(
  'CeGroupProject',
  CeGroupProjectSchema
)