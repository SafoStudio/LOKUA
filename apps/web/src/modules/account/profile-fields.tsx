import { useState } from 'react';
import { useResource, type Envelope, type Choice } from '@/shared/api/member';
import { Select } from '@/shared/ui/select';
import { Input, Checkbox } from '@/shared/ui/controls';
export function DictionarySelect({
  kind,
  name,
  initial = '',
  value,
  onChange,
  required = true
}: {
  kind: 'cities' | 'categories';
  name: string;
  initial?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
}) {
  const { data, error, reload } = useResource<Envelope<Choice[]>>('/api/v1/dictionaries/' + kind);
  return (
    <label className="grid gap-1">
      {kind === 'cities' ? 'Місто' : 'Категорія'}
      <Select
        className={kind === 'categories' ? '[--paper:white]' : undefined}
        name={name}
        required={required}
        {...(value === undefined ? { defaultValue: data ? initial : '' } : { value })}
        onChange={(event) => onChange?.(event.target.value)}
        key={data ? 'ready' : 'loading'}
      >
        <option key="placeholder" value="">Оберіть зі списку</option>
        {data?.data.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </Select>
      {error && (
        <button type="button" className="text-link" onClick={reload}>
          Завантажити ще раз
        </button>
      )}
    </label>
  );
}
export function Interests({ initial = [] }: { initial?: string[] }) {
  const { data, error, reload } = useResource<Envelope<Choice[]>>('/api/v1/dictionaries/interests');
  const [selected, set] = useState(initial);
  return (
    <fieldset>
      <legend>Інтереси · оберіть від 3 до 20</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {data?.data.map((item) => (
          <label
            key={item.id}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 border border-rule px-3 has-checked:border-accent has-checked:text-accent"
          >
            <Checkbox
              name="interestIds"
              value={item.id}
              checked={selected.includes(item.id)}
              disabled={selected.length >= 20 && !selected.includes(item.id)}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...selected, item.id]
                    : selected.filter((id) => id !== item.id)
                )
              }
            />
            {item.name}
          </label>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">Обрано {selected.length}</p>
      {error && (
        <button type="button" onClick={reload}>
          Повторити завантаження
        </button>
      )}
    </fieldset>
  );
}
export function PhotoField({
  required = false,
  label = 'Головне фото',
  onChoose
}: {
  required?: boolean;
  label?: string;
  onChoose?: (selected: boolean) => void;
}) {
  return (
    <label>
      {label}
      <Input
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        required={required}
        onChange={(e) => onChoose?.(Boolean(e.target.files?.length))}
      />
      <small>JPG, PNG або WebP, до 5 МБ.</small>
    </label>
  );
}
