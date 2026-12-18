'use client';
import { useState, useTransition } from 'react';
import { Button } from '@/shared/ui/controls';
import { EventCard } from './event-card';
import type { FeedPage } from '../api/feed';
import { loadMoreEvents } from '../api/load-more';

export function EventCatalog({ initial }: { initial: FeedPage }) {
  const [page, setPage] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  function more() {
    const cursor = page.pagination.nextCursor;
    if (!cursor || pending) return;
    startTransition(async () => {
      setFailed(false);
      try {
        const next = await loadMoreEvents(cursor);
        setPage((prev) => {
          if (prev.pagination.nextCursor !== cursor) return prev;
          const ids = new Set(prev.data.map((event) => event.id));
          return {
            pagination: next.pagination,
            data: [...prev.data, ...next.data.filter((event) => !ids.has(event.id))]
          };
        });
      } catch {
        setFailed(true);
      }
    });
  }
  return (
    <>
      {page.data.length ? (
        <ul className="grid grid-cols-1 gap-x-8 xl:grid-cols-2">
          {page.data.map((event) => (
            <li key={event.id}>
              <EventCard event={event} />
            </li>
          ))}
        </ul>
      ) : (
        <p>Найближчих подій поки немає.</p>
      )}
      {failed && <p role="alert">Не вдалося завантажити наступні події. Спробуйте ще раз.</p>}
      {page.pagination.hasMore && (
        <Button onClick={more} disabled={pending}>
          {pending ? 'Завантаження…' : 'Завантажити ще'}
        </Button>
      )}
    </>
  );
}
