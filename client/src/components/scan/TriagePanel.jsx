import { useEffect, useState } from 'react';
import { updateFindingTriage } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { messageFor } from '../../lib/errors.js';
import { validateTriage } from '../../lib/triage.js';
import { ProgressButton } from '../ui/ProgressButton.jsx';
import { TriageFields } from './TriageFields.jsx';

// Triage for one finding. Saving sends the status, and a reason only when it is ignored.
export function TriagePanel({ projectId, scanId, finding, onSaved }) {
  const { token } = useAuth();
  const [status, setStatus] = useState(finding.status);
  const [reason, setReason] = useState(finding.triage?.reason ?? '');
  const [note, setNote] = useState(finding.triage?.note ?? '');
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Only a different finding resets the form. A save updates the same finding, and keeps what was typed.
  useEffect(() => {
    setStatus(finding.status);
    setReason(finding.triage?.reason ?? '');
    setNote(finding.triage?.note ?? '');
    setError(null);
    setSaved(false);
  }, [finding.id]);

  async function save(event) {
    event.preventDefault();
    const check = validateTriage({ status, reason, note });
    if (check.error) {
      setError(check.error);
      setSaved(false);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const data = await updateFindingTriage(token, projectId, scanId, finding.id, check.body);
      setSaved(true);
      onSaved(data.finding);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4 rounded-lg bg-white p-4 shadow-sm">
      <h3 className="font-semibold">Triage this finding</h3>
      <TriageFields
        idPrefix={`triage-${finding.id}`}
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
      <div className="flex items-center gap-3">
        <ProgressButton busy={busy} busyLabel="Saving...">
          Save
        </ProgressButton>
        {saved && (
          <p role="status" className="text-sm">
            Saved.
          </p>
        )}
      </div>
    </form>
  );
}
