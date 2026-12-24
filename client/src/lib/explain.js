import { messageFor } from './errors.js';

// Plain sentences for the AI explainer's error codes. Anything else falls back to messageFor.
// retryable is false when trying again cannot help (the feature is not set up on the server).
export function explainErrorFor(error) {
  switch (error?.code) {
    case 'AI_NOT_CONFIGURED':
      return { message: 'AI explanations are not set up on this server.', retryable: false };
    case 'AI_TIMEOUT':
      return { message: 'The AI service took too long. Try again.', retryable: true };
    case 'AI_UNAVAILABLE':
    case 'AI_BAD_RESPONSE':
      return {
        message: 'The AI service did not give a usable answer. Try again.',
        retryable: true,
      };
    case 'AI_RATE_LIMITED':
      return { message: 'Too many explanations for now. Try again later.', retryable: true };
    case 'NOT_EXPLAINABLE':
      return { message: 'Only vulnerability findings can be explained.', retryable: false };
    default:
      return { message: messageFor(error), retryable: true };
  }
}
