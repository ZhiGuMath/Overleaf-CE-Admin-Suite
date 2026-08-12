import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeOrganizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    slug: { type: String, required: true, trim: true, lowercase: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    institutionId: { type: Schema.Types.ObjectId, ref: 'CeInstitution' },
    branding: {
      displayName: { type: String, trim: true, maxlength: 255 },
      logoUrl: { type: String, trim: true, maxlength: 2048 },
      primaryColor: { type: String, trim: true, maxlength: 32 },
    },
    announcement: {
      enabled: { type: Boolean, default: false },
      message: { type: String, trim: true, maxlength: 2000 },
    },
    accessPolicy: {
      allowedEmailDomains: [{ type: String, trim: true, lowercase: true }],
      externalCollaboratorsAllowed: { type: Boolean, default: true },
    },
  },
  {
    collection: 'ce_organizations',
    minimize: false,
    timestamps: true,
  }
)

CeOrganizationSchema.index({ slug: 1 }, { unique: true })
CeOrganizationSchema.index({ ownerId: 1 })
CeOrganizationSchema.index({ institutionId: 1 })

export const CeOrganization = mongoose.model(
  'CeOrganization',
  CeOrganizationSchema
)