import { useState } from 'react';
import { useResource, type Choice, type Envelope, useAction, ApiError } from '@/shared/api/member';
import { Select } from '@/shared/ui/select';
import { Button, Checkbox, Input } from '@/shared/ui/controls';
import { locate } from './venue-picker';
import { instant } from '../api/kyiv-time';
export function FeedFilters({
  cities,
  apply,
  query
}: {
  query: string;
  cities: Choice[];
  apply: (query: string) => void;
}) {
  const categories = useResource<Envelope<Choice[]>>('/api/v1/dictionaries/categories');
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
  return (
    <details className="section-rule mb-4">
      <summary className="cursor-pointer font-medium">Пошук і фільтри</summary>
      <form
        className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          void action.run(async () => {
            const params = new URLSearchParams();
            for (const [k, v] of fields) {
              if (k === 'near' || k === 'from' || k === 'to' || !String(v).trim() || v === 'RANGE')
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
              params.set('format', 'OFFLINE');
            }
            apply(params.toString());
          });
        }}
      >
        <label>
          Пошук
          <Input
            type="search"
            name="search"
            defaultValue={saved.get('search') ?? ''}
            maxLength={200}
            placeholder="Назва, тег або опис"
          />
        </label>
        <label>
          Місто
          <Select
            name="cityId"
            defaultValue={saved.has('view') ? 'all' : (saved.get('cityId') ?? '')}
          >
            <option value="all">Уся Україна</option>
            <option value="">Місто стрічки</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </label>
        <label>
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
        <label>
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
            <label>
              Від
              <Input required type="date" defaultValue={dateValue('from')} name="from" />
            </label>
            <label>
              До включно
              <Input required type="date" defaultValue={dateValue('to')} name="to" />
            </label>
          </>
        )}
        <label>
          Формат
          <Select name="format" defaultValue={saved.get('format') ?? ''}>
            <option value="">Усі формати</option>
            <option value="ONLINE">Онлайн</option>
            <option value="OFFLINE">Наживо</option>
          </Select>
        </label>
        <label>
          Участь
          <Select name="participationMode" defaultValue={saved.get('participationMode') ?? ''}>
            <option value="">Будь-яка</option>
            <option value="FREE">Вільний запис</option>
            <option value="REQUEST">За заявкою</option>
          </Select>
        </label>
        {Object.entries({
          freeOnly: 'Безкоштовно',
          availableOnly: 'Є вільні місця',
          near: 'Поруч зі мною'
        }).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <Checkbox
              defaultChecked={key === 'near' ? saved.has('sort') : saved.has(key)}
              name={key}
              value="true"
            />
            {label}
          </label>
        ))}
        <div className="flex gap-3">
          <Button type="submit" disabled={action.pending}>
            Застосувати
          </Button>
          <Button
            type="reset"
            disabled={action.pending}
            onClick={() => {
              setPeriod('');
              apply('');
            }}
          >
            Скинути
          </Button>
        </div>
        {categories.error && (
          <Button onClick={categories.reload}>{categories.error} Повторити</Button>
        )}
        {action.error && <p role="alert">{action.error}</p>}
      </form>
    </details>
  );
}
