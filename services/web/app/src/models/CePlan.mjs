import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

const QuotasSchema = new Schema(
  {
    users: { type: Number, min: 0 },
    projectsPerUser: { type: Number, min: 0 },
    collaboratorsPerProject: { type: Number, min: 0 },
    storageBytes: { type: Number, min: 0 },
    uploadBytes: { type: Number, min: 0 },
    compileTimeoutSeconds: { type: Number, min: 1 },
    compileConcurrency: { type: Number, min: 1 },
    compileRequestsPerMinute: { type: Number, min: 1 },
    historyRetentionDays: { type: Number, min: 0 },
  },
  { _id: false }
)

export const CePlanSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    code: { type: String, required: true, trim: true, lowercase: true },
    description: { type: String, trim: true, maxlength: 2000 },
    isDefault: { type: Boolean, default: false },
    enabled: { type: Boolean, default: true },
    quotas: { type: QuotasSchema, default: {} },
    features: { type: Map, of: Boolean, default: {} },
  },
  { collection: 'ce_plans', minimize: false, timestamps: true }
)

CePlanSchema.index({ code: 1 }, { unique: true })
CePlanSchema.index(
  { isDefault: 1 },
  { unique: true, partialFilterExpression: { isDefault: true } }
)

export const CePlan = mongoose.model('CePlan', CePlanSchema)