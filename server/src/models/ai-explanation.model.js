import mongoose from 'mongoose';

// Cached AI explanations, shared across owners. Only public advisory data goes in and out of
// this collection, so the cache holds no user, project or file data.
const aiExplanationSchema = new mongoose.Schema(
  {
    // sha256 of advisory id, package, versions and model (see services/ai/explain.keys.js).
    key: { type: String, required: true, unique: true },
    // sha256 of the advisory fields the explanation was written from. A different digest means the
    // advisory has changed, so the cached text is replaced.
    digest: { type: String, required: true },
    advisoryId: { type: String, required: true },
    packageName: { type: String, required: true },
    model: { type: String, required: true },
    text: { type: String, required: true },
    generatedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export const AiExplanation = mongoose.model('AiExplanation', aiExplanationSchema);
