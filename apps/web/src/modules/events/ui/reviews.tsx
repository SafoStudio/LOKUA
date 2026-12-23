'use client';
import { uk } from '@/shared/i18n/uk';
import Link from 'next/link';
import { useState } from 'react';
import { useSession } from '@/modules/account/session';
import { api, useAction } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import { PagedList } from '@/shared/ui/paged-list';
import type { Review } from '../api/review';
import type { Story } from './event-story';
import { eventPath } from '../api/event-link';
import { ReviewForm } from './review-form';
import { Discussion } from './discussion';
import { ReportContent } from '@/modules/account/report-content';
import { Reveal } from '@/shared/ui/disclosure';

export function ReviewItem({
  review,
  owner,
  editable,
  refresh
}: {
  review: Review;
  owner: boolean;
  editable?: boolean;
  refresh?: () => void;
}) {
  const [mode, setMode] = useState<'edit' | 'reply'>();
  const { user } = useSession();
  const action = useAction();
  const base = '/api/v1/events/' + review.eventId + '/reviews/' + review.id;
  return (
    <article className="grid gap-2">
      <p>
        <strong>{review.author.name || 'Користувач'}</strong> · ★ {review.rating} / 5{' '}
        {review.isPinned && '· Закріплено'}
      </p>
      {review.eventTitle && (
        <Link className="text-link" href={eventPath(review.eventSlug ?? review.eventId)}>
          {review.eventTitle}
        </Link>
      )}
      {review.text && <p className="whitespace-pre-line">{review.text}</p>}
      {review.organizerReply && (
        <blockquote className="border-l-2 border-accent pl-4">
          <strong>Відповідь організатора</strong>
          <p className="whitespace-pre-line">{review.organizerReply}</p>
        </blockquote>
      )}
      <div className="flex flex-wrap gap-3">
        {editable && (
          <button className="text-link" onClick={() => setMode('edit')}>
            Редагувати відгук
          </button>
        )}
        {owner && !review.organizerReply && (
          <button className="text-link" onClick={() => setMode('reply')}>
            Відповісти
          </button>
        )}
        {owner && (
          <button
            className="text-link"
            disabled={action.pending}
            onClick={() =>
              action.run(async () => {
                await api(base + '/pin', 'PUT', { isPinned: !review.isPinned });
                refresh?.();
              })
            }
          >
            {review.isPinned ? 'Відкріпити' : 'Закріпити'}
          </button>
        )}
      </div>
      {mode === 'edit' && (
        <Reveal>
          <ReviewForm
            eventId={review.eventId}
            review={review}
            saved={() => {
              setMode(undefined);
              refresh?.();
            }}
            cancel={() => setMode(undefined)}
          />
        </Reveal>
      )}
      {mode === 'reply' && (
        <Reveal>
          <form
            key={mode}
            className="form-stack max-w-xl"
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              const text = String(fields.get('text')).trim();
              void action.run(async () => {
                await api(base + '/reply', 'POST', { text });
                setMode(undefined);
                refresh?.();
              });
            }}
          >
            <label>
              Ваша відповідь
              <textarea name="text" required maxLength={1000} />
            </label>
            <div className="flex gap-2">
              <Button type="submit" disabled={action.pending}>
                {uk.action.save}
              </Button>
              <Button onClick={() => setMode(undefined)}>{uk.action.cancel}</Button>
            </div>
          </form>
        </Reveal>
      )}
      {action.error && <p role="alert">{action.error}</p>}
      {user?.id !== review.author.id && <ReportContent type="REVIEW" id={review.id} />}
    </article>
  );
}

export function EventFeedback({
  event,
  refresh,
  canReview = false
}: {
  event: Story;
  refresh?: () => void;
  canReview?: boolean;
}) {
  const { user } = useSession();
  const completed = event.status === 'COMPLETED';
  const open = ['PUBLISHED', 'FULL'].includes(event.status);
  if (!open && !completed) return null;
  const owner = user?.role === 'USER' && user.id === event.organizer.id;
  const end = Date.parse(event.firstEndsAt || '');
  const now = new Date().getTime();
  const editWindow = now >= end && now < end + 7 * 86400000;
  return (
    <>
      {!owner && <ReportContent type="EVENT" id={event.id} />}
      <section className="section-rule mt-8">
        <h2 className="editorial-title mb-4 text-3xl">
          {completed ? 'Відгуки про подію' : 'Що кажуть про організатора'}
        </h2>
        {completed ? (
          <>
            {event.rating !== null && (
              <p>
                Оцінка події · ★ {event.rating.toLocaleString('uk-UA')} / 5 · Оцінок:{' '}
                {event.ratingCount}
              </p>
            )}
            {canReview && refresh && <ReviewForm eventId={event.id} saved={refresh} />}
            <PagedList<Review>
              path={'/api/v1/events/' + event.id + '/reviews'}
              empty="Цю подію ще не оцінювали."
            >
              {(review, reload) => (
                <ReviewItem
                  review={review}
                  owner={owner}
                  editable={!!user && user.id === review.author.id && editWindow}
                  refresh={refresh ?? reload}
                />
              )}
            </PagedList>
          </>
        ) : event.organizerReviews.data.length ? (
          event.organizerReviews.data.map((review) => (
            <div key={review.id} className="section-rule">
              <ReviewItem owner={false} review={review} />
            </div>
          ))
        ) : (
          <p>Відгуків поки немає.</p>
        )}
        {event.organizer.id && (
          <Link className="text-link" href={'/organizers/' + event.organizer.id}>
            Профіль та всі відгуки організатора
          </Link>
        )}
      </section>
      {(open || (completed && user?.role === 'ADMIN')) && (
        <Discussion
          id={event.id}
          slug={event.slug}
          organizerId={event.organizer.id}
          archive={completed}
        />
      )}
    </>
  );
}
