export function Pagination({ page, limit, total, onPageChange, disabled = false }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3 text-sm">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={disabled || page <= 1}
        className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
      >
        Previous
      </button>
      <span aria-live="polite" className="text-slate-700">
        Page {page} of {pages} ({total} in total)
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={disabled || page >= pages}
        className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
      >
        Next
      </button>
    </nav>
  );
}
