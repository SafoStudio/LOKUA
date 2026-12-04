import type { LocationRepository, NearbyLocationResult } from '../index.js';
import type { Coordinates } from '../../../../common/index.js';
import type { PublicLocationView } from '../../index.js';
import {
  isValidCoordinates,
  InvalidCoordinatesError,
  LocationValidationError,
  toLocationProjection
} from '../../domain/index.js';

export interface SearchNearbyInput {
  coordinates: Coordinates;
  radiusMeters?: number;
  limit?: number;
}

export interface NearbySearchResultItem {
  location: PublicLocationView;
  distanceMeters: number;
}

export interface SearchNearbyUseCaseConfig {
  defaultRadiusMeters: number;
  minRadiusMeters: number;
  maxRadiusMeters: number;
  defaultLimit: number;
  maxLimit: number;
}

export class SearchLocationsNearbyUseCase {
  constructor(
    private readonly locationRepository: LocationRepository,
    private readonly config: SearchNearbyUseCaseConfig
  ) {}

  async execute(input: SearchNearbyInput): Promise<NearbySearchResultItem[]> {
    if (!isValidCoordinates(input.coordinates)) {
      throw new InvalidCoordinatesError();
    }

    if (
      input.radiusMeters !== undefined &&
      (!Number.isFinite(input.radiusMeters) || input.radiusMeters <= 0)
    ) {
      throw new LocationValidationError('Search radius must be a positive finite number');
    }
    if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1)) {
      throw new LocationValidationError('Search limit must be a positive integer');
    }

    const radius = Math.min(
      Math.max(input.radiusMeters ?? this.config.defaultRadiusMeters, this.config.minRadiusMeters),
      this.config.maxRadiusMeters
    );

    const limit = Math.min(
      Math.max(input.limit ?? this.config.defaultLimit, 1),
      this.config.maxLimit
    );

    const results: NearbyLocationResult[] = await this.locationRepository.findNearby(
      input.coordinates,
      radius,
      limit
    );

    return results.map((item) => ({
      location: toLocationProjection(item.location, 'PUBLIC'),
      distanceMeters: Math.round(item.distanceMeters)
    }));
  }
}
