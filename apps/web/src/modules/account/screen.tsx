import type { ReactNode } from 'react';
import Link from 'next/link';
export function Screen({
  title,
  children,
  back = '/',
  backLabel = 'Афіша подій'
}: {
  title: string;
  children: ReactNode;
  back?: string;
  backLabel?: string;
}) {
  return (
    <main className="page-shell py-6 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <Link href={back} className="text-link">
          ← {backLabel}
        </Link>
        <h1 className="editorial-title mt-9 mb-7 text-4xl sm:text-6xl">{title}</h1>
        {children}
      </div>
    </main>
  );
}
