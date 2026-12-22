import { EVENT_LIMITS } from '../../domain/event-limits.js';
import { z } from 'zod';
import { eventText } from './event-text.schema.js';

const feedBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');
const feedDate = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const mapCoordinate = (min: number, max: number) =>
  z.string().trim().min(1).pipe(z.coerce.number<string>().min(min).max(max));

const latitude = mapCoordinate(-90, 90);
const longitude = mapCoordinate(-180, 180);

const feedFilters = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(512).optional(),
  cityId: z.uuid().optional(),
  from: feedDate.optional(),
  to: feedDate.optional(),
  period: z.enum(['TODAY', 'TOMORROW', 'WEEKEND']).optional(),
  freeOnly: feedBoolean.optional(),
  participationMode: z.enum(['FREE', 'REQUEST']).optional(),
  availableOnly: feedBoolean.optional(),
  search: eventText(1, 200).optional(),
  byInterests: feedBoolean.optional(),
  categoryId: z.uuid().optional(),
  format: z.enum(['OFFLINE', 'ONLINE']).optional()
});

export const getEventsQuerySchema = feedFilters
  .extend({
    sort: z.enum(['DATE', 'DISTANCE']).default('DATE'),
    view: z.enum(['CATALOG', 'FEATURED']).optional(),
    latitude: latitude.optional(),
    longitude: longitude.optional()
  })
  .refine(
    (query) =>
      query.sort === 'DISTANCE'
        ? query.latitude !== undefined && query.longitude !== undefined && query.format !== 'ONLINE'
        : query.latitude === undefined && query.longitude === undefined,
    { message: 'Distance sorting requires latitude and longitude and supports only offline events' }
  )
  .refine(
    (q) => !q.view || (!q.cityId && q.sort === 'DATE' && !(q.view === 'FEATURED' && q.cursor)),
    {
      message: 'Catalog views span cities; featured results do not support a cursor'
    }
  )
  .transform(({ sort, latitude, longitude, ...filters }) => ({
    ...filters,
    origin:
      sort === 'DISTANCE' && latitude !== undefined && longitude !== undefined
        ? { latitude, longitude }
        : undefined
  }));

export const getEventsMapQuerySchema = feedFilters
  .extend({
    limit: z.coerce.number().int().min(1).max(200).default(100),
    minLat: latitude,
    minLng: longitude,
    maxLat: latitude,
    maxLng: longitude
  })
  .refine(
    ({ minLat, minLng, maxLat, maxLng }) =>
      minLat < maxLat &&
      minLng < maxLng &&
      maxLat - minLat <= EVENT_LIMITS.mapSpanDegrees &&
      maxLng - minLng <= EVENT_LIMITS.mapSpanDegrees,
    { message: 'Map bounds must be ordered and span no more than five degrees per axis' }
  )
  .transform(({ minLat, minLng, maxLat, maxLng, ...filters }) => ({
    ...filters,
    bounds: { minLat, minLng, maxLat, maxLng }
  }));

export const getEventByIdParamsSchema = z.object({
  id: z.uuid()
});

export const getEventByReferenceParamsSchema = z.object({
  id: z.union([
    z.uuid(),
    z
      .string()
      .max(160)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  ])
});
