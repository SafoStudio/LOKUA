import { describe, expect, it } from 'vitest';
import {
  decodeEventCursor,
  decodeMyEventsCursor,
  encodeEventCursor,
  encodeMyEventsCursor
} from '../../../src/modules/events/infrastructure/persistence/event-cursor.js';

describe('event pagination cursors', () => {
  const id = '12345678-1234-4123-8123-123456789abc';

  it('preserves database timestamp and distance precision between pages', () => {
    const cursor = {
      id,
      firstStartsAt: '2026-12-03T12:30:00.123456Z',
      distanceMeters: 1234.56789012345,
      source: 'CITY' as const
    };
    expect(decodeEventCursor(encodeEventCursor(cursor))).toEqual(cursor);
  });

  it('rejects invalid dates, invalid encoding and oversized payloads', () => {
    for (const value of ['', '%%%', 'a'.repeat(513)]) {
      expect(() => decodeEventCursor(value)).toThrow();
    }
    const invalid = encodeEventCursor({ id, firstStartsAt: '2026-02-30T12:30:00.123456Z' });
    expect(() => decodeEventCursor(invalid)).toThrow();
  });

  it('keeps personal event cursors scoped to their tab', () => {
    const cursor = { id, sortAt: '2026-12-03T12:30:00.123456Z', tab: 'DRAFTS' as const };
    const encoded = encodeMyEventsCursor(cursor);
    expect(decodeMyEventsCursor(encoded, 'DRAFTS')).toEqual(cursor);
    expect(() => decodeMyEventsCursor(encoded, 'GOING')).toThrow();
  });
});
