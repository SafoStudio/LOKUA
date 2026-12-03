import { describe, expect, it } from 'vitest';
import {
  getEventsMapQuerySchema,
  getEventsQuerySchema
} from '../../../src/modules/events/presentation/http/get-events.schema.js';

describe('event spatial query validation', () => {
  it('bounds feed and map pages and rejects oversized cursors', () => {
    const bounds = { minLat: '50', minLng: '30', maxLat: '51', maxLng: '31' };
    expect(getEventsQuerySchema.parse({}).limit).toBe(20);
    expect(getEventsMapQuerySchema.parse(bounds).limit).toBe(100);
    for (const limit of ['0', '-1', '1.5', '51', 'Infinity']) {
      expect(getEventsQuerySchema.safeParse({ limit }).success).toBe(false);
    }
    expect(getEventsMapQuerySchema.safeParse({ ...bounds, limit: '201' }).success).toBe(false);
    expect(getEventsQuerySchema.safeParse({ cursor: 'a'.repeat(513) }).success).toBe(false);
    expect(getEventsMapQuerySchema.safeParse({ ...bounds, cursor: 'a'.repeat(513) }).success).toBe(
      false
    );
  });

  it('requires both distance coordinates and accepts the equator and prime meridian', () => {
    expect(
      getEventsQuerySchema.parse({
        sort: 'DISTANCE',
        latitude: '0',
        longitude: '0'
      }).origin
    ).toEqual({ latitude: 0, longitude: 0 });
    expect(getEventsQuerySchema.safeParse({ sort: 'DISTANCE', longitude: '0' }).success).toBe(
      false
    );
    expect(
      getEventsQuerySchema.safeParse({
        sort: 'DISTANCE',
        latitude: '0',
        longitude: '0',
        format: 'ONLINE'
      }).success
    ).toBe(false);
  });

  it('rejects blank coordinates, reversed bounds and oversized viewports', () => {
    const bounds = { minLat: '50', minLng: '30', maxLat: '51', maxLng: '31' };
    expect(getEventsMapQuerySchema.safeParse(bounds).success).toBe(true);
    expect(getEventsMapQuerySchema.safeParse({ ...bounds, minLat: '' }).success).toBe(false);
    expect(getEventsMapQuerySchema.safeParse({ ...bounds, minLng: '32' }).success).toBe(false);
    expect(getEventsMapQuerySchema.safeParse({ ...bounds, maxLat: '56' }).success).toBe(false);
  });
});
