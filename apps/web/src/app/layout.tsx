import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import localFont from 'next/font/local';
import { SeasonProvider } from '@/shared/ui/season-sync';
import {
  parseSeasonPreference,
  resolveSeason,
  seasonPreferenceCookie
} from '@/shared/styles/season';
import './globals.css';
import { MobileNav } from '@/modules/account/mobile-nav';
import { Session } from '@/modules/account/session';
import { NotificationProvider } from '@/shared/ui/notifications';
import { LoadingProvider } from '@/shared/ui/loader';
import { brandIcon } from '@/shared/ui/brand';
import { SeasonFinish } from '@/shared/ui/season-ornament';
import { privateRobots, siteDescription, siteTitle, siteUrl } from '@/shared/seo/site';
import { WebVitals } from '@/shared/ui/web-vitals';
import { BrowserDiagnostics } from '@/shared/ui/browser-diagnostics';
import { uk } from '@/shared/i18n/uk';

const serif = localFont({
  src: '../shared/styles/fonts/Alegreya-Variable.woff2',
  weight: '400 900',
  variable: '--font-lokua-serif',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
  fallback: ['Georgia', 'serif']
});

const sans = localFont({
  src: [
    { path: '../shared/styles/fonts/AlegreyaSans-Regular.woff2', weight: '400' },
    { path: '../shared/styles/fonts/AlegreyaSans-Medium.woff2', weight: '500' },
    { path: '../shared/styles/fonts/AlegreyaSans-Bold.woff2', weight: '700' }
  ],
  variable: '--font-lokua-sans',
  display: 'swap',
  fallback: ['Arial', 'sans-serif']
});

export const metadata: Metadata = {
  metadataBase: siteUrl,
  icons: { icon: brandIcon, apple: '/icon-192.png' },
  title: { default: siteTitle, template: '%s · LOKUA' },
  description: siteDescription,
  applicationName: 'LOKUA',
  robots: privateRobots,
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
    other: process.env.BING_SITE_VERIFICATION
      ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION }
      : undefined
  }
};

export const viewport: Viewport = { themeColor: '#163847', colorScheme: 'light' };

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const preference = parseSeasonPreference((await cookies()).get(seasonPreferenceCookie)?.value);
  return (
    <html
      lang="uk"
      data-season={resolveSeason(preference, new Date())}
      className={`${sans.variable} ${serif.variable}`}
    >
      <body className="flex min-h-dvh flex-col bg-canvas font-sans text-base text-ink antialiased">
        <a className="skip-link" href="#main-content">
          {uk.accessibility.skipToContent}
        </a>
        {process.env.NEXT_PUBLIC_WEB_VITALS_DEBUG === '1' && <WebVitals />}
        <BrowserDiagnostics />
        <SeasonProvider initialPreference={preference}>
          <NotificationProvider>
            <LoadingProvider>
              <Session>
                {children}
                <SeasonFinish />
                <MobileNav />
              </Session>
            </LoadingProvider>
          </NotificationProvider>
        </SeasonProvider>
      </body>
    </html>
  );
}
