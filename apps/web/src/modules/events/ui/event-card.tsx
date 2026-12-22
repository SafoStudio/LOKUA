import Link from 'next/link';
import { EventCover } from './event-cover';
import type { EventSummary } from '../api/feed';
import { eventPath } from '../api/event-link';
import { FittedHeading } from '@/shared/ui/fitted-heading';

function descriptionPreview(description: string) {
  const limit = 160;
  const words = description.trim().split(/\s+/u);
  let result = '';
  for (const word of words) {
    if (result && result.length + word.length + 1 > limit) return result + '…';
    result += (result ? ' ' : '') + word;
  }
  return result;
}

export function EventMeta({ event }: { event: EventSummary }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      <span className="text-accent">{event.format === 'ONLINE' ? 'Онлайн' : 'Наживо'}</span>
      {event.firstStartsAt && (
        <time className="min-w-0" dateTime={event.firstStartsAt}>
          {new Intl.DateTimeFormat('uk-UA', {
            dateStyle: 'long',
            timeStyle: 'short',
            timeZone: event.timezone
          }).format(new Date(event.firstStartsAt))}
        </time>
      )}
    </p>
  );
}
export function EventCard({
  event,
  featured = false,
  eager = false
}: {
  event: EventSummary;
  featured?: boolean;
  eager?: boolean;
}) {
  return (
    <Link
      href={eventPath(event.slug)}
      className={`section-rule group grid min-w-0 gap-4 ${featured ? 'min-h-[30rem] grid-rows-[12rem_auto] sm:min-h-[33rem] sm:grid-rows-[15rem_auto] md:min-h-[23rem] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:grid-rows-[auto] md:items-center md:gap-8' : 'h-full grid-cols-[auto_minmax(0,1fr)] items-center'}`}
    >
      <EventCover
        event={event}
        variant={featured ? 'featured' : 'thumbnail'}
        eager={featured || eager}
      />
      <div className="min-w-0">
        <EventMeta event={event} />
        <FittedHeading
          as="h3"
          text={event.title}
          className={`mt-2 wrap-break-word group-hover:underline ${featured ? 'editorial-title text-[clamp(2rem,5vw,3.5rem)]' : 'text-lg font-medium'}`}
        />
        {featured && (
          <p className="mt-3 max-w-prose wrap-break-word text-muted">
            {descriptionPreview(event.description)}
          </p>
        )}
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
          <span>
            {event.status === 'FULL'
              ? 'Місць немає'
              : event.participationMode === 'REQUEST'
                ? 'За заявкою'
                : 'Вільний запис'}
          </span>
          {event.tags
            .filter((tag) => !tag.startsWith('demo-'))
            .map((tag) => (
              <span key={tag} className="min-w-0 max-w-full wrap-break-word">
                #{tag}
              </span>
            ))}
        </p>
      </div>
    </Link>
  );
}
