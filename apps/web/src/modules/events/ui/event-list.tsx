import { Carousel } from '@/shared/ui/carousel';
import { EventCard } from './event-card';
import { EventCatalog } from './event-catalog';
import { FeedForViewer } from './feed-for-viewer';
import { getMapCities, getPublicEvents } from '../api/feed';

export async function EventList() {
  const [featured, catalog, cities] = await Promise.allSettled([
    getPublicEvents('FEATURED'),
    getPublicEvents('CATALOG'),
    getMapCities()
  ]);
  return (
    <FeedForViewer cities={cities.status === 'fulfilled' ? cities.value.data : []}>
      {featured.status === 'fulfilled' && featured.value.data.length > 0 && (
        <section>
          <h2 className="sr-only">Свіжі та популярні події</h2>
          <Carousel label="Свіжі та популярні події">
            {featured.value.data.map((event) => (
              <EventCard key={event.id} event={event} featured />
            ))}
          </Carousel>
        </section>
      )}
      <section className="pb-12 pt-8">
        {catalog.status === 'fulfilled' ? (
          <EventCatalog
            initial={catalog.value}
            cities={cities.status === 'fulfilled' ? cities.value.data : []}
          />
        ) : (
          <p role="status">Не вдалося завантажити події.</p>
        )}
      </section>
    </FeedForViewer>
  );
}
