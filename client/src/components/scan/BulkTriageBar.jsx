import { useState } from 'react';
import { bulkTriage } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { messageFor } from '../../lib/errors.js';
import { validateTriage } from '../../lib/triage.js';
import { ProgressButton } from '../ui/ProgressButton.jsx';
import { TriageFields } from './TriageFields.jsx';

export const BULK_LIMIT = 100;

// Applies one triage decision to every selected finding. onDone receives the number updated.
export function BulkTriageBar({ projectId, findingIds, onDone }) {
  const { token } = useAuth();
  const [status, setStatus] = useState('ignored');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const tooMany = findingIds.length > BULK_LIMIT;

  async function apply(event) {
    event.preventDefault();
    if (tooMany) return;
    const check = validateTriage({ status, reason, note });
    if (check.error) {
      setError(check.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await bulkTriage(token, projectId, { findingIds, ...check.body });
      onDone(data.updated);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={apply}
      noValidate
      aria-label="Triage selected findings"
      className="space-y-4 rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h3 className="font-semibold">
        Triage {findingIds.length} selected finding{findingIds.length === 1 ? '' : 's'}
      </h3>
      {tooMany && (
        <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">
          Select up to {BULK_LIMIT} findings at a time.
        </p>
      )}
      <TriageFields
        idPrefix="bulk-triage"
        status={status}
        onStatusChange={setStatus}
        reason={reason}
        onReasonChange={setReason}
        note={note}
        onNoteChange={setNote}
        disabled={busy}
      />
      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <ProgressButton busy={busy} busyLabel="Applying..." disabled={tooMany}>
        Apply to selected
      </ProgressButton>
    </form>
  );
}
