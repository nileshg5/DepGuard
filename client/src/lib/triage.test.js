import { describe, expect, it } from 'vitest';
import { validateTriage } from './triage.js';

describe('validateTriage', () => {
  it('requires a reason of at least 3 characters to ignore', () => {
    expect(validateTriage({ status: 'ignored', reason: ' ab ', note: '' }).error).toMatch(
      /Give a reason of 3 to 200 characters/,
    );
  });

  it('refuses a reason over 200 characters', () => {
    const { error } = validateTriage({ status: 'ignored', reason: 'x'.repeat(201), note: '' });
    expect(error).toBe('The reason must be 200 characters or fewer.');
  });

  it('sends the trimmed reason only when ignored', () => {
    expect(validateTriage({ status: 'ignored', reason: '  Test only  ', note: '' }).body).toEqual({
      status: 'ignored',
      reason: 'Test only',
    });
    expect(validateTriage({ status: 'fixed', reason: 'left over', note: '' }).body).toEqual({
      status: 'fixed',
    });
  });

  it('sends the note only when it has text, and refuses one over 500 characters', () => {
    expect(validateTriage({ status: 'open', reason: '', note: '   ' }).body).toEqual({
      status: 'open',
    });
    expect(validateTriage({ status: 'open', reason: '', note: ' check later ' }).body).toEqual({
      status: 'open',
      note: 'check later',
    });
    expect(validateTriage({ status: 'open', reason: '', note: 'n'.repeat(501) }).error).toBe(
      'The note must be 500 characters or fewer.',
    );
  });
});
