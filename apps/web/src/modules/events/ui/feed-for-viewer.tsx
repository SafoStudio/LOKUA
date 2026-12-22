'use client';
import type { ReactNode } from 'react';
import { useSession } from '@/modules/account/session';
import { useResource } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import { Carousel } from '@/shared/ui/carousel';
import { feedSchema, type MapCity } from '../api/event-schemas';
import { EventCard } from './event-card';
import { EventCatalog } from './event-catalog';

function MemberFeed({ cities, personalized }: { cities: MapCity[]; personalized: boolean }) {
  const list = useResource('/api/v1/events?limit=6', { schema: feedSchema });
  const suggestions = useResource(
    personalized ? '/api/v1/events?byInterests=true&limit=5' : null,
    { schema: feedSchema }
  );
  return (
    <>
      {personalized && suggestions.data && (
        <section>
          <h2 className="editorial-title mb-3 text-3xl">За твоїми інтересами</h2>
          {suggestions.data.data.length > 0 ? (
            <Carousel label="За твоїми інтересами">
              {suggestions.data.data.map((event) => (
                <EventCard key={event.id} event={event} featured />
              ))}
            </Carousel>
          ) : (
            <p className="text-muted">Поки немає подій за твоїми інтересами.</p>
          )}
        </section>
      )}
      <section className="pb-12 pt-8">
        {list.data ? (
          <EventCatalog initial={list.data} cities={cities} member />
        ) : list.error ? (
          <Button onClick={list.reload}>Не вдалося завантажити події. Повторити</Button>
        ) : null}
      </section>
    </>
  );
}
export function FeedForViewer({ cities, children }: { cities: MapCity[]; children: ReactNode }) {
  const { user, loading, error } = useSession();
  if (loading || !user || error) {
    return (
      <>
        {error && (
          <p role="alert" className="text-muted">
            Не вдалося перевірити сесію. Афіша доступна для перегляду.
          </p>
        )}
        {children}
      </>
    );
  }
  return <MemberFeed key={user.id} cities={cities} personalized={user.onboardingCompleted} />;
}
