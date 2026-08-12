import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeBackupJobSchema = new Schema(
  {
    operation: {
      type: String,
      enum: ['backup', 'verify', 'recovery-drill', 'restore-plan'],
      required: true,
    },
    destination: {
      type: String,
      enum: ['local', 's3'],
      default: 'local',
    },
    backupJobId: { type: Schema.Types.ObjectId, ref: 'CeBackupJob' },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'planned'],
      default: 'pending',
      required: true,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    startedAt: Date,
    completedAt: Date,
    archiveName: { type: String, maxlength: 255 },
    sizeBytes: { type: Number, min: 0 },
    checksum: { type: String, maxlength: 128 },
    manifest: { type: Object, default: {} },
    error: { type: String, maxlength: 2000 },
  },
  { collection: 'ce_backup_jobs', minimize: false, timestamps: true }
)

CeBackupJobSchema.index({ status: 1, createdAt: 1 })

export const CeBackupJob = mongoose.model('CeBackupJob', CeBackupJobSchema)