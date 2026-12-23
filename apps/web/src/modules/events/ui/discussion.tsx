'use client';
import { uk } from '@/shared/i18n/uk';
import { useState } from 'react';
import Link from 'next/link';
import { entry, useSession } from '@/modules/account/session';
import { api, useAction } from '@/shared/api/member';
import { PagedList } from '@/shared/ui/paged-list';
import { Button } from '@/shared/ui/controls';
import { ReportContent } from '@/modules/account/report-content';
import { Collapsible, Reveal } from '@/shared/ui/disclosure';

type Comment = {
  id: string;
  text: string;
  author: { id: string; name: string | null } | null;
  isOrganizer: boolean;
  isEdited: boolean;
};

function Thread({
  base,
  owner,
  parentId,
  archive
}: {
  base: string;
  owner: boolean;
  parentId?: string;
  archive: boolean;
}) {
  const { user } = useSession();
  const writable =
    !archive && user?.role === 'USER' && user.onboardingCompleted && user.emailVerified;
  const [revision, setRevision] = useState(0);
  const [expanded, setExpanded] = useState('');
  const [editing, setEditing] = useState('');
  const action = useAction();
  const params = new URLSearchParams();
  if (archive) params.set('archive', 'true');
  if (parentId) params.set('parentId', parentId);
  function editor(id?: string, initial = '') {
    return (
      <form
        className="form-stack max-w-xl"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const text = String(new FormData(form).get('text')).trim();
          if (!text) return;
          void action.run(async () => {
            await api(
              id ? base + '/' + id : base,
              id ? 'PATCH' : 'POST',
              id || !parentId ? { text } : { text, parentId }
            );
            form.reset();
            setEditing('');
            setRevision((v) => v + 1);
          });
        }}
      >
        <label>
          {id ? 'Текст коментаря' : parentId ? 'Ваша відповідь' : 'Ваше запитання або коментар'}
          <textarea name="text" defaultValue={initial} maxLength={1000} required />
        </label>
        <div className="flex gap-2">
          <Button type="submit" disabled={action.pending}>
            {id ? uk.action.save : uk.action.send}
          </Button>
          {id && <Button onClick={() => setEditing('')}>{uk.action.cancel}</Button>}
        </div>
      </form>
    );
  }
  return (
    <div className={parentId ? 'my-3 border-l-2 border-rule pl-4' : 'grid gap-4'}>
      {writable && editor()}
      {action.error && <p role="alert">{action.error}</p>}
      <PagedList<Comment>
        key={revision}
        path={base + '?' + params}
        empty={parentId ? 'Відповідей поки немає.' : 'Коментарів поки немає.'}
      >
        {(comment, refresh) => (
          <>
            <p className="font-semibold">
              {comment.author?.name || 'Користувач'} {comment.isOrganizer && '· Організатор'}
            </p>
            {editing === comment.id ? (
              <Reveal>{editor(comment.id, comment.text)}</Reveal>
            ) : (
              <p className="whitespace-pre-line">{comment.text}</p>
            )}
            {comment.isEdited && <small>Відредаговано</small>}
            <div className="flex flex-wrap gap-4">
              {!parentId && (
                <button
                  className="text-link"
                  aria-expanded={expanded === comment.id}
                  onClick={() => setExpanded(expanded === comment.id ? '' : comment.id)}
                >
                  Відповіді
                </button>
              )}
              {writable && comment.author?.id === user.id && (
                <button className="text-link" onClick={() => setEditing(comment.id)}>
                  Редагувати
                </button>
              )}
              {writable && (owner || comment.author?.id === user.id) && (
                <button
                  className="text-link"
                  disabled={action.pending}
                  onClick={() => {
                    if (window.confirm('Видалити коментар?'))
                      void action.run(async () => {
                        await api(base + '/' + comment.id, 'DELETE');
                        refresh();
                      });
                  }}
                >
                  {uk.action.remove}
                </button>
              )}
            </div>
            {!archive && user?.id !== comment.author?.id && (
              <ReportContent type="COMMENT" id={comment.id} />
            )}
            {!parentId && (
              <Collapsible open={expanded === comment.id} unmountOnClose>
                <Thread base={base} parentId={comment.id} owner={owner} archive={archive} />
              </Collapsible>
            )}
          </>
        )}
      </PagedList>
    </div>
  );
}
export function Discussion({
  id,
  slug,
  organizerId,
  archive = false
}: {
  id: string;
  slug?: string;
  organizerId: string | null;
  archive?: boolean;
}) {
  const { user } = useSession();
  return (
    <section id="discussion" className="section-rule mt-8">
      <h2 className="editorial-title mb-5 text-3xl">
        {archive ? 'Архів обговорення' : 'Обговорення'}
      </h2>
      {!user && (
        <Link className="text-link" href={entry('/login', '/events/' + (slug ?? id))}>
          Увійти, щоб коментувати
        </Link>
      )}
      <Thread
        base={'/api/v1/events/' + id + '/comments'}
        owner={!!user && user.id === organizerId}
        archive={archive}
      />
    </section>
  );
}
