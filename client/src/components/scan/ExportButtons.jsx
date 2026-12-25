import { useState } from 'react';
import { downloadScanExport } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { saveFile } from '../../lib/download.js';
import { messageFor } from '../../lib/errors.js';
import { ProgressButton } from '../ui/ProgressButton.jsx';

// Downloads this scan as a Markdown or CSV report. Only one export runs at a time, and a failed
// export shows its reason; the user simply presses the button again to retry.
export function ExportButtons({ projectId, scanId }) {
  const { token } = useAuth();
  const [busyFormat, setBusyFormat] = useState(null);
  const [error, setError] = useState(null);

  async function exportAs(format) {
    setBusyFormat(format);
    setError(null);
    try {
      const { blob, filename } = await downloadScanExport(token, projectId, scanId, format);
      saveFile(blob, filename);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusyFormat(null);
    }
  }

  const busy = busyFormat !== null;

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        <ProgressButton
          type="button"
          busy={busyFormat === 'md'}
          busyLabel="Exporting..."
          disabled={busy && busyFormat !== 'md'}
          onClick={() => exportAs('md')}
        >
          Export Markdown
        </ProgressButton>
        <ProgressButton
          type="button"
          busy={busyFormat === 'csv'}
          busyLabel="Exporting..."
          disabled={busy && busyFormat !== 'csv'}
          onClick={() => exportAs('csv')}
        >
          Export CSV
        </ProgressButton>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
