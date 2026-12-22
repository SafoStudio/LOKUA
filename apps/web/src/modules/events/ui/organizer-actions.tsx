'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, useAction, type Envelope } from '@/shared/api/member';
import { Button, Input } from '@/shared/ui/controls';
import { Disclosure, Reveal } from '@/shared/ui/disclosure';
export function OrganizerActions({
  id,
  status,
  refresh
}: {
  id: string;
  status: string;
  refresh: () => void;
}) {
  const router = useRouter();
  const action = useAction();
  const [confirmDelete, confirm] = useState(false);
  const base = '/api/v1/events/' + id;
  return (
    <Disclosure className="mt-3" triggerClassName="py-2 text-accent" title="Керувати подією">
      <div className="form-stack">
        {['PUBLISHED', 'FULL'].includes(status) && (
          <Link className="text-link" href={'/events/new?edit=' + id}>
            Редагувати подію
          </Link>
        )}
        <Button
          disabled={action.pending}
          onClick={() =>
            action.run(async () => {
              const r = await api<Envelope<{ id: string }>>(base + '/duplicate', 'POST');
              router.push('/events/new?draft=' + r.data.id);
            })
          }
        >
          Створити ще раз
        </Button>
        {['PUBLISHED', 'FULL'].includes(status) && (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const reason = new FormData(e.currentTarget).get('reason');
              void action.run(async () => {
                await api(base + '/cancel', 'POST', { reason });
                refresh();
              });
            }}
          >
            <label>
              Причина скасування
              <Input name="reason" required maxLength={300} />
            </label>
            <Button type="submit" disabled={action.pending}>
              Скасувати подію та сповістити учасників
            </Button>
          </form>
        )}
        {['DRAFT', 'PUBLISHED', 'FULL'].includes(status) &&
          (confirmDelete ? (
            <Reveal>
              <div className="form-stack">
                <p>Видалити подію без учасників?</p>
                <div className="flex gap-2">
                  <Button
                    disabled={action.pending}
                    onClick={() =>
                      action.run(async () => {
                        await api(base, 'DELETE');
                        refresh();
                      })
                    }
                  >
                    Так, видалити
                  </Button>
                  <Button onClick={() => confirm(false)}>Залишити</Button>
                </div>
              </div>
            </Reveal>
          ) : (
            <Button onClick={() => confirm(true)}>Видалити подію</Button>
          ))}
        {action.error && <p role="alert">{action.error}</p>}
      </div>
    </Disclosure>
  );
}
