import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CePlanAssignmentSchema = new Schema(
  {
    subjectType: {
      type: String,
      enum: ['organization', 'user'],
      required: true,
    },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    planId: { type: Schema.Types.ObjectId, ref: 'CePlan', required: true },
    startsAt: { type: Date },
    expiresAt: { type: Date },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { collection: 'ce_plan_assignments', minimize: false, timestamps: true }
)

CePlanAssignmentSchema.index(
  { subjectType: 1, subjectId: 1 },
  { unique: true }
)
CePlanAssignmentSchema.index({ expiresAt: 1 })

export const CePlanAssignment = mongoose.model(
  'CePlanAssignment',
  CePlanAssignmentSchema
)