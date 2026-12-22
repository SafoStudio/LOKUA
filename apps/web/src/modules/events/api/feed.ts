import { ratingSchema, reviewSchema } from './review';
import { z } from 'zod';
import { endpoints } from '@/shared/api/backend/endpoints';
import { publicGet } from '@/shared/api/backend/public-get';
import { eventReferencePattern, isEventReference } from './event-link';

const eventSchema = z.object({
  id: z.uuid(),
  slug: z.string().max(160).regex(eventReferencePattern),
  title: z.string(),
  description: z.string(),
  coverUrl: z.string().nullable(),
  tags: z.array(z.string()).default([]),
  status: z.string(),
  participationMode: z.enum(['FREE', 'REQUEST']),
  timezone: z.string(),
  format: z.enum(['ONLINE', 'OFFLINE']),
  firstStartsAt: z.iso.datetime({ offset: true }).nullable()
});
const city = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  bbox: z.object({ coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))) }).nullable()
});
export type MapCity = z.infer<typeof city>;
export function getMapCities() {
  return publicGet(
    endpoints.adminDictionaries.dictionariesCities,
    z.object({ data: z.array(city) })
  );
}
const feed = z.object({
  data: z.array(eventSchema),
  pagination: z.object({ hasMore: z.boolean(), nextCursor: z.string().nullable() })
});
export type FeedPage = z.infer<typeof feed>;
export type EventSummary = z.infer<typeof eventSchema>;

export function getPublicEvents(view: 'FEATURED' | 'CATALOG', cursor?: string) {
  const params = new URLSearchParams({ limit: view === 'FEATURED' ? '5' : '6' });
  if (view === 'FEATURED') params.set('view', 'FEATURED');
  if (cursor) params.set('cursor', cursor);
  return publicGet(endpoints.events.events + '?' + params, feed);
}

export function getSitemapEvents(cursor?: string) {
  const params = new URLSearchParams({ limit: '50', view: 'CATALOG' });
  if (cursor) params.set('cursor', cursor);
  return publicGet(endpoints.events.events + '?' + params, feed, { next: { revalidate: 300 } });
}
export const detail = eventSchema.extend({
  ...ratingSchema.shape,
  capacityLimit: z.number().nullable(),
  itemsToBring: z.string().nullable(),
  mediaUrls: z.array(z.string()),
  ageRestriction: z.string(),
  categoryId: z.uuid(),
  location: z
    .object({
      districtName: z.string().nullable(),
      cityId: z.string(),
      address: z.string().nullable()
    })
    .nullable(),
  firstEndsAt: z.string().nullable(),
  organizer: ratingSchema.extend({ id: z.uuid().nullable(), name: z.string().nullable() }),
  organizerReviews: z.object({ data: z.array(reviewSchema) }),
  approvedParticipantCount: z.number().int(),
  isFree: z.boolean(),
  priceText: z.string().nullable()
});

const choices = z.object({ data: z.array(z.object({ id: z.uuid(), name: z.string() })) });
export type EventLabels = {
  category?: { id: string; name: string };
  city?: { id: string; name: string };
};

export async function getPublicEventLabels(event: z.infer<typeof detail>): Promise<EventLabels> {
  const [categories, cities] = await Promise.allSettled([
    publicGet(endpoints.adminDictionaries.dictionariesCategories, choices),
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
    z.object({ data: detail }),
    { cache: 'no-store' }
  );
}
