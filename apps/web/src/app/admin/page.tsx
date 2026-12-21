'use client';
import { Loader } from '@/shared/ui/loader';
import { useState } from 'react';
import { Gate, useSession } from '@/modules/account/session';
import { Screen } from '@/modules/account/screen';
import { AdminAccount } from '@/modules/account/admin-account';
import { api, useAction, useResource, type Envelope, type Choice } from '@/shared/api/member';
import { Select } from '@/shared/ui/select';
import { Button, Input } from '@/shared/ui/controls';
const states = { NEW: 'Нові', IN_PROGRESS: 'У роботі', RESOLVED: 'Закриті', REJECTED: 'Відхилені' };
const kinds: Record<string, string> = {
  EVENT: 'Подія',
  PROFILE: 'Профіль',
  COMMENT: 'Коментар',
  REVIEW: 'Відгук'
};
const reasons: Record<string, string> = {
  SPAM: 'Спам',
  ABUSE: 'Образи',
  UNSAFE_OR_ILLEGAL_EVENT: 'Небезпечна подія',
  FAKE_PROFILE: 'Фейковий профіль',
  INAPPROPRIATE_CONTENT: 'Неприйнятний вміст',
  OTHER: 'Інше'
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
      target: { content: Record<string, unknown> } | null;
      contentChanged: boolean | null;
    }>
  >(base);
  const action = useAction();
  const [note, setNote] = useState('');
  const data = item.data?.data;
  if (!data) return item.error ? <p>{item.error}</p> : <Loader />;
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
                {status === 'RESOLVED' ? 'Закрити' : 'Відхилити'}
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
    '/api/v1/admin/reports?status=' + status + (cursor ? '&cursor=' + cursor : '')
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
      {list.error ||
        (!list.data
          ? <Loader />
          : !list.data.data.length
            ? 'Скарг із таким статусом немає.'
            : null)}
      {list.data?.data.map((r) => (
        <button key={r.id} className="section-rule text-left" onClick={() => setSelected(r.id)}>
          {kinds[r.objectType]} · {reasons[r.reason]}
          <span className="block text-muted">{r.text}</span>
        </button>
      ))}
      {list.data?.pagination.nextCursor && (
        <Button onClick={() => setCursor(list.data!.pagination.nextCursor!)}>Наступні</Button>
      )}
      {selected && <ReportDetail key={selected} id={selected} changed={list.reload} />}
    </div>
  );
}
function Statistics() {
  const [range] = useState(() => {
    const to = new Date();
    return new URLSearchParams({
      from: new Date(to.getTime() - 30 * 86400000).toISOString(),
      to: to.toISOString()
    }).toString();
  });
  const result = useResource<Envelope<{ users: number; events: number; applications: number }>>(
    '/api/v1/admin/statistics?' + range
  );
  return (
    <section>
      <h2 className="editorial-title mb-4 text-3xl">Останні 30 днів</h2>
      {result.data ? (
        <dl className="grid grid-cols-3 gap-3">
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
        result.error || <Loader />
      )}
    </section>
  );
}
function Dictionary() {
  const [kind, setKind] = useState('categories');
  const base = '/api/v1/admin/' + kind;
  const list = useResource<Envelope<(Choice & { isActive: boolean })[]>>(base);
  const action = useAction();
  return (
    <section className="form-stack">
      <Select aria-label="Довідник" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option key="categories" value="categories">Категорії</option>
        <option key="interests" value="interests">Інтереси</option>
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
      {action.error && <p role="alert">{action.error}</p>}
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
        {['Скарги', 'Статистика', 'Довідники', 'Акаунти'].map((s) => (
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
