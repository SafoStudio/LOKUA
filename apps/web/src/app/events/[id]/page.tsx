import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { z } from 'zod';
import { getPublicEvent } from '@/modules/events/api/feed';
import { EventMeta } from '@/modules/events/ui/event-card';
import { HttpError } from '@/shared/api/json';
import { EventCover } from '@/modules/events/ui/event-cover';

const readEvent = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) notFound();
  try {
    return (await getPublicEvent(id)).data;
  } catch (error) {
    if (error instanceof HttpError && [403, 404].includes(error.status)) notFound();
    throw error;
  }
});
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const event = await readEvent((await params).id);
  return { title: event.title, description: event.description };
}
export default async function EventPage({ params }: Props) {
  const event = await readEvent((await params).id);
  return (
    <main className="page-shell py-8">
      <Link href="/" className="text-accent hover:underline">
        ← Афіша подій
      </Link>
      <article className="section-rule mt-8">
        <EventMeta event={event} />
        <h1 className="editorial-title my-6 break-words text-[clamp(2.5rem,7vw,6rem)]">
          {event.title}
        </h1>
        <p className="max-w-prose whitespace-pre-line">{event.description}</p>
        <div className="mt-6 max-w-2xl">
          <EventCover event={event} large />
        </div>
        <dl className="mt-8 grid max-w-lg grid-cols-2 gap-3 border-t border-rule pt-5">
          {event.organizer.name && (
            <>
              <dt>Організатор</dt>
              <dd>{event.organizer.name}</dd>
            </>
          )}
          <dt>Учасники</dt>
          <dd>{event.approvedParticipantCount}</dd>
          <dt>Вартість</dt>
          <dd>{event.isFree ? 'Безкоштовно' : event.priceText || 'Платна подія'}</dd>
        </dl>
      </article>
    </main>
  );
}
