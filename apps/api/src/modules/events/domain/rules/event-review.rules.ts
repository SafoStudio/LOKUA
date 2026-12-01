import { EVENT_TIMING } from '../event-limits.js';
import type { Event } from '../models/event.js';

export function isReviewWindowOpen(event: Event, now: Date): boolean {
  const endsAt = event.firstEndsAt?.getTime();
  return (
    event.status === 'COMPLETED' &&
    endsAt !== undefined &&
    now.getTime() >= endsAt &&
    now.getTime() < endsAt + EVENT_TIMING.reviewWindowMs
  );
}
