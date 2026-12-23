'use client';
import { uk } from '@/shared/i18n/uk';
import { useState, type ReactNode } from 'react';
import { useResource } from '@/shared/api/member';
import { Button } from './controls';

export type Page<T> = { data: T[]; pagination: { nextCursor: string | null } };

export function PagedList<T extends { id: string }, Metadata = unknown>({
  path,
  empty,
  header,
  children
}: {
  path: string;
  empty: string;
  header?: (page: Page<T> & Metadata) => ReactNode;
  children: (item: T, refresh: () => void) => ReactNode;
}) {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const page = useResource<Page<T> & Metadata>(
    path +
      (cursor ? (path.includes('?') ? '&' : '?') + 'cursor=' + encodeURIComponent(cursor) : ''),
    { keepPreviousData: true }
  );
  return (
    <div className="grid gap-3" aria-busy={page.loading} inert={page.loading && !!page.data}>
      {page.data && header?.(page.data)}
      {page.error ? (
        <p role="alert">
          {page.error} <Button onClick={page.reload}>Повторити</Button>
        </p>
      ) : !page.data ? null : !page.data.data.length ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <ul>
          {page.data.data.map((item) => (
            <li className="section-rule min-w-0 wrap-break-word" key={item.id}>
              {children(item, page.reload)}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        {cursor && (
          <Button disabled={page.loading} onClick={() => setCursors(cursors.slice(0, -1))}>
            {uk.action.back}
          </Button>
        )}
        {page.data?.pagination.nextCursor && (
          <Button
            disabled={page.loading}
            onClick={() => setCursors([...cursors, page.data!.pagination.nextCursor!])}
          >
            {uk.action.next}
          </Button>
        )}
      </div>
    </div>
  );
}
