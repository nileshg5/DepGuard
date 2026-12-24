import mongoose from 'mongoose';

export const TRIAGE_STATUSES = ['open', 'fixed', 'ignored'];

const historySchema = new mongoose.Schema(
  {
    status: { type: String, enum: TRIAGE_STATUSES, required: true },
    reason: { type: String, default: null },
    note: { type: String, default: null },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

// Triage is keyed by project and fingerprint, not by scan, so it survives rescans and upload deletion.
const triageSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fingerprint: { type: String, required: true },
    packageName: { type: String, required: true },
    kind: { type: String, enum: ['vulnerability', 'signal'], required: true },
    status: { type: String, enum: TRIAGE_STATUSES, default: 'open' },
    reason: { type: String, default: null },
    note: { type: String, default: null },
    fixedAt: { type: Date, default: null },
    severityAtDecision: { type: String, default: null },
    maliciousAtDecision: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);

triageSchema.index({ project: 1, fingerprint: 1 }, { unique: true });

export const Triage = mongoose.model('Triage', triageSchema);
