import { z } from 'zod';
import { endpoints } from '@/shared/api/backend/endpoints';
import { publicGet } from '@/shared/api/backend/public-get';
import { isEventReference } from './event-link';
import {
  choicesSchema,
  citiesSchema,
  publicFeedSchema,
  publicEventSchema,
  type EventDetail,
  type EventLabels
} from './event-schemas';

export type { EventLabels, EventSummary, FeedPage, MapCity } from './event-schemas';

export function getMapCities() {
  return publicGet(endpoints.adminDictionaries.dictionariesCities, citiesSchema, 300);
}

export function getPublicEvents(view: 'FEATURED' | 'CATALOG', cursor?: string) {
  const params = new URLSearchParams({ limit: view === 'FEATURED' ? '5' : '6' });
  if (view === 'FEATURED') params.set('view', 'FEATURED');
  if (cursor) params.set('cursor', cursor);
  return publicGet(endpoints.events.events + '?' + params, publicFeedSchema);
}

export function getSitemapEvents(cursor?: string) {
  const params = new URLSearchParams({ limit: '50', view: 'CATALOG' });
  if (cursor) params.set('cursor', cursor);
  return publicGet(endpoints.events.events + '?' + params, publicFeedSchema, 300);
}

export async function getPublicEventLabels(event: EventDetail): Promise<EventLabels> {
  const [categories, cities] = await Promise.allSettled([
    publicGet(endpoints.adminDictionaries.dictionariesCategories, choicesSchema, 300),
    event.location ? getMapCities() : Promise.resolve(null)
  ]);
  const category = categories.status === 'fulfilled'
    ? categories.value.data.find((item) => item.id === event.categoryId)
    : undefined;
  const city = cities.status === 'fulfilled'
    ? cities.value?.data.find((item) => item.id === event.location?.cityId)
    : undefined;
  return { category, city: city ? { id: city.id, name: city.name } : undefined };
}

export function getPublicEvent(reference: string) {
  return publicGet(
    endpoints.events.eventsById.replace(
      '{id}',
      encodeURIComponent(z.string().refine(isEventReference).parse(reference))
    ),
    publicEventSchema,
    0
  );
}
