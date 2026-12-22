'use client';
import { useState } from 'react';
import { useResource } from '@/shared/api/member';
import { Button, Input } from '@/shared/ui/controls';
import { Disclosure } from '@/shared/ui/disclosure';
import type { Story } from './event-story';
import { eventPath } from '../api/event-link';
import { choicesSchema, type EventLabels } from '../api/event-schemas';
export function EventExtras({ event, labels }: { event: Story; labels?: EventLabels }) {
  const [copied, setCopied] = useState(false),
    [link, setLink] = useState('');
  const knownCategory = labels?.category && labels.category.id === event.categoryId
    ? labels.category.name
    : undefined;
  const knownCity = labels?.city && labels.city.id === event.location?.cityId
    ? labels.city.name
    : undefined;
  const categories = useResource(
    knownCategory ? null : '/api/v1/dictionaries/categories', { schema: choicesSchema }
  );
  const cities = useResource(
    event.location && !knownCity ? '/api/v1/dictionaries/cities' : null, { schema: choicesSchema }
  );
  const category = knownCategory ??
    categories.data?.data.find((c) => c.id === event.categoryId)?.name;
  const tags = event.tags.filter((tag) => !tag.startsWith('demo-'));
  const place = [
    knownCity ?? cities.data?.data.find((city) => city.id === event.location?.cityId)?.name,
    event.location?.districtName
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <div className="mt-4 grid gap-x-6 gap-y-3 border-t border-rule pt-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
      <dl
        className={`grid min-w-0 gap-x-5 gap-y-3 ${event.format === 'OFFLINE' ? 'sm:grid-cols-2' : ''}`}
      >
        {(category || tags.length > 0) && (
          <div>
            <dt>{category ? 'Категорія' : 'Теги'}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              {category && <span>{category}</span>}
              {tags.map((tag) => (
                <span key={tag} className="text-sm font-normal text-muted">
                  #{tag}
                </span>
              ))}
            </dd>
          </div>
        )}
        {event.format === 'OFFLINE' && (
          <div>
            <dt>Місце</dt>
            <dd>
              {place || '—'}
              <Disclosure
                className="mt-1 text-sm font-normal"
                triggerClassName="text-link"
                title="Правила безпеки"
              >
                <p className="mt-2 max-w-prose leading-relaxed text-muted">
                  Домовтеся про зустріч у публічному місці. Повідомте близькій людині, куди йдете і
                  коли плануєте повернутися. Про небезпечну подію можна повідомити модератору.
                </p>
              </Disclosure>
            </dd>
          </div>
        )}
      </dl>
      <div className="flex min-w-0 flex-wrap items-center gap-3 lg:w-44 lg:flex-col lg:items-end lg:gap-1 lg:text-right">
        <Button
          onClick={async () => {
            const url = new URL(eventPath(event.slug), location.origin).href;
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
              setLink('');
            } catch {
              setLink(url);
              setCopied(false);
            }
          }}
        >
          Поділитися
        </Button>
        {copied && (
          <p className="text-sm text-muted" role="status">
            Посилання скопійовано.
          </p>
        )}
      </div>
      {link && (
        <label className="grid min-w-0 gap-1 text-sm text-muted lg:col-span-2">
          Скопіюйте посилання
          <Input readOnly value={link} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </div>
  );
}
