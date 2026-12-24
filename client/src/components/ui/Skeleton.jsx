// Placeholder shown while data loads. Hidden from assistive technology; the page reports loading
// through its own role="status" text.
export function Skeleton({ lines = 3, className = '' }) {
  return (
    <div aria-hidden="true" className={`space-y-3 ${className}`}>
      {Array.from({ length: lines }, (_, index) => (
        <div
          key={index}
          className="skeleton h-4"
          style={{ width: `${90 - ((index * 13) % 40)}%` }}
        />
      ))}
    </div>
  );
}

// Shows the skeleton while loading, then the content fading in over its place.
export function SkeletonHandoff({ loading, skeleton, children }) {
  if (loading) return skeleton ?? <Skeleton />;
  return <div className="reveal">{children}</div>;
}
