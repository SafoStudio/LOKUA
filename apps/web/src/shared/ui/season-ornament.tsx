export function SeasonOrnament({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`season-ornament ${className}`} />;
}

export function SeasonFinish() {
  return (
    <div aria-hidden="true" className="season-finish">
      <SeasonOrnament />
    </div>
  );
}
