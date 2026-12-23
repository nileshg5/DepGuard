import mongoose from 'mongoose';

const dependencySchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    version: { type: String, required: true },
    declaredRange: { type: String, default: null },
    direct: { type: Boolean, required: true },
    dev: { type: Boolean, required: true },
    optional: { type: Boolean, required: true },
    location: { type: String, default: null },
  },
  { _id: false },
);

const skippedSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    spec: { type: String, default: null },
    reason: { type: String, required: true },
  },
  { _id: false },
);

const countsSchema = new mongoose.Schema(
  {
    total: { type: Number, required: true },
    direct: { type: Number, required: true },
    transitive: { type: Number, required: true },
    dev: { type: Number, required: true },
    optional: { type: Number, required: true },
    skipped: { type: Number, required: true },
  },
  { _id: false },
);

const uploadSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sourceType: { type: String, enum: ['lockfile', 'package.json'], required: true },
    approximate: { type: Boolean, required: true },
    dependencies: { type: [dependencySchema], default: [] },
    skipped: { type: [skippedSchema], default: [] },
    counts: { type: countsSchema, required: true },
  },
  { timestamps: true },
);

uploadSchema.index({ project: 1, createdAt: -1 });

export const Upload = mongoose.model('Upload', uploadSchema);
