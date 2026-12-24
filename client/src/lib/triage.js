// Rules the triage forms check before sending. The server checks the same things again.
export const TRIAGE_STATUSES = [
  { value: 'open', label: 'Open' },
  { value: 'fixed', label: 'Fixed' },
  { value: 'ignored', label: 'Ignored' },
];

export const REASON_MIN = 3;
export const REASON_MAX = 200;
export const NOTE_MAX = 500;

// Returns { error, body }. body is what the API takes: a reason only for ignored findings.
export function validateTriage({ status, reason, note }) {
  const trimmedReason = reason.trim();
  const trimmedNote = note.trim();

  if (status === 'ignored') {
    if (trimmedReason.length < REASON_MIN) {
      return {
        error: `Give a reason of ${REASON_MIN} to ${REASON_MAX} characters to ignore a finding.`,
        body: null,
      };
    }
    if (trimmedReason.length > REASON_MAX) {
      return { error: `The reason must be ${REASON_MAX} characters or fewer.`, body: null };
    }
  }
  if (trimmedNote.length > NOTE_MAX) {
    return { error: `The note must be ${NOTE_MAX} characters or fewer.`, body: null };
  }

  const body = { status };
  if (status === 'ignored') body.reason = trimmedReason;
  if (trimmedNote) body.note = trimmedNote;
  return { error: null, body };
}
