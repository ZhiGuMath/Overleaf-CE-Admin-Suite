import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeSystemSettingsSchema = new Schema(
  {
    key: { type: String, default: 'singleton', unique: true },
    maintenance: {
      enabled: { type: Boolean, default: false },
      message: { type: String, maxlength: 2000, default: '' },
      startsAt: Date,
      endsAt: Date,
    },
    operations: {
      login: { type: Boolean, default: true },
      projectCreation: { type: Boolean, default: true },
      invitations: { type: Boolean, default: true },
      compile: { type: Boolean, default: true },
    },
    branding: {
      siteName: { type: String, maxlength: 120, default: '' },
      logoUrl: { type: String, maxlength: 2000, default: '' },
      faviconUrl: { type: String, maxlength: 2000, default: '' },
      footerText: { type: String, maxlength: 500, default: '' },
      helpUrl: { type: String, maxlength: 2000, default: '/help' },
      termsUrl: { type: String, maxlength: 2000, default: '' },
      privacyUrl: { type: String, maxlength: 2000, default: '' },
      defaultLanguage: { type: String, maxlength: 20, default: 'en' },
      timeZone: { type: String, maxlength: 100, default: 'UTC' },
      helpMarkdown: { type: String, maxlength: 50000, default: '' },
    },
    analytics: {
      retentionDays: { type: Number, min: 7, max: 730, default: 90 },
      minimumCohortSize: { type: Number, min: 1, max: 100, default: 5 },
      exportEnabled: { type: Boolean, default: false },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'ce_system_settings', minimize: false, timestamps: true }
)

export const CeSystemSettings = mongoose.model(
  'CeSystemSettings',
  CeSystemSettingsSchema
)