import type { MetadataRoute } from 'next';
import { getSitemapEvents } from '@/modules/events/api/feed';
import { eventPath } from '@/modules/events/api/event-link';
import { absoluteUrl } from '@/shared/seo/site';

// Render on request while preserving the explicit cache for anonymous catalog pages.
export const revalidate = 0;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const urls = new Set(['/', '/terms', '/privacy']);
  const cursors = new Set<string>();
  let cursor: string | undefined;

  while (urls.size < 50_000) {
    const page = await getSitemapEvents(cursor);
    for (const event of page.data) {
      if (event.status === 'PUBLISHED' || event.status === 'FULL') {
        urls.add(eventPath(event.slug));
      }
    }
    const next = page.pagination.nextCursor;
    if (!page.pagination.hasMore || !next || cursors.has(next)) break;
    cursors.add(next);
    cursor = next;
  }

  return [...urls].slice(0, 50_000).map((path) => ({ url: absoluteUrl(path) }));
}
