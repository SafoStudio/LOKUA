import type { GeocodingCache } from '../../domain/models/geocoding-cache.js';

export interface CreateGeocodingCacheInput {
  queryHash: string;
  rawQuery: string;
  formattedAddress: string;
  city: string;
  district?: string | null;
  countryCode: string;
  latitude: number;
  longitude: number;
  provider: string;
  providerPlaceId?: string;
  ttlSeconds: number;
}

export interface GeocodingCacheRepository {
  findByQueryHash(queryHash: string): Promise<GeocodingCache | null>;
  save(input: CreateGeocodingCacheInput): Promise<void>;
  deleteExpired(): Promise<number>;
}
