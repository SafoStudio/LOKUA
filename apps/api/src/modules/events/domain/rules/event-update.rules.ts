import { AppError } from '../../../../common/index.js';
import type { Event, EventStatus } from '../index.js';

import { isRestrictedEventEdit, validatePublicationDates } from './event-lifecycle.rules.js';
import { eventStatusForCapacity } from './event-participation.rules.js';

interface EventParticipationFacts {
  approved: number;
  hasParticipantHistory: boolean;
}

export function publishedEventStatusAfterUpdate(
  previous: Event,
  next: Event,
  now: Date,
  participation: EventParticipationFacts
): EventStatus {
  if (next.firstStartsAt?.getTime() !== previous.firstStartsAt?.getTime()) {
    if (previous.firstStartsAt && previous.firstStartsAt <= now) {
      throw new AppError('A started event cannot be rescheduled', 409);
    }
    validatePublicationDates(next, now);
  }
  if (!next.firstStartsAt || !next.firstEndsAt || next.firstEndsAt <= now) {
    throw new AppError('A published event requires a schedule ending in the future', 422);
  }
  if (isRestrictedEventEdit(previous, next) && participation.hasParticipantHistory) {
    throw new AppError('Event format or age restriction cannot change after participation', 409);
  }
  if (next.capacityLimit !== null && next.capacityLimit < participation.approved) {
    throw new AppError('Capacity cannot be below the approved participant count', 409);
  }
  return next.firstStartsAt > now
    ? eventStatusForCapacity(next.capacityLimit, participation.approved)
    : previous.status;
}
