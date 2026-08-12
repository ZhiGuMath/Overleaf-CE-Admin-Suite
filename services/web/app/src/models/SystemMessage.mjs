import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

const SystemMessageSchema = new Schema(
  {
    content: { type: String, default: '', maxlength: 2000 },
    severity: {
      type: String,
      enum: ['info', 'warning', 'danger'],
      default: 'info',
    },
    startsAt: Date,
    expiresAt: Date,
  },
  { minimize: false }
)

export const SystemMessage = mongoose.model(
  'SystemMessage',
  SystemMessageSchema
)
