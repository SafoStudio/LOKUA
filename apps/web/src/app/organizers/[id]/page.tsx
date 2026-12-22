'use client';
import Link from 'next/link';
import Image from 'next/image';
import { use, useState } from 'react';
import { Screen } from '@/modules/account/screen';
import { useSession } from '@/modules/account/session';
import { ReviewItem } from '@/modules/events/ui/reviews';
import { eventPath } from '@/modules/events/api/event-link';
import { ratingLabel, type Review, type Rating } from '@/modules/events/api/review';
import { useResource, type Envelope } from '@/shared/api/member';
import { PagedList } from '@/shared/ui/paged-list';
import { Loader } from '@/shared/ui/loader';
import { Button } from '@/shared/ui/controls';
import { BlockUser } from '@/modules/account/blocks';
import { ReportContent } from '@/modules/account/report-content';

function Profile({ id }: { id: string }) {
  const { user } = useSession();
  const base = '/api/v1/users/' + encodeURIComponent(id);
  const resource =
    useResource<
      Envelope<Rating & { name: string | null; age: number | null; avatarUrl: string | null }>
    >(base);
  const [history, setHistory] = useState(false);
  const profile = resource.data?.data;
  return (
    <Screen title={profile?.name || 'Профіль організатора'}>
      {resource.error ? (
        <p role="alert">
          {resource.error} <Button onClick={resource.reload}>Повторити</Button>
        </p>
      ) : !profile ? null : (
        <>
          {profile.avatarUrl && (
            <Image
              src={profile.avatarUrl}
              width={80}
              height={80}
              unoptimized
              loading="eager"
              className="size-20 object-cover"
              alt="Фото організатора"
            />
          )}
          {profile.age != null && <p>Вік · {profile.age}</p>}
          <p>
            {ratingLabel(profile)} · Оцінок: {profile.ratingCount}
          </p>
          {user?.id !== id && (
            <>
              <ReportContent type="PROFILE" id={id} />
              {user?.role === 'USER' && <BlockUser id={id} />}
            </>
          )}
          <nav className="my-5 flex gap-3" aria-label="Розділи профілю">
            <Button aria-pressed={!history} onClick={() => setHistory(false)}>
              Відгуки
            </Button>
            <Button aria-pressed={history} onClick={() => setHistory(true)}>
              Історія подій
            </Button>
          </nav>
          {history ? (
            <PagedList<{ id: string; slug: string; title: string }>
              key="events"
              path={base + '/events'}
              empty="Завершених подій поки немає."
            >
              {(event) => (
                <Link className="text-link" href={eventPath(event.slug)}>
                  {event.title}
                </Link>
              )}
            </PagedList>
          ) : (
            <PagedList<Review> key="reviews" path={base + '/reviews'} empty="Відгуків поки немає.">
              {(review, refresh) => (
                <ReviewItem
                  review={review}
                  owner={user?.id === id && user.role === 'USER'}
                  refresh={refresh}
                />
              )}
            </PagedList>
          )}
        </>
      )}
    </Screen>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading, error } = useSession();
  if (loading || error)
    return (
      <main id="main-content" tabIndex={-1} className="page-shell py-8">
        <h1 className="editorial-title mb-4 text-4xl">Профіль організатора</h1>
        {error ? <p role="alert">{error}</p> : <Loader />}
      </main>
    );
  return <Profile id={id} key={id + (user?.id ?? 'guest')} />;
}
