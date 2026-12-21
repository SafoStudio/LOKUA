export function Loader({ label = 'Завантаження…' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-3 py-2 text-sm text-muted">
      <span aria-hidden="true" className="loader-mark" />
      {label}
    </span>
  );
}
