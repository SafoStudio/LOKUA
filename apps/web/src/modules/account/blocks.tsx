'use client';
import { useState } from 'react';
import { api, useResource, useAction, type Envelope } from '@/shared/api/member';
import { endpoints } from '@/shared/api/backend/endpoints';
import { Button } from '@/shared/ui/controls';
import { Loader } from '@/shared/ui/loader';
const base = endpoints.userBlocks.usersMeBlocks;
type Block = { userId: string; createdAt: string; name?: string | null };
export function BlockUser({ id }: { id: string }) {
  const [done, setDone] = useState(false);
  const action = useAction();
  if (done)
    return (
      <p role="status">Користувача заблоковано. Зняти блокування можна в налаштуваннях профілю.</p>
    );
  return (
    <div>
      <Button
        disabled={action.pending}
        onClick={() => {
          if (window.confirm('Заблокувати цього користувача?'))
            void action.run(async () => {
              await api(base + '/' + id, 'PUT');
              setDone(true);
            });
        }}
      >
        Заблокувати користувача
      </Button>
      {action.error && <p role="alert">{action.error}</p>}
    </div>
  );
}
export function BlockSettings() {
  const list = useResource<Envelope<Block[]>>(base);
  const action = useAction();
  return (
    <section className="section-rule form-stack">
      <h2 className="editorial-title text-3xl">Заблоковані користувачі</h2>
      {list.error ? (
        <Button onClick={list.reload}>{list.error} Повторити</Button>
      ) : !list.data ? (
        <Loader />
      ) : !list.data.data.length ? (
        <p>Ви нікого не заблокували.</p>
      ) : (
        list.data.data.map((b) => (
          <div className="flex flex-wrap items-center gap-2" key={b.userId}>
            <span>{b.name || b.userId}</span>
            <Button
              disabled={action.pending}
              onClick={() =>
                action.run(async () => {
                  await api(base + '/' + b.userId, 'DELETE');
                  list.reload();
                })
              }
            >
              Розблокувати
            </Button>
          </div>
        ))
      )}
      {action.error && <p role="alert">{action.error}</p>}
    </section>
  );
}
