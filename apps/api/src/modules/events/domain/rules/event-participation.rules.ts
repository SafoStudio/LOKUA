import type { Event } from '../models/event.js';
import type { ParticipationStatus } from '../types/participation-status.js';

export function isParticipationOpen(
  event: Event,
  now: Date
): event is Event & { firstStartsAt: Date; firstEndsAt: Date } {
  return (
    (event.status === 'PUBLISHED' || event.status === 'FULL') &&
    event.firstStartsAt !== null &&
    event.firstEndsAt !== null &&
    event.firstStartsAt > now
  );
}

export function canReopenParticipation(status: ParticipationStatus): boolean {
  return status === 'CANCELLED_BY_USER' || status === 'APPROVED' || status === 'PENDING';
}

export function canStartParticipation(status: ParticipationStatus | null): boolean {
  return status === null || status === 'CANCELLED_BY_USER';
}

export function hasAvailableCapacity(capacityLimit: number | null, approved: number): boolean {
  return capacityLimit === null || approved < capacityLimit;
}

export function eventStatusForCapacity(
  capacityLimit: number | null,
  approved: number
): 'PUBLISHED' | 'FULL' {
  return hasAvailableCapacity(capacityLimit, approved) ? 'PUBLISHED' : 'FULL';
}
