import { z } from 'zod';
import { readJson } from '@/shared/api/json';

const marker = z.object({
  id: z.uuid(),
  title: z.string(),
  firstStartsAt: z.iso.datetime({ offset: true }),
  districtName: z.string().nullable(),
  cityName: z.string().optional(),
  coordinates: z.object({ latitude: z.number(), longitude: z.number() })
});
const pageSchema = z.object({
  data: z.array(marker),
  pagination: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() })
});
export type MapEvent = z.infer<typeof marker>;
export type MapBounds = { south: number; west: number; north: number; east: number };

export async function loadMarkers(bounds: MapBounds, signal: AbortSignal) {
  const result = new Map<string, MapEvent>();
  // The public API accepts at most five degrees on each axis.
  for (let south = bounds.south; south < bounds.north; south += 4.5) {
    for (let west = bounds.west; west < bounds.east; west += 4.5) {
      const url = new URL('/api/v1/events/map', window.location.origin);
      url.search = new URLSearchParams({
        minLat: String(south),
        maxLat: String(Math.min(south + 4.5, bounds.north)),
        minLng: String(west),
        maxLng: String(Math.min(west + 4.5, bounds.east)),
        limit: '200'
      }).toString();
      for (;;) {
        const page = await readJson(url, pageSchema, { signal, credentials: 'same-origin',cache:'no-store' });
        for (const event of page.data) result.set(event.id, event);
        if (!page.pagination.hasMore || !page.pagination.nextCursor) break;
        url.searchParams.set('cursor', page.pagination.nextCursor);
      }
    }
  }
  return [...result.values()].sort(
    (a, b) => Date.parse(a.firstStartsAt) - Date.parse(b.firstStartsAt)
  );
}
