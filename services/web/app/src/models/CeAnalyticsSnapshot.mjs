import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeAnalyticsSnapshotSchema = new Schema(
  {
    day: { type: Date, required: true, unique: true },
    users: {
      total: Number,
      activeDaily: Number,
      activeMonthly: Number,
      registeredDaily: Number,
      registeredMonthly: Number,
    },
    projects: {
      total: Number,
      active: Number,
      updatedDaily: Number,
      updatedMonthly: Number,
    },
    organizations: { total: Number, groups: Number, memberships: Number },
    compiles: { recent: Number, failed: Number, running: Number },
    storage: { mongoDataBytes: Number, mongoStorageBytes: Number },
  },
  { collection: 'ce_analytics_snapshots', timestamps: true }
)

export const CeAnalyticsSnapshot = mongoose.model(
  'CeAnalyticsSnapshot',
  CeAnalyticsSnapshotSchema
)