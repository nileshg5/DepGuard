// The button turns into an indeterminate bar while its request runs. There is no percentage:
// the scan request is synchronous, so the server gives no progress to show.
export function ProgressButton({
  busy = false,
  busyLabel,
  children,
  className = '',
  type = 'submit',
  ...props
}) {
  return (
    <button
      type={type}
      {...props}
      disabled={busy || props.disabled}
      aria-busy={busy}
      className={`progress-track relative inline-flex min-w-28 items-center justify-center rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-60 ${className}`}
    >
      <span className={busy ? 'invisible' : ''}>{children}</span>
      {busy && (
        <>
          <span className="absolute inset-0 flex items-center justify-center" role="status">
            {busyLabel}
          </span>
          <span aria-hidden="true" className="progress-bar rounded bg-slate-400/70" />
        </>
      )}
    </button>
  );
}
