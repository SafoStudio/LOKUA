import type { ReverseGeocodingProvider, GeocodingResult } from '../index.js';

import type { Coordinates } from '../../../../common/index.js';
import { isValidCoordinates, InvalidCoordinatesError } from '../../domain/index.js';

export class ReverseGeocodeUseCase {
  private readonly pending = new Map<string, Promise<GeocodingResult | null>>();
  private readonly recent = new Map<string, GeocodingResult | null>();

  constructor(private readonly reverseGeocodingProvider: ReverseGeocodingProvider) {}

  async execute(coordinates: Coordinates): Promise<GeocodingResult | null> {
    if (!isValidCoordinates(coordinates)) throw new InvalidCoordinatesError();
    // Exact keys avoid returning a neighbouring address. Never persist reverse lookups.
    const key = JSON.stringify([coordinates.latitude, coordinates.longitude]);
    if (this.recent.has(key)) return this.recent.get(key)!;
    const pending = this.pending.get(key);
    if (pending) return pending;

    const request = this.reverseGeocodingProvider.reverseGeocode(coordinates);
    this.pending.set(key, request);
    try {
      const result = await request;
      if (this.recent.size < 256) {
        this.recent.set(key, result);
        setTimeout(() => this.recent.delete(key), 30_000).unref();
      }
      return result;
    } finally {
      this.pending.delete(key);
    }
  }
}
