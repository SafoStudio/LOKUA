import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { SeasonSync } from '@/shared/ui/season-sync';
import { seasonFor } from '@/shared/styles/season';
import './globals.css';
import { MobileNav } from '@/modules/account/mobile-nav';
import { Session } from '@/modules/account/session';
import { NotificationProvider } from '@/shared/ui/notifications';
import { LoadingProvider } from '@/shared/ui/loader';

export const metadata: Metadata = {
  icons: { icon: '/icon.svg' },
  title: { default: 'LOKUA — Афіша подій', template: '%s · LOKUA' },
  description: 'Зустрічі та найближчі події наживо й онлайн в афіші LOKUA.'
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  await connection();
  return (
    <html lang="uk" data-season={seasonFor(new Date())}>
      <body className="flex min-h-dvh flex-col bg-white text-ink antialiased">
        <SeasonSync />
        <NotificationProvider>
          <LoadingProvider>
            <Session>
              {children}
              <MobileNav />
            </Session>
          </LoadingProvider>
        </NotificationProvider>
      </body>
    </html>
  );
}
