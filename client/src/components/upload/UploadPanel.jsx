import { useRef, useState } from 'react';
import { ProgressButton } from '../ui/ProgressButton.jsx';
import { messageFor } from '../../lib/errors.js';
import { describeSelection, pickPackageFiles } from '../../lib/upload.js';

// Drag and drop, or the file picker, for package.json and package-lock.json.
// onUpload receives { packageJson?, packageLock? } and may throw an ApiError.
export function UploadPanel({ onUpload }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  function choose(fileList) {
    const result = pickPackageFiles(fileList);
    setError(result.error);
    setStatus(null);
    setSelected(result.files);
  }

  async function upload() {
    setBusy(true);
    setError(null);
    try {
      const data = await onUpload(selected);
      setStatus(data);
      setSelected(null);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!busy) choose(event.dataTransfer.files);
        }}
        className={`rounded-lg border-2 border-dashed p-6 text-center ${
          dragging ? 'border-slate-900 bg-slate-100' : 'border-slate-300 bg-white'
        }`}
      >
        <p className="text-sm text-slate-700">
          Drop <span className="font-mono">package.json</span> or{' '}
          <span className="font-mono">package-lock.json</span> here
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Each file up to 5 MB. Upload both if you have them.
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="mt-3 rounded border border-slate-300 bg-white px-3 py-1 text-sm disabled:opacity-60"
        >
          Choose files
        </button>
        <input
          ref={inputRef}
          id="upload-files"
          type="file"
          multiple
          accept=".json,application/json"
          aria-label="Package files"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            choose(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      {selected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-slate-100 p-3 text-sm">
          <p>
            Ready to upload: <span className="font-mono">{describeSelection(selected)}</span>
          </p>
          <ProgressButton type="button" busy={busy} busyLabel="Uploading..." onClick={upload}>
            Upload
          </ProgressButton>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-900">
          Uploaded {status.upload.counts.total} dependencies
          {status.upload.approximate ? ' (approximate: package.json only)' : ''}.
        </p>
      )}
    </div>
  );
}
