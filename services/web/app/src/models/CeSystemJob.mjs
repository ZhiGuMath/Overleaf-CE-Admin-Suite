import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeSystemJobSchema = new Schema(
  {
    operation: {
      type: String,
      enum: ['telemetry', 'logs', 'health-check', 'rollback'],
      required: true,
    },
    service: {
      type: String,
      enum: ['sharelatex', 'mongo', 'redis', 'clsi', 'real-time', 'history'],
    },
    rollbackImage: { type: String, maxlength: 255 },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed'],
      default: 'pending',
      required: true,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    startedAt: Date,
    completedAt: Date,
    result: { type: Object, default: {} },
    error: { type: String, maxlength: 2000 },
  },
  { collection: 'ce_system_jobs', minimize: false, timestamps: true }
)

CeSystemJobSchema.index({ status: 1, createdAt: 1 })

export const CeSystemJob = mongoose.model('CeSystemJob', CeSystemJobSchema)