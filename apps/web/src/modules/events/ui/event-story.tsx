import Image from 'next/image';
import { EventExtras } from './event-extras';
import { EventMeta } from './event-card';
import { EventCover } from './event-cover';
import Link from 'next/link';
import type { EventDetail, EventLabels } from '../api/event-schemas';
import { ratingLabel } from '../api/review';
import { FittedHeading } from '@/shared/ui/fitted-heading';
export type Story = EventDetail;
export function EventStory({ event, labels }: { event: Story; labels?: EventLabels }) {
  return (
    <article className="section-rule detail-rule mt-8">
      <div className="grid gap-6 xl:grid-cols-2 xl:items-start xl:gap-12">
        <div className="min-w-0">
          <EventMeta event={event} />
          <FittedHeading
            text={event.title}
            className="editorial-title my-6 wrap-break-word text-[clamp(2.5rem,6vw,5rem)]"
          />
          <p className="max-w-prose wrap-break-word whitespace-pre-line">{event.description}</p>
        </div>
        <div className="min-w-0 max-w-2xl">
          <EventCover event={event} variant="detail" />
        </div>
      </div>
      <section
        className="event-information mt-6 border-t border-rule pt-4"
        aria-label="Інформація про подію"
      >
        <dl className="event-facts">
          {event.organizer.name && (
            <div className="event-organizer col-span-full xl:col-span-1">
              <dt>Організатор</dt>
              <dd className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 xl:flex-col xl:items-start">
                {event.organizer.id ? (
                  <Link className="text-link" href={'/organizers/' + event.organizer.id}>
                    {event.organizer.name}
                  </Link>
                ) : (
                  event.organizer.name
                )}
                <span className="text-sm font-normal text-muted">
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
            <dt>Режим участі</dt>
            <dd>{event.participationMode === 'FREE' ? 'Вільний запис' : 'За заявкою'}</dd>
          </div>
          {event.status !== 'PUBLISHED' && (
            <div>
              <dt>Статус</dt>
              <dd>
                {event.status === 'FULL'
                  ? 'Місць немає'
                  : event.status === 'COMPLETED'
                    ? 'Завершена'
                    : 'Скасована'}
              </dd>
            </div>
          )}
          {event.status === 'CANCELLED' && event.cancellationReason && (
            <div className="col-span-full">
              <dt>Причина скасування</dt>
              <dd>{event.cancellationReason}</dd>
            </div>
          )}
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
                <time dateTime={event.firstEndsAt}>
                  {new Intl.DateTimeFormat('uk-UA', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Europe/Kyiv'
                  }).format(new Date(event.firstEndsAt))}
                </time>
              </dd>
            </div>
          )}
          {event.itemsToBring && (
            <div className="col-span-full">
              <dt>Що взяти</dt>
              <dd>{event.itemsToBring}</dd>
            </div>
          )}
        </dl>
        <EventExtras event={event} labels={labels} />
      </section>
      {event.mediaUrls.length > 0 && (
        <div className="my-4 flex flex-wrap gap-3">
          {event.mediaUrls.map((url) => (
            <Image
              key={url}
              src={url}
              unoptimized
              width={180}
              height={120}
              className="h-30 w-45 max-w-full object-cover"
              alt="Фото події"
            />
          ))}
        </div>
      )}
    </article>
  );
}
