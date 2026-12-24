import * as explainService from '../services/ai/explain.service.js';
import { AppError } from '../utils/AppError.js';

export const EXPLAIN_DISCLAIMER =
  'AI-generated and may be wrong. The fix advice is the source of truth.';

// groq: { apiKey, model, fetchImpl, config } from the server configuration.
export function createExplainHandler(groq) {
  return async function explainFinding(req, res) {
    if (!groq?.apiKey) {
      throw new AppError(
        503,
        'AI_NOT_CONFIGURED',
        'AI explanations are not set up on this server.',
      );
    }
    const { projectId, scanId, findingId } = req.validated.params;
    const finding = await explainService.loadExplainableFinding({ projectId, scanId, findingId });
    const result = await explainService.explainFinding({
      finding,
      apiKey: groq.apiKey,
      model: groq.model,
      fetchImpl: groq.fetchImpl,
      config: groq.config,
    });
    res.json({
      explanation: {
        text: result.text,
        model: result.model,
        generatedAt: result.generatedAt,
        cached: result.cached,
      },
      disclaimer: EXPLAIN_DISCLAIMER,
    });
  };
}
