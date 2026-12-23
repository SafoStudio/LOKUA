'use client';
import { uk } from '@/shared/i18n/uk';
import { useState } from 'react';
import Link from 'next/link';
import { Gate, useSession } from '@/modules/account/session';
import { Screen } from '@/modules/account/screen';
import { endpoints } from '@/shared/api/backend/endpoints';
import { AdminAccount } from '@/modules/account/admin-account';
import { reportReasons as reasons } from '@/modules/account/report-content';
import { Discussion } from '@/modules/events/ui/discussion';
import { eventPath } from '@/modules/events/api/event-link';
import { api, useAction, useResource, type Envelope, type Choice } from '@/shared/api/member';
import { Select } from '@/shared/ui/select';
import { Button, Input } from '@/shared/ui/controls';
import { Disclosure, Reveal } from '@/shared/ui/disclosure';
const states = { NEW: 'Нові', IN_PROGRESS: 'У роботі', RESOLVED: 'Закриті', REJECTED: 'Відхилені' };
const kinds: Record<string, string> = {
  EVENT: 'Подія',
  PROFILE: 'Профіль',
  COMMENT: 'Коментар',
  REVIEW: 'Відгук'
};
type Report = {
  id: string;
  objectId: string;
  objectType: string;
  status: keyof typeof states;
  reason: string;
  text: string;
  assignedModeratorId: string | null;
};
function ReportDetail({ id, changed }: { id: string; changed: () => void }) {
  const base = '/api/v1/admin/reports/' + id;
  const { user } = useSession();
  const item = useResource<
    Envelope<{
      report: Report;
      target: {
        eventId: string | null;
        eventSlug: string | null;
        ownerId: string;
        content: Record<string, unknown>;
      } | null;
      contentChanged: boolean | null;
    }>
  >(base);
  const action = useAction();
  const [note, setNote] = useState('');
  const data = item.data?.data;
  if (!data) return item.error ? <p>{item.error}</p> : null;
  const r = data.report;
  async function update(path: string, method: string, body: unknown) {
    await api(path, method, body);
    item.reload();
    changed();
  }
  return (
    <section className="form-stack border border-rule p-4">
      <h2 className="text-xl font-semibold">
        {kinds[r.objectType]} · {reasons[r.reason]}
      </h2>
      <p>{r.text}</p>
      {data.contentChanged && <p>Вміст змінився після подання скарги.</p>}
      {data.target ? (
        <blockquote className="border-l-2 border-accent pl-3">
          {typeof data.target.content.rating === 'number' && (
            <p>Оцінка: ★ {data.target.content.rating} / 5</p>
          )}
          {typeof data.target.content.organizerReply === 'string' && (
            <p>Відповідь організатора: {data.target.content.organizerReply}</p>
          )}
          {['title', 'name', 'text', 'bio', 'description'].map(
            (k) =>
              typeof data.target!.content[k] === 'string' && (
                <p key={k}>{String(data.target!.content[k])}</p>
              )
          )}
        </blockquote>
      ) : (
        <p>Об’єкт видалено.</p>
      )}
      {data.target?.eventId && (
        <Link className="text-link" href={eventPath(data.target.eventSlug ?? data.target.eventId)}>
          Відкрити подію
        </Link>
      )}
      {data.target?.ownerId && (
        <Disclosure triggerClassName="py-2" title="Керувати акаунтом автора">
          <AdminAccount key={data.target.ownerId} userId={data.target.ownerId} />
        </Disclosure>
      )}
      <label>
        Коментар до рішення
        <textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        {r.status === 'NEW' && (
          <Button
            disabled={action.pending}
            onClick={() => action.run(() => update(base, 'PATCH', { status: 'IN_PROGRESS' }))}
          >
            Взяти в роботу
          </Button>
        )}
        {r.status === 'IN_PROGRESS' &&
          (r.assignedModeratorId === user?.id ? (
            ['RESOLVED', 'REJECTED'].map((status) => (
              <Button
                disabled={action.pending}
                key={status}
                onClick={() =>
                  action.run(() =>
                    update(base, 'PATCH', { status, ...(note.trim() ? { notes: note } : {}) })
                  )
                }
              >
                {status === 'RESOLVED' ? uk.action.close : 'Відхилити'}
              </Button>
            ))
          ) : (
            <Button
              disabled={!note.trim() || action.pending}
              onClick={() => action.run(() => update(base + '/takeover', 'POST', { reason: note }))}
            >
              Перебрати скаргу
            </Button>
          ))}
        {data.target && r.objectType !== 'PROFILE' && (
          <Button
            disabled={!note.trim() || action.pending}
            onClick={() =>
              action.run(() => {
                const hide = !data.target?.content.isHiddenByAdmin;
                return update(
                  '/api/v1/admin/content/' + r.objectType + '/' + r.objectId + '/visibility',
                  'PATCH',
                  { isHiddenByAdmin: hide, reason: note, ...(hide ? { reportId: id } : {}) }
                );
              })
            }
          >
            {data.target.content.isHiddenByAdmin ? 'Відновити видимість' : 'Приховати вміст'}
          </Button>
        )}
      </div>
      {action.error && <p role="alert">{action.error}</p>}
    </section>
  );
}
function Queue() {
  const [status, setStatus] = useState('NEW');
  const [cursor, setCursor] = useState('');
  const [selected, setSelected] = useState('');
  const list = useResource<{ data: Report[]; pagination: { nextCursor: string | null } }>(
    '/api/v1/admin/reports?status=' + status + (cursor ? '&cursor=' + cursor : ''),
    { keepPreviousData: true }
  );
  return (
    <div className="form-stack">
      <label className="grid gap-1">
        Статус скарги
        <Select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setCursor('');
            setSelected('');
          }}
        >
          {Object.entries(states).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </label>
      <div className="form-stack" aria-busy={list.loading} inert={list.loading && !!list.data}>
        {list.error ||
          (!list.data ? null : !list.data.data.length ? 'Скарг із таким статусом немає.' : null)}
        {list.data?.data.map((r) => (
          <button key={r.id} className="section-rule text-left" onClick={() => setSelected(r.id)}>
            {kinds[r.objectType]} · {reasons[r.reason]}
            <span className="block text-muted">{r.text}</span>
          </button>
        ))}
        {list.data?.pagination.nextCursor && (
          <Button
            disabled={list.loading}
            onClick={() => setCursor(list.data!.pagination.nextCursor!)}
          >
            Наступні
          </Button>
        )}
      </div>
      {selected && (
        <Reveal key={selected}>
          <ReportDetail id={selected} changed={list.reload} />
        </Reveal>
      )}
    </div>
  );
}
function ServiceStatus() {
  return (
    <Disclosure triggerClassName="py-2" title="Стан сервісів" lazy>
      <ServiceStatusContent />
    </Disclosure>
  );
}
function ServiceStatusContent() {
  const health = useResource<{ status: string }>(endpoints.health.health);
  const ready = useResource<{ status: string }>(endpoints.health.ready);
  return (
    <div role="status">
      <p>
        API ·{' '}
        {health.data?.status === 'ok' ? 'Працює' : health.error ? 'Недоступний' : 'Перевіряємо…'}
      </p>
      <p>
        База даних ·{' '}
        {ready.data?.status === 'ok' ? 'Готова' : ready.error ? 'Недоступна' : 'Перевіряємо…'}
      </p>
      <Button
        onClick={() => {
          health.reload();
          ready.reload();
        }}
      >
        Оновити
      </Button>
    </div>
  );
}
function Statistics() {
  const [days, setDays] = useState(30);
  const [until] = useState(() => new Date());
  const range = new URLSearchParams({
    from: new Date(until.getTime() - days * 86400000).toISOString(),
    to: until.toISOString()
  });
  const result = useResource<Envelope<{ users: number; events: number; applications: number }>>(
    '/api/v1/admin/statistics?' + range,
    { keepPreviousData: true }
  );
  return (
    <section>
      <h2 className="editorial-title mb-4 text-3xl">Статистика платформи</h2>
      <label className="mb-4 grid max-w-xs gap-1">
        Період
        <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 30, 90].map((n) => (
            <option key={n} value={n}>
              Останні {n} днів
            </option>
          ))}
        </Select>
      </label>
      <ServiceStatus />
      {result.data ? (
        <dl className="grid grid-cols-3 gap-3" aria-busy={result.loading}>
          {Object.entries({ users: 'Реєстрації', events: 'Події', applications: 'Заявки' }).map(
            ([k, label]) => (
              <div key={k}>
                <dt>{label}</dt>
                <dd className="text-3xl">
                  {result.data!.data[k as 'users' | 'events' | 'applications']}
                </dd>
              </div>
            )
          )}
        </dl>
      ) : (
        result.error || null
      )}
    </section>
  );
}
function Dictionary() {
  const [kind, setKind] = useState('categories');
  const base = '/api/v1/admin/' + kind;
  const list = useResource<Envelope<(Choice & { isActive: boolean })[]>>(base, {
    keepPreviousData: true
  });
  const action = useAction();
  return (
    <section className="form-stack">
      <Select aria-label="Довідник" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option key="categories" value="categories">
          Категорії
        </option>
        <option key="interests" value="interests">
          Інтереси
        </option>
      </Select>
      <form
        className="form-stack"
        key={kind}
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          void action.run(async () => {
            await api(base, 'POST', Object.fromEntries(f));
            form.reset();
            list.reload();
          });
        }}
      >
        <label>
          Назва
          <Input name="name" required maxLength={100} />
        </label>
        {kind === 'categories' && (
          <label>
            Код категорії латиницею
            <Input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
          </label>
        )}
        <Button type="submit" disabled={action.pending}>
          Додати
        </Button>
      </form>
      <div className="form-stack" aria-busy={list.loading} inert={list.loading && !!list.data}>
        {list.error}
        {list.data?.data.map((row) => (
          <div className="flex items-center justify-between border-t border-rule py-2" key={row.id}>
            {row.name}
            <Button
              disabled={action.pending}
              onClick={() =>
                action.run(async () => {
                  await api(base + '/' + row.id, 'PATCH', { isActive: !row.isActive });
                  list.reload();
                })
              }
            >
              {row.isActive ? 'Деактивувати' : 'Активувати'}
            </Button>
          </div>
        ))}
      </div>
      {action.error && <p role="alert">{action.error}</p>}
    </section>
  );
}
function Archive() {
  const [eventId, setEventId] = useState('');
  return (
    <section className="form-stack">
      <form
        className="form-stack max-w-lg"
        onSubmit={(event) => {
          event.preventDefault();
          setEventId(String(new FormData(event.currentTarget).get('eventId')).trim());
        }}
      >
        <label>
          ID завершеної події
          <Input
            name="eventId"
            required
            pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
          />
        </label>
        <Button type="submit">Відкрити обговорення</Button>
      </form>
      {eventId && <Discussion key={eventId} id={eventId} organizerId={null} archive />}
    </section>
  );
}
function Admin() {
  const { user } = useSession();
  const [view, set] = useState('Скарги');
  if (user?.role !== 'ADMIN') return <p>Цей розділ доступний адміністраторам.</p>;
  return (
    <div className="form-stack">
      <nav className="flex flex-wrap gap-2">
        {['Скарги', 'Статистика', 'Довідники', 'Акаунти', 'Архів обговорень'].map((s) => (
          <button
            key={s}
            className="action-link aria-pressed:bg-accent aria-pressed:text-paper"
            aria-pressed={view === s}
            onClick={() => set(s)}
          >
            {s}
          </button>
        ))}
      </nav>
      {view === 'Скарги' ? (
        <Queue />
      ) : view === 'Статистика' ? (
        <Statistics />
      ) : view === 'Архів обговорень' ? (
        <Archive />
      ) : view === 'Акаунти' ? (
        <AdminAccount />
      ) : (
        <Dictionary />
      )}
    </div>
  );
}
export default function Page() {
  return (
    <Screen title="Панель адміністратора" back="/account" backLabel="До кабінету">
      <Gate next="/admin" setup>
        <Admin />
      </Gate>
    </Screen>
  );
}
