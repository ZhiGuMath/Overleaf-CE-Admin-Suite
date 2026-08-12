import mongoose from '../infrastructure/Mongoose.mjs'

const { Schema } = mongoose

export const CeTemplateSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 255, trim: true },
    category: { type: String, required: true, maxlength: 100, trim: true },
    description: { type: String, maxlength: 2000, default: '', trim: true },
    sourceProjectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      unique: true,
    },
    published: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { collection: 'ce_templates', timestamps: true }
)

CeTemplateSchema.index({ published: 1, category: 1, name: 1 })

export const CeTemplate = mongoose.model('CeTemplate', CeTemplateSchema)