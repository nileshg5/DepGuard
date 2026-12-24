import { aiConfig } from '../../config/ai.config.js';
import { AiExplanation } from '../../models/ai-explanation.model.js';
import { Finding } from '../../models/finding.model.js';
import { AppError } from '../../utils/AppError.js';
import { callGroq } from './groq.client.js';
import { advisoryDigest, explanationKey } from './explain.keys.js';
import { buildMessages, cleanText, publicAdvisoryInput } from './explain.prompt.js';

const VERSION_PATTERN = /\b\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/g;
const COMMAND_PATTERN = /\b(?:npm|npx|yarn|pnpm)\b/i;

const badResponse = () =>
  new AppError(502, 'AI_BAD_RESPONSE', 'The AI service gave an answer that could not be used.');

// The answer is shown and cached only if it is short, plain text, names no version other than the
// ones in the data, and gives no package-manager command. Anything else is refused, not trimmed.
export function validateAdvice(text, input) {
  const cleaned = cleanText(text, Number.MAX_SAFE_INTEGER);
  if (!cleaned || cleaned.length > aiConfig.maxAdviceChars) throw badResponse();
  if (COMMAND_PATTERN.test(cleaned)) throw badResponse();

  const allowed = new Set([...input.installedVersions, ...input.fixedVersions]);
  for (const version of cleaned.match(VERSION_PATTERN) ?? []) {
    if (!allowed.has(version)) throw badResponse();
  }
  return cleaned;
}

// Returns { text, model, generatedAt, cached }. Only validated answers are stored; failures are
// thrown and leave the cache untouched.
export async function explainFinding({
  finding,
  apiKey,
  model,
  fetchImpl,
  config,
  now = () => new Date(),
}) {
  const input = publicAdvisoryInput(finding);
  if (!input.advisoryId || !input.packageName) {
    throw new AppError(422, 'NOT_EXPLAINABLE', 'This finding has no advisory to explain.');
  }

  const key = explanationKey({
    advisoryId: input.advisoryId,
    packageName: input.packageName,
    versions: input.installedVersions,
    model,
  });
  const digest = advisoryDigest({
    summary: input.summary,
    severity: input.severity,
    fixedVersions: input.fixedVersions,
  });

  const cached = await AiExplanation.findOne({ key }).lean();
  if (cached && cached.digest === digest) {
    return {
      text: cached.text,
      model: cached.model,
      generatedAt: cached.generatedAt,
      cached: true,
    };
  }

  const raw = await callGroq({
    apiKey,
    model,
    messages: buildMessages(input),
    fetchImpl,
    config: config ?? aiConfig.groq,
  });
  const text = validateAdvice(raw, input);
  const generatedAt = now();

  try {
    // Replaces an older answer for the same key when the advisory data has changed.
    await AiExplanation.findOneAndUpdate(
      { key },
      {
        key,
        digest,
        advisoryId: input.advisoryId,
        packageName: input.packageName,
        model,
        text,
        generatedAt,
      },
      { upsert: true },
    );
  } catch (err) {
    // Two identical requests can both miss the cache. The second write hits the unique key; the
    // answer is still valid, so it is returned without an error.
    if (err?.code !== 11000) throw err;
  }

  return { text, model, generatedAt, cached: false };
}

// Loads one finding of a scan in a project. The caller has already checked the project is owned.
export async function loadExplainableFinding({ projectId, scanId, findingId }) {
  const finding = await Finding.findOne({
    _id: findingId,
    project: projectId,
    scan: scanId,
  }).lean();
  if (!finding) throw new AppError(404, 'NOT_FOUND', 'Finding not found');
  if (finding.kind !== 'vulnerability') {
    throw new AppError(422, 'NOT_EXPLAINABLE', 'Only vulnerability findings can be explained.');
  }
  return finding;
}
