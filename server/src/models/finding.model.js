import mongoose from 'mongoose';

const referenceSchema = new mongoose.Schema(
  {
    type: { type: String, default: null },
    url: { type: String, required: true },
  },
  { _id: false },
);

// One interval of installed versions the advisory affects. end null means open-ended.
const affectedRangeSchema = new mongoose.Schema(
  {
    introduced: { type: String, required: true },
    end: { type: String, default: null },
    endInclusive: { type: Boolean, default: false },
  },
  { _id: false },
);

const findingSchema = new mongoose.Schema(
  {
    scan: { type: mongoose.Schema.Types.ObjectId, ref: 'Scan', required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    upload: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', required: true },
    fingerprint: { type: String, required: true },
    kind: { type: String, enum: ['vulnerability', 'signal'], required: true },
    signalKind: {
      type: String,
      enum: ['new-release', 'low-downloads', 'deprecated', 'unknown-package', null],
      default: null,
    },
    ecosystem: { type: String, default: 'npm' },
    packageName: { type: String, required: true },
    versions: { type: [String], default: [] },
    direct: { type: Boolean, required: true },
    dev: { type: Boolean, required: true },
    osvId: { type: String, default: null },
    aliases: { type: [String], default: [] },
    summary: { type: String, default: null },
    severity: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low', 'unknown', null],
      default: null,
    },
    severitySource: {
      type: String,
      enum: ['cvss3', 'database', 'malicious', 'unknown', null],
      default: null,
    },
    malicious: { type: Boolean, default: false },
    fixedVersions: { type: [String], default: [] },
    // null means the advisory's ranges could not be evaluated for this package (for example, only exact versions were given).
    affectedRanges: { type: [affectedRangeSchema], default: null },
    references: { type: [referenceSchema], default: [] },
    detail: { type: String, default: null },
    score: { type: Number, required: true },
    approximate: { type: Boolean, required: true },
  },
  { timestamps: true },
);

findingSchema.index({ scan: 1, fingerprint: 1 }, { unique: true });
findingSchema.index({ scan: 1, score: -1, _id: -1 });
findingSchema.index({ scan: 1, severity: 1 });
findingSchema.index({ project: 1, fingerprint: 1 });

export const Finding = mongoose.model('Finding', findingSchema);
