'use client';
import { useState } from 'react';
import Image from 'next/image';
import { api, useAction, useResource, type Choice, type Envelope } from '@/shared/api/member';
import { Button, Input } from '@/shared/ui/controls';
import { PagedList } from '@/shared/ui/paged-list';
import { BlockUser } from '@/modules/account/blocks';
import { ReportContent } from '@/modules/account/report-content';
import { useSession } from '@/modules/account/session';

export type ParticipantProfile = {
  id: string | null;
  name: string | null;
  age: number | null;
  bio: string | null;
  photoUrls: string[];
  languages: string[] | null;
  interestIds: string[];
  cityId: string | null;
  socialLinks: Record<string, string> | null;
};
export function ParticipantCard({
  person,
  cities,
  interests
}: {
  person: ParticipantProfile;
  cities: Choice[];
  interests: Choice[];
}) {
  const { user } = useSession();
  return (
    <article className="grid gap-2">
      <h3 className="font-semibold">
        {person.name || 'Учасник'}
        {person.age !== null ? ' · ' + person.age : ''}
      </h3>
      <div className="flex flex-wrap gap-2">
        {person.photoUrls.map((url) => (
          <Image
            key={url}
            src={url}
            unoptimized
            width={80}
            height={80}
            alt="Фото з анкети"
            className="size-20 object-cover"
          />
        ))}
      </div>
      {person.bio && <p>{person.bio}</p>}
      <p>
        {[
          cities.find((c) => c.id === person.cityId)?.name,
          ...interests.filter((i) => person.interestIds.includes(i.id)).map((i) => i.name),
          ...(person.languages ?? [])
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {Object.entries(person.socialLinks ?? {})
        .filter(([, url]) => /^https?:\/\//i.test(url))
        .map(([label, url]) => (
          <a className="text-link" key={label} href={url} rel="noreferrer">
            {label}
          </a>
        ))}
      {person.id && user?.role === 'USER' && person.id !== user.id && (
        <details>
          <summary className="cursor-pointer">Дії з профілем</summary>
          <BlockUser id={person.id} />
          <ReportContent type="PROFILE" id={person.id} />
        </details>
      )}
    </article>
  );
}
export function ParticipantList({
  eventId,
  canRemove,
  refresh
}: {
  eventId: string;
  canRemove: boolean;
  refresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const action = useAction();
  const base = '/api/v1/events/' + eventId + '/participants';
  const cities = useResource<Envelope<Choice[]>>(open ? '/api/v1/dictionaries/cities' : null);
  const interests = useResource<Envelope<Choice[]>>(open ? '/api/v1/dictionaries/interests' : null);
  return (
    <details className="section-rule" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="text-link cursor-pointer">Анкети учасників</summary>
      {open && (
        <PagedList<{ id: string; user: ParticipantProfile }, { organizer: ParticipantProfile }>
          path={base}
          header={({ organizer }) => (
            <section>
              <strong>Організатор</strong>
              <ParticipantCard
                person={organizer}
                cities={cities.data?.data ?? []}
                interests={interests.data?.data ?? []}
              />
            </section>
          )}
          empty="Схвалених учасників поки немає."
        >
          {(row) => (
            <>
              <ParticipantCard
                person={row.user}
                cities={cities.data?.data ?? []}
                interests={interests.data?.data ?? []}
              />
              {canRemove && (
                <details>
                  <summary className="text-link cursor-pointer">Вилучити з події</summary>
                  <form
                    className="form-stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const reason = String(new FormData(e.currentTarget).get('reason')).trim();
                      void action.run(async () => {
                        await api(base + '/' + row.id, 'DELETE', reason ? { reason } : {});
                        refresh();
                      });
                    }}
                  >
                    <label>
                      Причина (необов’язково)
                      <Input name="reason" maxLength={300} />
                    </label>
                    <Button type="submit" disabled={action.pending}>
                      Підтвердити вилучення
                    </Button>
                    {action.error && <p role="alert">{action.error}</p>}
                  </form>
                </details>
              )}
            </>
          )}
        </PagedList>
      )}
    </details>
  );
}
