import { Carousel } from '@/shared/ui/carousel';
import { EventCard } from './event-card';
import { EventCatalog } from './event-catalog';
import { getPublicEvents } from '../api/feed';

export async function EventList() {
  const [featured, catalog] = await Promise.allSettled([
    getPublicEvents('FEATURED'),
    getPublicEvents('CATALOG')
  ]);
  return (
    <>
      {featured.status === 'fulfilled' && featured.value.data.length > 0 && (
        <Carousel label="Свіжі та популярні події">
          {featured.value.data.map((event) => (
            <EventCard key={event.id} event={event} featured />
          ))}
        </Carousel>
      )}
      <section className="pb-12 pt-8">
        <h2 className="editorial-title mb-5 text-3xl">Усі найближчі події</h2>
        {catalog.status === 'fulfilled' ? (
          <EventCatalog initial={catalog.value} />
        ) : (
          <p role="status">Не вдалося завантажити події.</p>
        )}
      </section>
    </>
  );
}
