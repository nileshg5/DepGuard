import mongoose from 'mongoose';

const notCheckedSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    version: { type: String, default: null },
    reason: { type: String, required: true },
  },
  { _id: false },
);

const coverageSchema = new mongoose.Schema(
  {
    check: { type: String, enum: ['osv', 'npm-registry', 'npm-downloads'], required: true },
    status: { type: String, enum: ['ok', 'partial', 'failed'], required: true },
    notChecked: { type: [notCheckedSchema], default: [] },
  },
  { _id: false },
);

const SEVERITIES = ['critical', 'high', 'medium', 'low', 'unknown'];

const bySeveritySchema = new mongoose.Schema(
  Object.fromEntries(SEVERITIES.map((level) => [level, { type: Number, default: 0 }])),
  { _id: false },
);

const countsSchema = new mongoose.Schema(
  {
    packages: { type: Number, default: 0 },
    direct: { type: Number, default: 0 },
    vulnerablePackages: { type: Number, default: 0 },
    findings: { type: Number, default: 0 },
    vulnerabilities: { type: Number, default: 0 },
    signals: { type: Number, default: 0 },
    bySeverity: { type: bySeveritySchema, default: () => ({}) },
  },
  { _id: false },
);

const scanSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    upload: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', required: true },
    status: {
      type: String,
      enum: ['running', 'completed', 'partial', 'failed'],
      required: true,
    },
    riskScore: { type: Number, default: 0 },
    // Unique package names the scan checked. Empty for scans made before Phase 4: they are treated as unknown.
    packageNames: { type: [String], default: [] },
    approximate: { type: Boolean, required: true },
    counts: { type: countsSchema, default: () => ({}) },
    coverage: { type: [coverageSchema], default: [] },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    error: { type: String, default: null },
  },
  { timestamps: true },
);

scanSchema.index({ project: 1, createdAt: -1 });
scanSchema.index({ upload: 1 });

export const Scan = mongoose.model('Scan', scanSchema);
