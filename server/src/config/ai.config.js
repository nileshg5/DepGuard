// Every limit and setting for the AI risk explainer. Change values here, not in the services.
const MINUTE = 60 * 1000;

// Groq's recommended replacement for several retired models (checked December 2026).
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

export const aiConfig = {
  groq: {
    chatUrl: 'https://api.groq.com/openai/v1/chat/completions',
    // One attempt only: a retry after a 429 would make the limit worse.
    timeoutMs: 15_000,
    maxTokens: 400,
    temperature: 0.2,
  },
  // The longest answer that is shown or cached.
  maxAdviceChars: 1200,
  // Advisory text is untrusted and is cut to these lengths before it is sent.
  advisory: {
    maxSummaryChars: 500,
    maxFixedVersions: 20,
  },
  // Explanations per user, counting cached answers.
  rateLimit: { windowMs: 60 * MINUTE, limit: 10 },
};
