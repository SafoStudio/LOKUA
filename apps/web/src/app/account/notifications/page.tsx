'use client';
import { uk } from '@/shared/i18n/uk';
import Link from 'next/link';
import { useState } from 'react';
import { Gate } from '@/modules/account/session';
import { Screen } from '@/modules/account/screen';
import { api, useAction, useResource } from '@/shared/api/member';
import { endpoints } from '@/shared/api/backend/endpoints';
import type { Page as ListPage } from '@/shared/ui/paged-list';
import { Button } from '@/shared/ui/controls';
import { eventPath } from '@/modules/events/api/event-link';

type Notice = {
  id: string;
  title: string;
  message: string;
  type: string;
  targetType: string;
  targetId: string;
  eventSlug: string | null;
  createdAt: string;
  isRead: boolean;
};
const dateFormat = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Kyiv'
});
function Inbox() {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const base = endpoints.notifications.notifications;
  const list = useResource<ListPage<Notice> & { unreadCount: number }>(
    base + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
    { keepPreviousData: true }
  );
  const action = useAction();
  return (
    <div className="form-stack" aria-busy={list.loading} inert={list.loading && !!list.data}>
      {list.error ? (
        <p role="alert">
          {list.error} <Button onClick={list.reload}>Повторити</Button>
        </p>
      ) : !list.data ? null : (
        <>
          <p role="status">Непрочитаних: {list.data.unreadCount}</p>
          {!list.data.data.length && <p>У вас поки немає сповіщень.</p>}
          <ul>
            {list.data.data.map((item) => (
              <li key={item.id} className="section-rule grid gap-2">
                <h2 className="font-semibold">
                  {!item.isRead && <span className="text-accent">Нове · </span>}
                  {item.title}
                </h2>
                <time className="text-sm text-muted" dateTime={item.createdAt}>
                  {dateFormat.format(new Date(item.createdAt))}
                </time>
                <p className="whitespace-pre-line">{item.message}</p>
                <div className="flex flex-wrap items-center gap-4">
                  {item.targetType === 'EVENT' && (
                    <Link
                      className="text-link"
                      href={
                        item.type === 'NEW_APPLICATION'
                          ? '/account/applications?event=' + item.targetId
                          : eventPath(item.eventSlug ?? item.targetId)
                      }
                    >
                      {item.type === 'NEW_APPLICATION' ? 'Розглянути заявки' : 'До події'}
                    </Link>
                  )}
                  {!item.isRead && (
                    <Button
                      disabled={action.pending}
                      onClick={() =>
                        action.run(async () => {
                          await api(base + '/' + item.id + '/read', 'PATCH');
                          list.reload();
                        })
                      }
                    >
                      Позначити прочитаним
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="flex gap-2">
        {cursor && (
          <Button disabled={list.loading} onClick={() => setCursors(cursors.slice(0, -1))}>
            {uk.action.back}
          </Button>
        )}
        {list.data?.pagination.nextCursor && (
          <Button
            disabled={list.loading}
            onClick={() => setCursors([...cursors, list.data!.pagination.nextCursor!])}
          >
            {uk.action.next}
          </Button>
        )}
      </div>
      {action.error && <p role="alert">{action.error}</p>}
    </div>
  );
}
export default function Page() {
  return (
    <Screen title="Сповіщення" back="/account" backLabel="До кабінету">
      <Gate next="/account/notifications" setup>
        <Inbox />
      </Gate>
    </Screen>
  );
}
