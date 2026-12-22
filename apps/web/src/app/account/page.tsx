'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Screen } from '@/modules/account/screen';
import { Gate, CreateLink, useSession } from '@/modules/account/session';
import { api, useResource, useAction } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import { OrganizerActions } from '@/modules/events/ui/organizer-actions';
import { participationLabels } from '@/modules/events/ui/participation';
import { eventPath } from '@/modules/events/api/event-link';
const tabs = {
  GOING: 'Іду',
  APPLICATIONS: 'Заявки',
  ORGANIZING: 'Організовую',
  DRAFTS: 'Чернетки',
  PAST: 'Минулі'
};
const states: Record<string, string> = {
  DRAFT: 'Чернетка',
  PUBLISHED: 'Опубліковано',
  FULL: 'Місць немає',
  COMPLETED: 'Завершена',
  CANCELLED: 'Скасована'
};
type Item = {
  id: string;
  slug: string;
  title: string;
  status: string;
  participationStatus: string | null;
  isOrganizer: boolean;
};
function Cabinet() {
  const { user } = useSession();
  const initial = useSearchParams().get('tab') || 'GOING';
  const [tab, setTab] = useState<keyof typeof tabs>(
    Object.hasOwn(tabs, initial) ? (initial as keyof typeof tabs) : 'GOING'
  );
  const [cursor, setCursor] = useState('');
  const action = useAction();
  const notices = useResource<{ unreadCount: number }>('/api/v1/notifications?limit=1');
  const list = useResource<{ data: Item[]; pagination: { nextCursor: string | null } }>(
    '/api/v1/events/me?tab=' + tab + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
    { keepPreviousData: true }
  );
  const displayedTab = list.dataPath
    ? new URLSearchParams(list.dataPath.split('?')[1]).get('tab')
    : tab;
  return (
    <div className="form-stack">
      <div className="section-rule flex flex-wrap items-center gap-4">
        <strong className="mr-auto">{user?.name}</strong>
        <CreateLink />
        <Link className="text-link" href="/account/notifications">
          Сповіщення{notices.data?.unreadCount ? ' (' + notices.data.unreadCount + ')' : ''}
        </Link>
        <Link href="/account/profile" className="text-link">
          Редагувати профіль
        </Link>
        {user?.role === 'ADMIN' && (
          <Link href="/admin" className="text-link">
            Модерація
          </Link>
        )}
        <Button
          disabled={action.pending}
          onClick={() =>
            action.run(async () => {
              await api('/api/v1/auth/logout', 'POST');
              location.replace('/');
            })
          }
        >
          Вийти
        </Button>
      </div>
      <nav aria-label="Розділи моїх подій" className="flex flex-wrap gap-2">
        {Object.entries(tabs)
          .filter(([key]) => !['ORGANIZING', 'DRAFTS'].includes(key) || user?.canOrganize)
          .map(([key, label]) => (
            <button
              key={key}
              className="action-link aria-pressed:bg-accent aria-pressed:text-paper"
              aria-pressed={displayedTab === key}
              onClick={() => {
                setCursor('');
                setTab(key as keyof typeof tabs);
              }}
            >
              {label}
            </button>
          ))}
      </nav>
      <div className="form-stack" aria-busy={list.loading} inert={list.loading && !!list.data}>
        {list.error ? (
          <Button onClick={list.reload}>{list.error} Повторити</Button>
        ) : !list.data ? null : !list.data.data.length ? (
          <p className="py-4">
            Тут поки немає подій.{' '}
            <Link className="text-link" href="/">
              Переглянути афішу
            </Link>
          </p>
        ) : (
          <ul className="grid">
            {list.data.data.map((item) => (
              <li key={item.id} className="section-rule min-w-0 wrap-break-word">
                <Link
                  className="text-lg font-semibold hover:underline"
                  href={
                    item.status === 'DRAFT' ? '/events/new?draft=' + item.id : eventPath(item.slug)
                  }
                >
                  {item.title}
                </Link>
                <p className="text-muted">
                  {item.isOrganizer
                    ? states[item.status]
                    : participationLabels[item.participationStatus || ''] || states[item.status]}
                </p>
                {item.isOrganizer && (
                  <OrganizerActions id={item.id} status={item.status} refresh={list.reload} />
                )}
                {item.isOrganizer && ['PUBLISHED', 'FULL'].includes(item.status) && (
                  <Link className="text-link" href={'/account/applications?event=' + item.id}>
                    Заявки на подію
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          {cursor && (
            <Button disabled={list.loading} onClick={() => setCursor('')}>
              На початок
            </Button>
          )}
          {list.data?.pagination.nextCursor && (
            <Button
              disabled={list.loading}
              onClick={() => setCursor(list.data!.pagination.nextCursor!)}
            >
              Наступні
            </Button>
          )}
        </div>
      </div>
      {action.error && <p role="alert">{action.error}</p>}
    </div>
  );
}
export default function Page() {
  return (
    <Screen title="Мої події">
      <Gate next="/account">
        <Cabinet />
      </Gate>
    </Screen>
  );
}
