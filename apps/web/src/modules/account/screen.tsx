import type { ReactNode } from 'react';
import Link from 'next/link';
import { FittedHeading } from '@/shared/ui/fitted-heading';
import { SeasonOrnament } from '@/shared/ui/season-ornament';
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
    <main id="main-content" tabIndex={-1} className="page-shell py-6 sm:py-10">
      <div className="flex items-center justify-between gap-3">
        <Link href={back} className="text-link">
          ← {backLabel}
        </Link>
        <SeasonOrnament />
      </div>
      <FittedHeading text={title} className="editorial-title mt-9 mb-7 text-4xl sm:text-6xl" />
      {children}
    </main>
  );
}
