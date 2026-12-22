import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { getPublicEvent, getPublicEventLabels, type EventLabels } from '@/modules/events/api/feed';
import { eventPath, isEventReference } from '@/modules/events/api/event-link';
import { HttpError } from '@/shared/api/json';
import { Participation } from '@/modules/events/ui/participation';
import { SeasonOrnament } from '@/shared/ui/season-ornament';
import { absoluteUrl, publicPageMetadata, siteName } from '@/shared/seo/site';
import { JsonLd } from '@/shared/seo/json-ld';

const readEvent = cache(async (reference: string) => {
  if (!isEventReference(reference)) notFound();
  try {
    return (await getPublicEvent(reference)).data;
  } catch (error) {
    if (error instanceof HttpError && [403, 404].includes(error.status)) return null;
    throw error;
  }
});
type Props = { params: Promise<{ slug: string }> };

function eventStructuredData(event: Awaited<ReturnType<typeof getPublicEvent>>['data'], labels?: EventLabels) {
  const url = absoluteUrl(eventPath(event.slug));
  const publicAddress = event.location?.address;
  const eligibleForEventMarkup = event.firstStartsAt &&
    ['PUBLISHED', 'FULL'].includes(event.status) &&
    event.format === 'OFFLINE' && event.participationMode === 'FREE' && publicAddress;
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: event.title,
    description: event.description,
    url,
    inLanguage: 'uk',
    isPartOf: { '@type': 'WebSite', name: siteName, url: absoluteUrl('/') },
    ...(labels?.city ? { contentLocation: { '@type': 'City', name: labels.city.name } } : {}),
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Афіша подій', item: absoluteUrl('/') },
        { '@type': 'ListItem', position: 2, name: event.title, item: url }
      ]
    },
    ...(eligibleForEventMarkup ? {
      mainEntity: {
        '@type': 'Event',
        name: event.title,
        description: event.description,
        startDate: event.firstStartsAt,
        endDate: event.firstEndsAt ?? undefined,
        url,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: { '@type': 'Place', address: publicAddress },
        isAccessibleForFree: event.isFree,
        ...(event.coverUrl ? { image: event.coverUrl } : {})
      }
    } : {})
  };
}

export async function generateMetadata({ params }: Props) {
  const event = await readEvent((await params).slug);
  if (!event) return { title: 'Подія', robots: { index: false, follow: false } };

  const description = event.description.trim().replace(/\s+/g, ' ');
  return publicPageMetadata({
    path: eventPath(event.slug),
    title: event.title,
    description: description.length > 160 ? description.slice(0, 157).trimEnd() + '…' : description,
    ...(event.coverUrl && /^https?:\/\//i.test(event.coverUrl)
      ? { image: { url: event.coverUrl, alt: event.title } }
      : {})
  });
}
export default async function EventPage({ params }: Props) {
  const { slug } = await params;
  const event = await readEvent(slug);
  if (event && event.slug !== slug) permanentRedirect(eventPath(event.slug));
  const labels = event ? await getPublicEventLabels(event) : undefined;
  const closed =
    !!event &&
    (event.status !== 'PUBLISHED' ||
      !event.firstStartsAt ||
      new Date(event.firstStartsAt) <= new Date());
  return (
    <main id="main-content" tabIndex={-1} className="page-shell py-6 sm:py-10">
      {event && <JsonLd data={eventStructuredData(event, labels)} />}
      <div className="flex items-center justify-between gap-3">
        <Link className="text-link" href="/">
          ← Афіша подій
        </Link>
        <SeasonOrnament />
      </div>
      <Participation reference={slug} preview={event} labels={labels} closed={closed} />
    </main>
  );
}
