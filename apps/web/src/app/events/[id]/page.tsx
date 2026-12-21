import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { z } from 'zod';
import { getPublicEvent } from '@/modules/events/api/feed';
import { HttpError } from '@/shared/api/json';
import { Participation } from '@/modules/events/ui/participation';

const readEvent = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) notFound();
  try {
    return (await getPublicEvent(id)).data;
  } catch (error) {
    if (error instanceof HttpError && [403, 404].includes(error.status)) return null;
    throw error;
  }
});
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const event = await readEvent((await params).id);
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
  const { id } = await params;
  const event = await readEvent(id);
  const closed =
    !!event &&
    (event.status !== 'PUBLISHED' ||
      !event.firstStartsAt ||
      new Date(event.firstStartsAt) <= new Date());
  return (
    <main className="page-shell py-6 sm:py-10">
      <Link className="text-link" href="/">
        ← Афіша подій
      </Link>
      <Participation id={id} preview={event} closed={closed} />
    </main>
  );
}
