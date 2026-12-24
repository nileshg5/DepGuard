// Shown for uploads that came from package.json alone: the versions are not exact.
export function ApproximateNote({ approximate }) {
  if (!approximate) return null;
  return (
    <p className="rounded bg-sky-50 p-3 text-sm text-sky-900">
      <strong className="font-semibold">Approximate.</strong> This was built from package.json
      alone, so the installed versions are not exact. Upload package-lock.json for exact results.
    </p>
  );
}
