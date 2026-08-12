import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeBackupScheduleSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    destination: { type: String, enum: ['local', 's3'], default: 'local' },
    intervalHours: { type: Number, enum: [6, 12, 24, 168], default: 24 },
    retentionCount: { type: Number, min: 1, max: 100, default: 7 },
    nextRunAt: Date,
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { collection: 'ce_backup_schedules', minimize: false, timestamps: true }
)

export const CeBackupSchedule = mongoose.model(
  'CeBackupSchedule',
  CeBackupScheduleSchema
)