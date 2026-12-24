import { aiConfig } from '../../config/ai.config.js';
import { AppError } from '../../utils/AppError.js';

const unavailable = () =>
  new AppError(
    502,
    'AI_UNAVAILABLE',
    'The AI service could not answer right now. Try again later.',
  );
const badResponse = () =>
  new AppError(502, 'AI_BAD_RESPONSE', 'The AI service gave an answer that could not be used.');
const timedOut = () => new AppError(504, 'AI_TIMEOUT', 'The AI service took too long. Try again.');

const isTimeout = (err) => err?.name === 'TimeoutError' || err?.name === 'AbortError';

// One call to the Groq chat endpoint. There are no retries: a retry after 429 makes the limit worse.
// The key is only ever sent in the Authorization header and never appears in an error.
export async function callGroq({
  apiKey,
  model,
  messages,
  fetchImpl = fetch,
  config = aiConfig.groq,
}) {
  let response;
  try {
    response = await fetchImpl(config.chatUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: config.maxTokens,
        temperature: config.temperature,
        stream: false,
      }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (err) {
    throw isTimeout(err) ? timedOut() : unavailable();
  }

  if (response.status === 429) {
    throw new AppError(429, 'AI_RATE_LIMITED', 'The AI service is busy. Try again later.');
  }
  if (!response.ok) throw unavailable();

  let body;
  try {
    body = await response.json();
  } catch (err) {
    throw isTimeout(err) ? timedOut() : badResponse();
  }

  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.trim() === '') throw badResponse();
  return content;
}
