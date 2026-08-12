import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeQuotaOverrideSchema = new Schema(
  {
    subjectType: {
      type: String,
      enum: ['organization', 'user'],
      required: true,
    },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    quotas: { type: Object, default: {} },
    features: { type: Object, default: {} },
    startsAt: { type: Date },
    expiresAt: { type: Date },
    reason: { type: String, trim: true, maxlength: 2000 },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { collection: 'ce_quota_overrides', minimize: false, timestamps: true }
)

CeQuotaOverrideSchema.index({ subjectType: 1, subjectId: 1 })
CeQuotaOverrideSchema.index({ expiresAt: 1 })

export const CeQuotaOverride = mongoose.model(
  'CeQuotaOverride',
  CeQuotaOverrideSchema
)