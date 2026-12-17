import type { CatalogLocation } from '../../domain/index.js';
import type { Location } from '../../index.js';
import type { Coordinates, TransactionContext } from '../../../../common/index.js';

export interface CreateLocationInput {
  name: string;
  address: string;
  cityId: string;
  districtId: string | null;
  countryCode: string;
  exactCoordinates: Coordinates;
  publicCoordinates: Coordinates;
  provider: string;
  providerPlaceId: string | null;
  createdBy: string | null;
}

export interface NearbyLocationResult {
  location: CatalogLocation;
  distanceMeters: number;
}

export interface LocationRepository {
  findById(id: string, tx?: TransactionContext): Promise<Location | null>;
  countOwned(ownerId: string, tx: TransactionContext): Promise<number>;
  create(input: CreateLocationInput, tx?: TransactionContext): Promise<Location>;
  districtBelongsToCity(districtId: string, cityId: string): Promise<boolean>;
  findNearby(
    coordinates: Coordinates,
    radiusMeters: number,
    limit: number
  ): Promise<NearbyLocationResult[]>;
  findInBBox(
    minLat: number,
    minLng: number,
    maxLat: number,
    maxLng: number,
    limit: number
  ): Promise<CatalogLocation[]>;
  search(query: string, cityId: string | null, limit: number): Promise<CatalogLocation[]>;
}
