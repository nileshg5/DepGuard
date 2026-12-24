// Turns an ApiError (or any error) into one plain sentence for the user.
// The server's own message is shown only where it is already a plain sentence.

export const SESSION_EXPIRED_MESSAGE = 'Your session expired. Sign in again.';

const FALLBACK = 'Something went wrong. Try again.';

// context: 'scan' changes the wording of the 429 message, because scans have their own limit.
export function messageFor(error, { context } = {}) {
  if (!error) return FALLBACK;
  const { status, code, message } = error;

  if (code === 'NETWORK') return 'Could not reach the server. Check your connection and try again.';
  if (status === 401) return message || 'Sign in to continue.';
  if (status === 404) return 'That was not found. It may have been deleted.';
  if (status === 409) return message || 'That conflicts with an existing record.';
  if (status === 413) return 'That file is too large. Each file must be 5 MB or smaller.';
  if (status === 429) {
    return context === 'scan'
      ? 'You have reached the scan limit for now. Try again later.'
      : 'Too many requests. Wait a little and try again.';
  }
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  if (status === 400 && message) return message;
  return message || FALLBACK;
}
