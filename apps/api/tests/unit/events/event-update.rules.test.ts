import { describe, expect, it } from 'vitest';
import type { Event } from '../../../src/modules/events/domain/index.js';
import { mergeEventPatch } from '../../../src/modules/events/application/merge-event-patch.js';
import { validateCreateEvent } from '../../../src/modules/events/domain/index.js';
import { publishedEventStatusAfterUpdate } from '../../../src/modules/events/domain/rules/event-update.rules.js';

const now = new Date('2026-11-25T12:00:00Z');
const event: Event = {
  id: 'event',
  organizerId: 'owner',
  title: 'Event',
  slug: 'event',
  categoryId: 'category',
  description: 'Description',
  coverUrl: null,
  mediaUrls: ['https://example.com/photo'],
  format: 'ONLINE',
  primaryLocationId: null,
  onlineUrl: 'https://example.com',
  hideExactAddress: false,
  capacityLimit: 2,
  hasApprovedParticipants: false,
  participationMode: 'FREE',
  ageRestriction: 'ALL',
  isFree: false,
  priceText: '100 UAH',
  itemsToBring: null,
  status: 'PUBLISHED',
  cancellationReason: null,
  isHiddenByAdmin: false,
  firstStartsAt: new Date('2026-11-26T12:00:00Z'),
  firstEndsAt: new Date('2026-11-26T14:00:00Z'),
  timezone: 'Europe/Kyiv',
  publishedAt: now,
  createdAt: now,
  updatedAt: now,
  tags: ['music']
};
const facts = { approved: 1, hasParticipantHistory: false };

describe('event patch preparation', () => {
  it('preserves omitted fields and accepts explicit null and empty collections without mutation', () => {
    const patch = Object.freeze({ title: 'Updated', coverUrl: null });
    const current = Object.freeze({ ...event, coverUrl: 'https://example.com/cover' });
    const result = mergeEventPatch(current, patch);
    expect(result).toMatchObject({
      title: 'Updated',
      coverUrl: null,
      priceText: '100 UAH',
      tags: ['music'],
      mediaUrls: ['https://example.com/photo']
    });
    expect(current.title).toBe('Event');
    expect(current.coverUrl).toBe('https://example.com/cover');
    expect(mergeEventPatch(event, { tags: [], mediaUrls: [] })).toMatchObject({
      tags: [],
      mediaUrls: []
    });
    expect(mergeEventPatch(event, { itemsToBring: null }).itemsToBring).toBeNull();
  });

  it('clears an omitted price on switching to free but validates an explicitly incompatible price', () => {
    const free = mergeEventPatch(event, { isFree: true });
    expect(free.priceText).toBeNull();
    expect(() => validateCreateEvent(free)).not.toThrow();
    expect(mergeEventPatch(event, { isFree: true, priceText: null }).priceText).toBeNull();
    const invalid = mergeEventPatch(event, { isFree: true, priceText: 'Still charged' });
    expect(invalid.priceText).toBe('Still charged');
    expect(() => validateCreateEvent(invalid)).toThrow('Free events');
    expect(() => validateCreateEvent(mergeEventPatch(free, { isFree: false }))).toThrow(
      'Paid events'
    );
  });
});

describe('published event updates', () => {
  it.each([
    [1, 'FULL'],
    [2, 'PUBLISHED'],
    [null, 'PUBLISHED']
  ] as const)(
    'derives status for capacity %s from approved participants',
    (capacityLimit, status) => {
      expect(publishedEventStatusAfterUpdate(event, { ...event, capacityLimit }, now, facts)).toBe(
        status
      );
    }
  );

  it('rejects capacity below approvals', () => {
    expect(() =>
      publishedEventStatusAfterUpdate(event, { ...event, capacityLimit: 1 }, now, {
        ...facts,
        approved: 2
      })
    ).toThrow('Capacity cannot be below');
  });

  it('protects format and age increases after participation while allowing age decreases', () => {
    const history = { ...facts, hasParticipantHistory: true };
    for (const patch of [
      { format: 'OFFLINE' as const },
      { ageRestriction: 'EIGHTEEN_PLUS' as const }
    ]) {
      expect(() =>
        publishedEventStatusAfterUpdate(event, { ...event, ...patch }, now, history)
      ).toThrow('cannot change after participation');
    }
    expect(
      publishedEventStatusAfterUpdate(
        { ...event, ageRestriction: 'EIGHTEEN_PLUS' },
        event,
        now,
        history
      )
    ).toBe('PUBLISHED');
    expect(
      publishedEventStatusAfterUpdate(
        event,
        { ...event, ageRestriction: 'EIGHTEEN_PLUS' },
        now,
        facts
      )
    ).toBe('PUBLISHED');
  });

  it('allows extending an ongoing event and retains its current status', () => {
    const ongoing = {
      ...event,
      status: 'FULL' as const,
      firstStartsAt: new Date(now.getTime() - 1)
    };
    expect(
      publishedEventStatusAfterUpdate(
        ongoing,
        { ...ongoing, firstEndsAt: new Date('2026-11-27T12:00:00Z') },
        now,
        facts
      )
    ).toBe('FULL');
    expect(() => publishedEventStatusAfterUpdate(ongoing, event, now, facts)).toThrow(
      'A started event cannot be rescheduled'
    );
  });

  it('rejects removal of the schedule and an end at the current time', () => {
    for (const patch of [{ firstStartsAt: null }, { firstEndsAt: null }, { firstEndsAt: now }]) {
      expect(() =>
        publishedEventStatusAfterUpdate(event, { ...event, ...patch }, now, facts)
      ).toThrow();
    }
  });

  it('applies publication lead and horizon to rescheduling', () => {
    const reschedule = (start: Date) =>
      publishedEventStatusAfterUpdate(
        event,
        { ...event, firstStartsAt: start, firstEndsAt: new Date(start.getTime() + 3600000) },
        now,
        facts
      );
    expect(() => reschedule(new Date(now.getTime() + 3599999))).toThrow('one hour');
    expect(reschedule(new Date(now.getTime() + 3600000))).toBe('PUBLISHED');
    expect(reschedule(new Date('2027-05-25T12:00:00Z'))).toBe('PUBLISHED');
    expect(() => reschedule(new Date('2027-05-25T12:00:00.001Z'))).toThrow('six months');
  });
});
