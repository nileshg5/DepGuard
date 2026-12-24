import { useState } from 'react';
import { ProgressButton } from '../ui/ProgressButton.jsx';
import { messageFor } from '../../lib/errors.js';

// Name and description form, used for creating and for editing a project.
// onSubmit receives { name, description } (trimmed) and may throw an ApiError.
export function ProjectEditor({
  idPrefix,
  initialName = '',
  initialDescription = '',
  submitLabel,
  busyLabel,
  onSubmit,
  onCancel,
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name for the project.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onSubmit({ name: trimmed, description: description.trim() });
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <div>
        <label htmlFor={`${idPrefix}-name`} className="block text-sm font-medium">
          Name
        </label>
        <input
          id={`${idPrefix}-name`}
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-description`} className="block text-sm font-medium">
          Description <span className="font-normal text-slate-600">(optional)</span>
        </label>
        <textarea
          id={`${idPrefix}-description`}
          maxLength={500}
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
        />
      </div>
      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <ProgressButton busy={busy} busyLabel={busyLabel}>
          {submitLabel}
        </ProgressButton>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-slate-300 bg-white px-4 py-2 text-sm"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
