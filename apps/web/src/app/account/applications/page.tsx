'use client';
import { Loader } from '@/shared/ui/loader';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Gate } from '@/modules/account/session';
import { Screen } from '@/modules/account/screen';
import { api, useAction, useResource } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import Image from 'next/image';
function List({ id }: { id: string }) {
  const [cursor, set] = useState('');
  const base = '/api/v1/events/' + encodeURIComponent(id) + '/applications';
  const resource = useResource<{
    data: {
      id: string;
      user: {
        name: string | null;
        bio: string | null;
        age: number | null;
        photoUrls: string[];
        languages: string[] | null;
      };
      applicationMessage: string | null;
    }[];
    pagination: { nextCursor: string | null };
  }>(base + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
  const action = useAction();
  return (
    <div className="form-stack">
      {resource.error ||
        (!resource.data
          ? <Loader />
          : !resource.data.data.length
            ? 'Нових заявок поки немає.'
            : null)}
      {resource.data?.data.map((p) => (
        <article className="section-rule" key={p.id}>
          <h2 className="text-lg font-semibold">
            {p.user.name || 'Учасник'}
            {p.user.age !== null ? ' · ' + p.user.age : ''}
          </h2>
          <div className="my-2 flex flex-wrap gap-2">
            {p.user.photoUrls.map((url) => (
              <Image
                key={url}
                src={url}
                width={72}
                height={72}
                unoptimized
                alt="Фото з анкети"
                className="size-18 object-cover"
              />
            ))}
          </div>
          {p.user.bio && <p>{p.user.bio}</p>}
          {p.user.languages?.length ? (
            <p className="text-sm text-muted">{p.user.languages.join(', ')}</p>
          ) : null}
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
