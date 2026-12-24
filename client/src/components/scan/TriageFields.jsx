import { PillSwitch } from '../ui/PillSwitch.jsx';
import { NOTE_MAX, REASON_MAX, TRIAGE_STATUSES } from '../../lib/triage.js';

// The status, reason and note inputs shared by the single and bulk triage forms.
export function TriageFields({
  idPrefix,
  status,
  onStatusChange,
  reason,
  onReasonChange,
  note,
  onNoteChange,
  disabled = false,
}) {
  return (
    <div className="space-y-3">
      <PillSwitch
        id={`${idPrefix}-status`}
        label="Triage status"
        variant="filter"
        options={TRIAGE_STATUSES}
        value={status}
        onChange={onStatusChange}
      />

      {status === 'ignored' && (
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-reason`} className="block text-sm font-medium">
            Reason for ignoring (required)
          </label>
          <textarea
            id={`${idPrefix}-reason`}
            value={reason}
            maxLength={REASON_MAX}
            rows={2}
            disabled={disabled}
            aria-describedby={`${idPrefix}-reason-hint`}
            onChange={(event) => onReasonChange(event.target.value)}
            className="w-full rounded border border-slate-300 bg-white p-2 text-sm"
          />
          <p id={`${idPrefix}-reason-hint`} className="text-xs text-slate-600">
            3 to {REASON_MAX} characters. Ignored findings keep this reason.
          </p>
        </div>
      )}

      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-note`} className="block text-sm font-medium">
          Note (optional)
        </label>
        <textarea
          id={`${idPrefix}-note`}
          value={note}
          maxLength={NOTE_MAX}
          rows={2}
          disabled={disabled}
          onChange={(event) => onNoteChange(event.target.value)}
          className="w-full rounded border border-slate-300 bg-white p-2 text-sm"
        />
      </div>
    </div>
  );
}
