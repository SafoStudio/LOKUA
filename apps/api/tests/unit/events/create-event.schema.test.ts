import { describe, expect, it } from 'vitest';
import { createEventSchema } from '../../../src/modules/events/presentation/http/create-event.schema.js';
import { updateEventSchema } from '../../../src/modules/events/presentation/http/manage-event.schema.js';

const validEvent = {
  title: 'Event',
  categoryId: '00000000-0000-4000-8000-000000000001',
  description: 'Description',
  format: 'ONLINE',
  onlineUrl: 'https://example.com/event',
  participationMode: 'FREE',
  ageRestriction: 'ALL',
  isFree: true
} as const;

describe('event request text limits', () => {
  it('requires titles between 5 and 100 characters', () => {
    expect(createEventSchema.safeParse({ ...validEvent, title: 'Four' }).success).toBe(false);
    expect(createEventSchema.safeParse({ ...validEvent, title: 'Fives' }).success).toBe(true);
    expect(createEventSchema.safeParse({ ...validEvent, title: 'a'.repeat(100) }).success).toBe(
      true
    );
    expect(createEventSchema.safeParse({ ...validEvent, title: 'a'.repeat(101) }).success).toBe(
      false
    );
    expect(updateEventSchema.safeParse({ title: 'Four' }).success).toBe(false);
    expect(updateEventSchema.safeParse({ title: 'Fives' }).success).toBe(true);
  });

  it('limits event descriptions to 3000 characters on create and update', () => {
    expect(
      createEventSchema.safeParse({ ...validEvent, description: 'a'.repeat(3000) }).success
    ).toBe(true);
    expect(
      createEventSchema.safeParse({ ...validEvent, description: 'a'.repeat(3001) }).success
    ).toBe(false);
    expect(updateEventSchema.safeParse({ description: 'a'.repeat(3000) }).success).toBe(true);
    expect(updateEventSchema.safeParse({ description: 'a'.repeat(3001) }).success).toBe(false);
  });
});
