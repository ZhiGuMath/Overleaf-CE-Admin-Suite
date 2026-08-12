import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeInstitutionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    countryCode: { type: String, trim: true, uppercase: true, maxlength: 2 },
    domains: [{ type: String, trim: true, lowercase: true }],
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  {
    collection: 'ce_institutions',
    minimize: false,
    timestamps: true,
  }
)

CeInstitutionSchema.index({ name: 1 })
CeInstitutionSchema.index({ domains: 1 })

export const CeInstitution = mongoose.model(
  'CeInstitution',
  CeInstitutionSchema
)