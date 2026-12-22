'use client';
import { useState } from 'react';
import { useResource, type Choice, type Envelope } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import type { Story } from './event-story';
import { eventPath } from '../api/event-link';
export function EventExtras({ event }: { event: Story }) {
  const [copied, setCopied] = useState(false),
    [link, setLink] = useState('');
  const categories = useResource<Envelope<Choice[]>>('/api/v1/dictionaries/categories');
  const cities = useResource<Envelope<Choice[]>>(
    event.location ? '/api/v1/dictionaries/cities' : null
  );
  const category = categories.data?.data.find((c) => c.id === event.categoryId)?.name;
  return (
    <div className="mt-4 grid justify-items-start gap-3">
      <p>
        {[category, ...event.tags.filter((t) => !t.startsWith('demo-')).map((t) => '#' + t)]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {event.format === 'OFFLINE' && (
        <>
          <p>
            {[
              cities.data?.data.find((c) => c.id === event.location?.cityId)?.name,
              event.location?.districtName
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
          <details>
            <summary className="text-link cursor-pointer">Правила безпеки</summary>
            <p>
              Домовтеся про зустріч у публічному місці. Повідомте близькій людині, куди йдете і коли
              плануєте повернутися. Про небезпечну подію можна повідомити модератору.
            </p>
          </details>
        </>
      )}
      <Button
        onClick={async () => {
          const url = new URL(eventPath(event.slug), location.origin).href;
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            setLink(url);
          }
        }}
      >
        Поділитися
      </Button>
      {copied && <p role="status">Посилання скопійовано.</p>}
      {link && (
        <label>
          Скопіюйте посилання
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </div>
  );
}
