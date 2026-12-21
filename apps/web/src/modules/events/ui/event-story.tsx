import Image from 'next/image';
import { EventExtras } from './event-extras';
import { EventMeta } from './event-card';
import { EventCover } from './event-cover';
import Link from 'next/link';
import type { detail } from '../api/feed';
import type { z } from 'zod';
import { ratingLabel } from '../api/review';
export type Story = z.infer<typeof detail>;
export function EventStory({ event }: { event: Story }) {
  return (
    <article className="section-rule detail-rule mt-8">
      <div className="grid gap-6 xl:grid-cols-2 xl:items-start xl:gap-12">
        <div className="min-w-0">
          <EventMeta event={event} />
          <h1 className="editorial-title my-6 wrap-anywhere text-[clamp(2.5rem,6vw,5rem)]">
            {event.title}
          </h1>
          <p className="max-w-prose wrap-anywhere whitespace-pre-line">{event.description}</p>
        </div>
        <div className="min-w-0 max-w-2xl">
          <EventCover event={event} large />
        </div>
      </div>
      <dl className="event-facts">
        {event.organizer.name && (
          <div className="col-span-full xl:col-span-2">
            <dt>Організатор</dt>
            <dd>
              {event.organizer.id ? (
                <Link className="text-link" href={'/organizers/' + event.organizer.id}>
                  {event.organizer.name}
                </Link>
              ) : (
                event.organizer.name
              )}
              <span className="block text-sm">
                {ratingLabel(event.organizer)} · Оцінок: {event.organizer.ratingCount}
              </span>
            </dd>
          </div>
        )}
        <div>
          <dt>Учасники</dt>
          <dd>
            Іде {event.approvedParticipantCount}
            {event.capacityLimit !== null && ' із ' + event.capacityLimit}
          </dd>
        </div>
        <div>
          <dt>Вартість</dt>
          <dd>{event.isFree ? 'Безкоштовно' : event.priceText || 'Платна подія'}</dd>
        </div>
        <div>
          <dt>Віковий ценз</dt>
          <dd>
            {event.ageRestriction === 'ALL'
              ? 'Без обмежень'
              : event.ageRestriction === 'SIXTEEN_PLUS'
                ? '16+'
                : '18+'}
          </dd>
        </div>
        {event.firstEndsAt && (
          <div>
            <dt>Завершення</dt>
            <dd>
              {new Intl.DateTimeFormat('uk-UA', {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: 'Europe/Kyiv'
              }).format(new Date(event.firstEndsAt))}
            </dd>
          </div>
        )}
        {event.itemsToBring && (
          <div>
            <dt>Що взяти</dt>
            <dd>{event.itemsToBring}</dd>
          </div>
        )}
      </dl>
      {event.mediaUrls.length > 0 && (
        <div className="my-4 flex flex-wrap gap-3">
          {event.mediaUrls.map((url) => (
            <Image
              key={url}
              src={url}
              unoptimized
              width={180}
              height={120}
              className="object-cover"
              alt="Фото події"
            />
          ))}
        </div>
      )}
      <EventExtras event={event} />
    </article>
  );
}
