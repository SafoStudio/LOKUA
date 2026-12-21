'use client';
import { Loader } from '@/shared/ui/loader';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Gate } from '@/modules/account/session';
import { Screen } from '@/modules/account/screen';
import { api, useAction, useResource } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import { ParticipantCard, type ParticipantProfile } from '@/modules/events/ui/participant-list';
import type { Choice, Envelope } from '@/shared/api/member';
function List({ id }: { id: string }) {
  const [cursor, set] = useState('');
  const base = '/api/v1/events/' + encodeURIComponent(id) + '/applications';
  const resource = useResource<{
    data: {
      id: string;
      user: ParticipantProfile;
      applicationMessage: string | null;
    }[];
    pagination: { nextCursor: string | null };
  }>(base + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
  const cities = useResource<Envelope<Choice[]>>('/api/v1/dictionaries/cities');
  const interests = useResource<Envelope<Choice[]>>('/api/v1/dictionaries/interests');
  const action = useAction();
  return (
    <div className="form-stack">
      {resource.error ||
        (!resource.data ? (
          <Loader />
        ) : !resource.data.data.length ? (
          'Нових заявок поки немає.'
        ) : null)}
      {resource.data?.data.map((p) => (
        <article className="section-rule" key={p.id}>
          <ParticipantCard
            person={p.user}
            cities={cities.data?.data ?? []}
            interests={interests.data?.data ?? []}
          />
          <p>{p.applicationMessage}</p>
          <div className="mt-3 flex gap-2">
            {['approve', 'reject'].map((operation) => (
              <Button
                disabled={action.pending}
                key={operation}
                onClick={() =>
                  action.run(async () => {
                    await api(base + '/' + p.id + '/' + operation, 'POST', {});
                    resource.reload();
                  })
                }
              >
                {operation === 'approve' ? 'Схвалити' : 'Відхилити'}
              </Button>
            ))}
          </div>
        </article>
      ))}
      {cursor && <Button onClick={() => set('')}>На початок списку</Button>}
      {resource.data?.pagination.nextCursor && (
        <Button onClick={() => set(resource.data!.pagination.nextCursor!)}>Наступні</Button>
      )}
      {action.error && <p role="alert">{action.error}</p>}
    </div>
  );
}
export default function Page() {
  const id = useSearchParams().get('event');
  return (
    <Screen title="Заявки на подію" back="/account" backLabel="Мої події">
      <Gate next={id ? '/account/applications?event=' + id : '/account'}>
        {id ? <List id={id} /> : <p>Оберіть подію у вкладці «Організовую».</p>}
      </Gate>
    </Screen>
  );
}
