import type { Event } from '../domain/index.js';
import type { CreateEventData } from './index.js';

export function mergeEventPatch(event: Event, patch: Partial<CreateEventData>): Event {
  return {
    ...event,
    ...patch,
    priceText:
      patch.isFree && patch.priceText === undefined
        ? null
        : patch.priceText === undefined
          ? event.priceText
          : patch.priceText
  };
}
