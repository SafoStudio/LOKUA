import type { GeoJSONPolygon, TransactionContext } from '../../../../common/index.js';

export type City = {
  id: string;
  countryCode: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  bbox: GeoJSONPolygon | null;
  timezone: string;
  isActive: boolean;
};

export interface CityProvider {
  findById(id: string, tx?: TransactionContext): Promise<City | null>;
  findBySlug(slug: string, countryCode: string): Promise<City | null>;
  listActive(): Promise<City[]>;
}
