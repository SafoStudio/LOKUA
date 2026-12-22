import { useState } from 'react';
import { useResource, type Choice, type Envelope, useAction, ApiError } from '@/shared/api/member';
import { Select } from '@/shared/ui/select';
import { Button, Checkbox, Input } from '@/shared/ui/controls';
import { Disclosure } from '@/shared/ui/disclosure';
import { locate } from './venue-picker';
import { instant } from '../api/kyiv-time';
import { choicesSchema } from '../api/event-schemas';
type FeedFiltersProps = {
  query: string;
  cities: Choice[];
  apply: (query: string) => void;
};

export function FeedFilters(props: FeedFiltersProps) {
  const [revision, setRevision] = useState(0);
  const categories = useResource<Envelope<Choice[]>>('/api/v1/dictionaries/categories', {
    schema: choicesSchema
  });
  const saved = new URLSearchParams(props.query);
  const activeCount = [
    saved.has('search'),
    saved.has('cityId') || saved.has('view'),
    saved.has('categoryId'),
    saved.has('period') || saved.has('from') || saved.has('to'),
    saved.has('format'),
    saved.has('participationMode'),
    saved.has('freeOnly'),
    saved.has('availableOnly'),
    saved.get('sort') === 'DISTANCE'
  ].filter(Boolean).length;

  return (
    <Disclosure
      className="section-rule mb-4"
      triggerClassName="font-medium"
      title={
        <>
          Пошук і фільтри
          {activeCount > 0 && <span className="ml-2 text-accent">({activeCount})</span>}
        </>
      }
    >
      <FilterForm
        key={`${props.query}:${revision}`}
        {...props}
        categories={categories}
        reset={() => {
          props.apply('');
          setRevision((value) => value + 1);
        }}
      />
    </Disclosure>
  );
}

function FilterForm({
  cities,
  apply,
  query,
  reset,
  categories
}: FeedFiltersProps & {
  reset: () => void;
  categories: ReturnType<typeof useResource<Envelope<Choice[]>>>;
}) {
  const action = useAction();
  const saved = new URLSearchParams(query);
  const dateValue = (key: string) => {
    const v = saved.get(key);
    return v
      ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(
          new Date(Date.parse(v) - (key === 'to' ? 1 : 0))
        )
      : '';
  };
  const [period, setPeriod] = useState(saved.get('period') ?? (saved.has('from') ? 'RANGE' : ''));
  const [city, setCity] = useState(saved.has('view') ? 'all' : (saved.get('cityId') ?? ''));
  const [format, setFormat] = useState(saved.get('format') ?? '');
  const [near, setNear] = useState(saved.get('sort') === 'DISTANCE');
  const nearUnavailable = city === 'all' || format === 'ONLINE';
  return (
    <form
      className="mt-5 grid items-end gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        void action.run(async () => {
          const params = new URLSearchParams();
          for (const [k, v] of fields) {
            if (
              k === 'near' ||
              k === 'from' ||
              k === 'to' ||
              !String(v).trim() ||
              (k === 'period' && v === 'RANGE')
            )
              continue;
            params.set(k, String(v).trim());
          }
          if (period === 'RANGE') {
            const from = instant(String(fields.get('from')) + 'T00:00');
            const last = new Date(String(fields.get('to')) + 'T00:00:00Z');
            last.setUTCDate(last.getUTCDate() + 1);
            const to = instant(last.toISOString().slice(0, 10) + 'T00:00');
            if (!from || !to || from >= to) throw new ApiError(400, 'Перевірте діапазон дат.');
            params.set('from', from);
            params.set('to', to);
          }
          if (params.get('cityId') === 'all') {
            params.delete('cityId');
            params.set('view', 'CATALOG');
          }
          if (fields.has('near')) {
            if (params.has('view')) throw new ApiError(400, 'Оберіть місто для пошуку поруч.');
            if (params.get('format') === 'ONLINE')
              throw new ApiError(400, 'Поруч можна шукати лише офлайн-події.');
            const coords = await locate();
            params.set('sort', 'DISTANCE');
            params.set('latitude', String(coords.latitude));
            params.set('longitude', String(coords.longitude));
          }
          apply(params.toString());
        });
      }}
    >
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted sm:col-span-2 lg:col-span-3 xl:col-span-3">
        Пошук
        <Input
          type="search"
          name="search"
          className="bg-paper"
          defaultValue={saved.get('search') ?? ''}
          maxLength={200}
          placeholder="Назва, тег або опис"
        />
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted xl:col-span-2">
        Місто
        <Select
          name="cityId"
          value={city}
          onChange={(event) => {
            setCity(event.target.value);
            if (event.target.value === 'all') setNear(false);
          }}
        >
          <option value="all">Уся Україна</option>
          <option value="">Місто</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted">
        Категорія
        <Select name="categoryId" defaultValue={saved.get('categoryId') ?? ''}>
          <option value="">Усі категорії</option>
          {categories.data?.data.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted">
        Коли
        <Select name="period" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="">Будь-коли</option>
          <option value="TODAY">Сьогодні</option>
          <option value="TOMORROW">Завтра</option>
          <option value="WEEKEND">Вихідні</option>
          <option value="RANGE">Діапазон дат</option>
        </Select>
      </label>
      {period === 'RANGE' && (
        <>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted">
            Від
            <Input required type="date" defaultValue={dateValue('from')} name="from" />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted">
            До включно
            <Input required type="date" defaultValue={dateValue('to')} name="to" />
          </label>
        </>
      )}
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted">
        Формат
        <Select
          name="format"
          value={format}
          onChange={(event) => {
            setFormat(event.target.value);
            if (event.target.value === 'ONLINE') setNear(false);
          }}
        >
          <option value="">Усі формати</option>
          <option value="ONLINE">Онлайн</option>
          <option value="OFFLINE">Наживо</option>
        </Select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-muted">
        Участь
        <Select name="participationMode" defaultValue={saved.get('participationMode') ?? ''}>
          <option value="">Будь-яка</option>
          <option value="FREE">Вільний запис</option>
          <option value="REQUEST">За заявкою</option>
        </Select>
      </label>
      <div className="flex min-h-11 flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2 lg:col-span-3 xl:col-span-3">
        {Object.entries({
          freeOnly: 'Безкоштовно',
          availableOnly: 'Є вільні місця'
        }).map(([key, label]) => (
          <label key={key} className="flex min-h-9 items-center gap-2 text-sm text-ink">
            <Checkbox defaultChecked={saved.has(key)} name={key} value="true" />
            {label}
          </label>
        ))}
        <label
          className="flex min-h-9 items-center gap-2 text-sm text-ink has-disabled:opacity-50"
          title={
            nearUnavailable
              ? 'Оберіть місто та офлайн-події'
              : 'Сортувати події за відстанню у вибраному місті'
          }
        >
          <Checkbox
            checked={near}
            disabled={nearUnavailable}
            onChange={(event) => setNear(event.target.checked)}
            name="near"
            value="true"
          />
          Поруч зі мною
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-4 sm:col-span-2 lg:col-span-3 xl:col-span-6">
        <Button type="submit" disabled={action.pending}>
          Застосувати
        </Button>
        <Button disabled={action.pending} onClick={reset}>
          Скинути
        </Button>
      </div>
      {categories.error && (
        <Button onClick={categories.reload}>{categories.error} Повторити</Button>
      )}
      {action.error && (
        <p role="alert" className="text-sm text-red-700 sm:col-span-2 lg:col-span-3 xl:col-span-6">
          {action.error}
        </p>
      )}
    </form>
  );
}
