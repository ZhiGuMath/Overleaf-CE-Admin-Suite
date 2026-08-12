import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeGroupSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'CeOrganization',
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 255 },
    description: { type: String, trim: true, maxlength: 2000 },
    templateProjectId: { type: Schema.Types.ObjectId, ref: 'Project' },
    announcement: {
      enabled: { type: Boolean, default: false },
      message: { type: String, trim: true, maxlength: 2000 },
    },
    accessPolicy: {
      defaultProjectPrivilege: {
        type: String,
        enum: ['readOnly', 'readAndWrite'],
        default: 'readOnly',
      },
    },
  },
  {
    collection: 'ce_groups',
    minimize: false,
    timestamps: true,
  }
)

CeGroupSchema.index({ organizationId: 1, name: 1 }, { unique: true })

export const CeGroup = mongoose.model('CeGroup', CeGroupSchema)