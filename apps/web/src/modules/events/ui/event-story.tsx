import { EventMeta } from './event-card';
import { EventCover } from './event-cover';
import type { EventSummary } from '../api/feed';
export type Story = EventSummary & {
  organizer: { name: string | null };
  isFree: boolean;
  priceText: string | null;
  approvedParticipantCount: number;
};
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
            <dd>{event.organizer.name}</dd>
          </div>
        )}
        <div>
          <dt>Учасники</dt>
          <dd>{event.approvedParticipantCount}</dd>
        </div>
        <div>
          <dt>Вартість</dt>
          <dd>{event.isFree ? 'Безкоштовно' : event.priceText || 'Платна подія'}</dd>
        </div>
      </dl>
    </article>
  );
}
