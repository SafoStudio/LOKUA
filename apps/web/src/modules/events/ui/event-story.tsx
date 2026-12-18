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
  );
}
