import { describe, expect, it } from 'vitest';
import type { Event } from '../../../src/modules/events/domain/index.js';
import {
  canReopenParticipation,
  eventStatusForCapacity,
  hasAvailableCapacity,
  isParticipationOpen
} from '../../../src/modules/events/domain/rules/event-participation.rules.js';
import {
  isCompletedEvent,
  isEditableEvent,
  isRestrictedEventEdit
} from '../../../src/modules/events/domain/rules/event-lifecycle.rules.js';
import { isReviewWindowOpen } from '../../../src/modules/events/domain/rules/event-review.rules.js';

const now = new Date('2026-11-25T12:00:00Z');
const event: Event = {
  id: 'event',
  organizerId: 'organizer',
  title: 'Event',
  slug: 'event',
  categoryId: 'category',
  description: 'Description',
  coverUrl: null,
  mediaUrls: [],
  format: 'ONLINE',
  primaryLocationId: null,
  onlineUrl: 'https://example.com',
  hideExactAddress: false,
  capacityLimit: 1,
  hasApprovedParticipants: false,
  participationMode: 'FREE',
  ageRestriction: 'ALL',
  isFree: true,
  priceText: null,
  itemsToBring: null,
  status: 'PUBLISHED',
  cancellationReason: null,
  isHiddenByAdmin: false,
  firstStartsAt: new Date(now.getTime() + 1),
  firstEndsAt: new Date(now.getTime() + 3600000),
  timezone: 'Europe/Kyiv',
  publishedAt: now,
  createdAt: now,
  updatedAt: now
};

describe('event policies', () => {
  it('closes participation exactly at the start, including full events', () => {
    expect(isParticipationOpen(event, now)).toBe(true);
    expect(isParticipationOpen({ ...event, status: 'FULL' }, now)).toBe(true);
    expect(isParticipationOpen({ ...event, firstStartsAt: now }, now)).toBe(false);
    expect(isParticipationOpen({ ...event, firstEndsAt: null }, now)).toBe(false);
    for (const status of ['DRAFT', 'CANCELLED', 'COMPLETED'] as const) {
      expect(isParticipationOpen({ ...event, status }, now)).toBe(false);
    }
  });

  it('keeps rejected, removed and expired applications closed', () => {
    for (const status of ['REJECTED', 'REMOVED_BY_ORGANIZER', 'NOT_CONSIDERED'] as const) {
      expect(canReopenParticipation(status)).toBe(false);
    }
    for (const status of ['APPROVED', 'PENDING', 'CANCELLED_BY_USER'] as const) {
      expect(canReopenParticipation(status)).toBe(true);
    }
  });

  it('fills and reopens capacity at the approved participant boundary', () => {
    expect(hasAvailableCapacity(null, 1000)).toBe(true);
    expect(eventStatusForCapacity(null, 1000)).toBe('PUBLISHED');
    expect(eventStatusForCapacity(1, 0)).toBe('PUBLISHED');
    expect(eventStatusForCapacity(1, 1)).toBe('FULL');
    expect(eventStatusForCapacity(1, 2)).toBe('FULL');
  });

  it('restricts format changes and age increases, while permitting age decreases', () => {
    expect(isRestrictedEventEdit(event, { ...event, format: 'OFFLINE' })).toBe(true);
    expect(isRestrictedEventEdit(event, { ...event, ageRestriction: 'EIGHTEEN_PLUS' })).toBe(true);
    expect(isRestrictedEventEdit({ ...event, ageRestriction: 'EIGHTEEN_PLUS' }, event)).toBe(false);
    expect(isEditableEvent({ ...event, status: 'COMPLETED' })).toBe(false);
    expect(isEditableEvent({ ...event, status: 'FULL' })).toBe(true);
  });

  it('opens reviews on completion and excludes the exact seven-day deadline', () => {
    const completed = { ...event, status: 'COMPLETED' as const, firstEndsAt: now };
    expect(isReviewWindowOpen(completed, new Date(now.getTime() - 1))).toBe(false);
    expect(isReviewWindowOpen(completed, now)).toBe(true);
    const deadline = now.getTime() + 7 * 24 * 60 * 60 * 1000;
    expect(isReviewWindowOpen(completed, new Date(deadline - 1))).toBe(true);
    expect(isReviewWindowOpen(completed, new Date(deadline))).toBe(false);
    expect(isReviewWindowOpen({ ...completed, status: 'PUBLISHED' }, now)).toBe(false);
    expect(isCompletedEvent({ ...event, firstEndsAt: now }, now)).toBe(true);
  });
});
