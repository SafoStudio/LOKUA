'use client';
import { Loader } from '@/shared/ui/loader';
import type { ReactNode } from 'react';
import { useSession } from '@/modules/account/session';
import { useResource } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import { Carousel } from '@/shared/ui/carousel';
import type { FeedPage, MapCity } from '../api/feed';
import { EventCard } from './event-card';
import { EventCatalog } from './event-catalog';

function MemberFeed({ cities, personalized }: { cities: MapCity[]; personalized: boolean }) {
  const list = useResource<FeedPage>('/api/v1/events?limit=6');
  const suggestions = useResource<FeedPage>(
    personalized ? '/api/v1/events?byInterests=true&limit=5' : null
  );
  return (
    <>
      {suggestions.data && suggestions.data.data.length > 0 && (
        <section>
          <h2 className="editorial-title mb-3 text-3xl">За твоїми інтересами</h2>
          <Carousel label="За твоїми інтересами">
            {suggestions.data.data.map((event) => (
              <EventCard key={event.id} event={event} featured />
            ))}
          </Carousel>
        </section>
      )}
      <section className="pb-12 pt-8">
        {list.data ? (
          <EventCatalog initial={list.data} cities={cities} member />
        ) : list.error ? (
          <Button onClick={list.reload}>Не вдалося завантажити події. Повторити</Button>
        ) : (
          <Loader label="Завантажуємо події вашого міста…" />
        )}
      </section>
    </>
  );
}
export function FeedForViewer({ cities, children }: { cities: MapCity[]; children: ReactNode }) {
  const { user, loading, error } = useSession();
  if (loading) return <Loader label="Завантажуємо стрічку…" />;
  if (error) return <p role="alert">{error}</p>;
  return user ? (
    <MemberFeed key={user.id} cities={cities} personalized={user.onboardingCompleted} />
  ) : (
    children
  );
}
