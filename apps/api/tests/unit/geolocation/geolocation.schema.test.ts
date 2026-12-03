import { describe, expect, it } from 'vitest';
import { searchNearbyQuerySchema } from '../../../src/modules/geolocation/presentation/http/geolocation.schema.js';

describe('nearby query validation', () => {
  it('rejects a radius below the supported minimum instead of silently expanding the search', () => {
    const origin = { latitude: '0', longitude: '0' };
    expect(searchNearbyQuerySchema.safeParse({ ...origin, radiusMeters: '99' }).success).toBe(
      false
    );
    expect(searchNearbyQuerySchema.parse({ ...origin, radiusMeters: '100' }).radiusMeters).toBe(
      100
    );
    expect(searchNearbyQuerySchema.safeParse({ ...origin, radiusMeters: '100001' }).success).toBe(
      false
    );
  });
});
