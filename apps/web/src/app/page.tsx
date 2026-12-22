import { EventList } from '@/modules/events/ui/event-list';
import { connection } from 'next/server';
import Link from 'next/link';
import { Brand } from '@/shared/ui/brand';
import { SeasonOrnament } from '@/shared/ui/season-ornament';
import {
  absoluteUrl,
  publicPageMetadata,
  siteDescription,
  siteName,
  siteTitle
} from '@/shared/seo/site';
import { JsonLd } from '@/shared/seo/json-ld';

export const metadata = publicPageMetadata({
  path: '/',
  title: siteTitle,
  description: siteDescription
});

export default async function Home() {
  await connection();
  return (
    <main id="main-content" tabIndex={-1} className="page-shell">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: siteName,
          url: absoluteUrl('/'),
          description: siteDescription,
          inLanguage: 'uk'
        }}
      />
      <header className="flex items-center gap-3 py-5">
        <Brand />
        <SeasonOrnament className="ml-auto sm:mx-auto" />
        <Link
          href="/account"
          className="action-link shrink-0 max-sm:hidden text-sm font-medium tracking-normal"
        >
          Мої події
        </Link>
      </header>
      <h1 className="sr-only">Афіша подій</h1>
      <EventList />
    </main>
  );
}
