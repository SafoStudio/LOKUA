import type { Coordinates, TransactionContext } from '../../../../common/index.js';
import type { Location } from '../../domain/models/location.js';
import type { PublicLocationView } from '../../domain/models/location.js';

export interface CreateLocationProviderInput {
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

export interface LocationProvider {
  findById(id: string, tx?: TransactionContext): Promise<Location | null>;
  findPublicById(id: string): Promise<PublicLocationView | null>;
  create(input: CreateLocationProviderInput): Promise<Location>;
}
