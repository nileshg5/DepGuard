import { ProgressButton } from '../ui/ProgressButton.jsx';
import { Pagination } from '../ui/Pagination.jsx';
import { EmptyState } from '../ui/StateViews.jsx';

export function UploadList({
  items,
  total,
  page,
  limit,
  onPageChange,
  onScan,
  onDelete,
  scanningId,
  busy,
}) {
  if (items.length === 0) {
    return (
      <EmptyState title="No uploads yet">
        Upload a package.json or package-lock.json above to get started.
      </EmptyState>
    );
  }
  return (
    <div>
      <ul className="divide-y divide-slate-200 rounded-lg bg-white shadow-sm">
        {items.map((upload) => (
          <li
            key={upload.id}
            className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
          >
            <div className="min-w-0 space-y-1">
              <p className="font-medium">
                {upload.sourceType === 'lockfile' ? 'Lockfile upload' : 'package.json upload'}
              </p>
              <p className="text-slate-600">
                {upload.counts.total} dependencies ({upload.counts.direct} direct,{' '}
                {upload.counts.transitive} indirect) · Uploaded{' '}
                {new Date(upload.createdAt).toLocaleString()}
              </p>
              {upload.approximate && (
                <span className="inline-block rounded bg-sky-100 px-2 py-0.5 text-xs text-sky-900">
                  Approximate
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <ProgressButton
                type="button"
                busy={scanningId === upload.id}
                busyLabel="Scanning..."
                disabled={busy}
                onClick={() => onScan(upload)}
                aria-label={`Scan upload from ${new Date(upload.createdAt).toLocaleString()}`}
              >
                Scan
              </ProgressButton>
              <button
                type="button"
                onClick={() => onDelete(upload)}
                disabled={busy}
                className="rounded border border-red-300 bg-white px-3 py-2 text-red-800 disabled:opacity-60"
                aria-label={`Delete upload from ${new Date(upload.createdAt).toLocaleString()}`}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
      <Pagination
        page={page}
        limit={limit}
        total={total}
        onPageChange={onPageChange}
        disabled={busy}
      />
    </div>
  );
}
