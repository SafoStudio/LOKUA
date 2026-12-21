'use client';
import { Loader } from '@/shared/ui/loader';
import Link from 'next/link';
import { useState } from 'react';
import { useSession, entry } from '@/modules/account/session';
import { Button } from '@/shared/ui/controls';
import Image from 'next/image';
import { EventStory, type Story } from './event-story';
import { Select } from '@/shared/ui/select';
import { api, useResource, useAction, type Envelope } from '@/shared/api/member';
export const participationLabels: Record<string, string> = {
  APPROVED: 'Ви йдете',
  PENDING: 'Очікує розгляду',
  REJECTED: 'Заявку відхилено',
  CANCELLED: 'Участь скасовано',
  REMOVED: 'Участь припинено',
  NOT_CONSIDERED: 'Не розглянуто',
  REMOVED_BY_ORGANIZER: 'Участь припинено',
  CANCELLED_BY_USER: 'Участь скасовано'
};
type EventAccess = Story & {
  title: string;
  description: string;
  status: string;
  participationMode: string;
  approvedParticipantCount: number;
  capacityLimit: number | null;
  participationStatus: string | null;
  location: { address: string | null; districtName: string | null } | null;
  onlineUrl: string | null;
  participantAvatars: { id: string; avatarUrl: string | null }[];
  actions: {
    canJoin: boolean;
    canApply: boolean;
    canCancelParticipation: boolean;
    canReview: boolean;
  };
};
export function Participation({
  id,
  preview,
  closed
}: {
  id: string;
  preview: Story | null;
  closed: boolean;
}) {
  const { user, loading, error } = useSession();
  const base = '/api/v1/events/' + id;
  const resource = useResource<Envelope<EventAccess>>(user ? base : null);
  const action = useAction();
  const [note, setNote] = useState('');
  const path = '/events/' + id + '#participation';
  const value = resource.data?.data;
  if (loading)
    return (
      <>
        {preview && <EventStory event={preview} />}
        <div id="participation"><Loader label="Завантажуємо умови участі…" /></div>
      </>
    );
  if (error) return <p role="alert">{error}</p>;
  if (!user)
    return (
      <>
        {preview && <EventStory event={preview} />}
        <section id="participation" className="participation-panel accent-panel mt-4">
          <h2 className="editorial-title hidden text-4xl xl:block">Участь у події</h2>
          {closed ? (
            <p>Запис закрито</p>
          ) : (
            <Link className="primary-action" href={entry('/login', path)}>
              {!preview
                ? 'Увійти для перегляду'
                : preview.participationMode === 'FREE'
                  ? 'Іду'
                  : 'Подати заявку'}
            </Link>
          )}
        </section>
      </>
    );
  if (!value && !resource.error) return <Loader label="Перевіряємо доступ…" />;
  if (!value)
    return (
      <p role="status">
        {resource.error}{' '}
        {resource.error && <Button onClick={resource.reload}>Повторити</Button>}
      </p>
    );
  if (value.status === 'DRAFT')
    return (
      <Link className="action-link" href={'/events/new?draft=' + id}>
        Редагувати чернетку
      </Link>
    );
  return (
    <>
      <EventStory event={value} />
      <section
        id="participation"
        className="participation-panel accent-panel form-stack mt-4"
      >
        <div className="form-stack max-w-xl xl:gap-2">
          <h2 className="editorial-title text-3xl xl:text-4xl">Участь у події</h2>
          <p className="xl:font-medium xl:tabular-nums">
            Іде {value.approvedParticipantCount}
            {value.capacityLimit !== null ? ' із ' + value.capacityLimit : ''}
          </p>
          {value.capacityLimit !== null && value.capacityLimit > 0 && (
            <progress
              aria-label="Заповнені місця"
              max={value.capacityLimit}
              value={value.approvedParticipantCount}
              className="hidden h-1.5 w-36 accent-accent xl:block"
            />
          )}
          {value.participantAvatars?.some((p) => p.avatarUrl) && (
            <div className="flex flex-wrap gap-2">
              {value.participantAvatars
                .filter((p) => p.avatarUrl)
                .map((p) => (
                  <Image
                    key={p.id}
                    src={p.avatarUrl!}
                    unoptimized
                    width={40}
                    height={40}
                    className="size-10 rounded-full object-cover"
                    alt="Учасник події"
                  />
                ))}
            </div>
          )}
          {value.location?.address && <p>Місце зустрічі · {value.location.address}</p>}
          {value.onlineUrl && /^https?:\/\//i.test(value.onlineUrl) && (
            <a className="text-link" href={value.onlineUrl} rel="noreferrer">
              Посилання на онлайн-зустріч
            </a>
          )}
        </div>
        <div className="form-stack w-full max-w-xl xl:justify-self-end">
          {value.participationStatus && (
            <p>{participationLabels[value.participationStatus] || 'Запис опрацьовано'}</p>
          )}
          {!user.onboardingCompleted ? (
            <Link className="action-link" href={entry('/onboarding', path)}>
              Завершити анкету
            </Link>
          ) : !user.emailVerified ? (
            <Link className="action-link" href={entry('/register', path)}>
              Підтвердити електронну пошту
            </Link>
          ) : value.actions.canJoin || value.actions.canApply ? (
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void action.run(async () => {
                  const result = await api<Envelope<{ warnings?: string[] }>>(
                    base + '/participations',
                    'POST',
                    value.actions.canApply ? { message: f.get('message') } : {}
                  );
                  setNote(result.data.warnings?.length ? 'Час подій перетинається.' : '');
                  resource.reload();
                });
              }}
            >
              {value.actions.canApply && (
                <label>
                  Повідомлення організатору · необов’язково
                  <textarea name="message" maxLength={300} />
                </label>
              )}
              <button className="primary-action" disabled={action.pending}>
                {value.actions.canApply ? 'Подати заявку' : 'Іду'}
              </button>
            </form>
          ) : value.actions.canCancelParticipation ? (
            <Button
              disabled={action.pending}
              onClick={() =>
                action.run(async () => {
                  await api(base + '/participations/me', 'DELETE');
                  resource.reload();
                })
              }
            >
              Скасувати участь
            </Button>
          ) : value.status === 'FULL' ? (
            <p>Місць немає</p>
          ) : null}
          {value.actions.canReview && (
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void action.run(async () => {
                  await api(base + '/reviews', 'POST', {
                    rating: Number(f.get('rating')),
                    text: String(f.get('text')).trim() || null
                  });
                  setNote('Дякуємо за відгук.');
                  resource.reload();
                });
              }}
            >
              <label className="grid">
                Ваша оцінка
                <Select name="rating" defaultValue="" required>
                  <option key="placeholder" value="">
                    Оберіть оцінку
                  </option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Відгук · необов’язково
                <textarea name="text" maxLength={1000} />
              </label>
              <Button type="submit" disabled={action.pending}>
                Залишити відгук
              </Button>
            </form>
          )}
          <p role="status" className="empty:hidden">
            {action.error || note}
          </p>
        </div>
      </section>
    </>
  );
}
