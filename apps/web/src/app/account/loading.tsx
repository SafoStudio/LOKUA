import { Loader } from '@/shared/ui/loader';

export default function Loading() {
  return (
    <main id="main-content" tabIndex={-1} className="page-shell py-8">
      <Loader />
    </main>
  );
}
