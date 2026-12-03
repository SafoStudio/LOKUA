import type { CreateEventData } from './types/create-event-data.js';

export function eventModerationFields(
  data: Pick<
    CreateEventData,
    'title' | 'description' | 'priceText' | 'itemsToBring' | 'tags' | 'onlineUrl'
  >
) {
  return {
    title: data.title,
    description: data.description,
    priceText: data.priceText ?? null,
    itemsToBring: data.itemsToBring ?? null,
    tags: [...(data.tags ?? [])].sort(),
    onlineUrl: data.onlineUrl ?? null
  };
}
