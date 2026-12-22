import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { getPublicEvent } from '@/modules/events/api/feed';
import { eventPath, isEventReference } from '@/modules/events/api/event-link';
import { HttpError } from '@/shared/api/json';
import { Participation } from '@/modules/events/ui/participation';
import { SeasonOrnament } from '@/shared/ui/season-ornament';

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
export async function generateMetadata({ params }: Props) {
  const event = await readEvent((await params).slug);
  return event
    ? {
        title: event.title,
        description: event.description,
        openGraph: {
          title: event.title,
          description: event.description,
          ...(event.coverUrl ? { images: [event.coverUrl] } : {})
        }
      }
    : { title: 'Подія', robots: { index: false } };
}
export default async function EventPage({ params }: Props) {
  const { slug } = await params;
  const event = await readEvent(slug);
  if (event && event.slug !== slug) permanentRedirect(eventPath(event.slug));
  const closed =
    !!event &&
    (event.status !== 'PUBLISHED' ||
      !event.firstStartsAt ||
      new Date(event.firstStartsAt) <= new Date());
  return (
    <main className="page-shell py-6 sm:py-10">
      <div className="flex items-center justify-between gap-3">
        <Link className="text-link" href="/">
          ← Афіша подій
        </Link>
        <SeasonOrnament />
      </div>
      <Participation reference={slug} preview={event} closed={closed} />
    </main>
  );
}
