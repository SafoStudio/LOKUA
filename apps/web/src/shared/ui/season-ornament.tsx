import Link from 'next/link';

export function SeasonOrnament({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`season-ornament ${className}`} />;
}

export function SeasonFinish() {
  return (
    <footer className="page-shell mt-auto pb-5">
      <div aria-hidden="true" className="season-finish">
        <SeasonOrnament />
      </div>
      <nav
        aria-label="Інформація про LOKUA"
        className="flex flex-wrap justify-center gap-x-5 text-sm text-muted"
      >
        <Link className="min-h-8 py-1 hover:underline" href="/terms">
          Умови користування
        </Link>
        <Link className="min-h-8 py-1 hover:underline" href="/privacy">
          Конфіденційність
        </Link>
      </nav>
    </footer>
  );
}
