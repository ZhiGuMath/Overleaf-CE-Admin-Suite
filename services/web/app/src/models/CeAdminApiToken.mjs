import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeAdminApiTokenSchema = new Schema(
  {
    tokenId: { type: String, required: true, unique: true, maxlength: 64 },
    name: { type: String, required: true, maxlength: 255, trim: true },
    secretHash: { type: String, required: true, maxlength: 64 },
    secretPrefix: { type: String, required: true, maxlength: 16 },
    scopes: {
      type: [{ type: String, enum: ['stats:read'] }],
      required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    lastUsedAt: Date,
    revokedAt: Date,
    revokedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'ce_admin_api_tokens', timestamps: true }
)

CeAdminApiTokenSchema.index({ createdBy: 1, createdAt: -1 })

export const CeAdminApiToken = mongoose.model(
  'CeAdminApiToken',
  CeAdminApiTokenSchema
)