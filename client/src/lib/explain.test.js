import { describe, expect, it } from 'vitest';
import { explainErrorFor } from './explain.js';

describe('explainErrorFor', () => {
  it.each([
    ['AI_NOT_CONFIGURED', 'AI explanations are not set up on this server.', false],
    ['AI_TIMEOUT', 'The AI service took too long. Try again.', true],
    ['AI_UNAVAILABLE', 'The AI service did not give a usable answer. Try again.', true],
    ['AI_BAD_RESPONSE', 'The AI service did not give a usable answer. Try again.', true],
    ['AI_RATE_LIMITED', 'Too many explanations for now. Try again later.', true],
    ['NOT_EXPLAINABLE', 'Only vulnerability findings can be explained.', false],
  ])('maps %s', (code, message, retryable) => {
    expect(explainErrorFor({ status: 500, code })).toEqual({ message, retryable });
  });

  it('falls back to the general wording for other errors', () => {
    expect(explainErrorFor({ status: 404, code: 'NOT_FOUND' })).toEqual({
      message: 'That was not found. It may have been deleted.',
      retryable: true,
    });
  });
});
