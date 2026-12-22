import Link from 'next/link';
import { EventCover } from './event-cover';
import type { EventSummary } from '../api/feed';
import { eventPath } from '../api/event-link';

export function EventMeta({ event }: { event: EventSummary }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      <span className="text-accent">{event.format === 'ONLINE' ? 'Онлайн' : 'Наживо'}</span>
      {event.firstStartsAt && (
        <time dateTime={event.firstStartsAt}>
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
  featured = false
}: {
  event: EventSummary;
  featured?: boolean;
}) {
  return (
    <Link
      href={eventPath(event.slug)}
      className={`section-rule group grid min-w-0 gap-4 overflow-hidden ${featured ? 'h-[30rem] grid-rows-[12rem_minmax(0,1fr)] sm:h-[33rem] sm:grid-rows-[15rem_minmax(0,1fr)] md:h-[23rem] md:grid-cols-[1.1fr_1fr] md:grid-rows-1 md:items-center md:gap-8 [&>img]:h-full' : 'h-full grid-cols-[auto_minmax(0,1fr)] items-center'}`}
    >
      <EventCover event={event} large={featured} />
      <div className="min-w-0">
        <EventMeta event={event} />
        <h3
          className={`mt-2 line-clamp-2 wrap-anywhere group-hover:underline ${featured ? 'editorial-title text-[clamp(2rem,5vw,3.5rem)]' : 'text-lg font-medium'}`}
        >
          {event.title}
        </h3>
        {featured && (
          <p className="mt-3 line-clamp-2 max-w-prose wrap-anywhere text-muted md:line-clamp-3">
            {event.description}
          </p>
        )}
        <p className="mt-2 truncate text-sm text-muted">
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
              <span key={tag} className="ml-3">
                #{tag}
              </span>
            ))}
        </p>
      </div>
    </Link>
  );
}
