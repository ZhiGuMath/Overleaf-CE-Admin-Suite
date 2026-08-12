import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CE_MEMBERSHIP_ROLES = [
  'organizationOwner',
  'organizationAdmin',
  'groupAdmin',
  'member',
]

export const CeMembershipSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'CeOrganization',
      required: true,
    },
    groupId: { type: Schema.Types.ObjectId, ref: 'CeGroup' },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: CE_MEMBERSHIP_ROLES, required: true },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
      required: true,
    },
  },
  {
    collection: 'ce_memberships',
    minimize: false,
    timestamps: true,
  }
)

CeMembershipSchema.index(
  { organizationId: 1, groupId: 1, userId: 1 },
  { unique: true }
)
CeMembershipSchema.index({ userId: 1, status: 1 })
CeMembershipSchema.index({ groupId: 1, status: 1 })

export const CeMembership = mongoose.model(
  'CeMembership',
  CeMembershipSchema
)