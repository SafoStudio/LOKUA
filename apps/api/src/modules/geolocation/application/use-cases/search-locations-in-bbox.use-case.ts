import type { LocationRepository } from '../index.js';
import type { PublicLocationView } from '../../index.js';
import {
  BoundingBoxTooLargeError,
  InvalidCoordinatesError,
  LocationValidationError,
  isValidCoordinates,
  toLocationProjection
} from '../../domain/index.js';

export interface SearchInBBoxInput {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
  limit?: number;
}

export interface SearchInBBoxUseCaseConfig {
  maxBBoxSpanDegrees: number;
  defaultLimit: number;
  maxLimit: number;
}

export class SearchLocationsInBBoxUseCase {
  constructor(
    private readonly locationRepository: LocationRepository,
    private readonly config: SearchInBBoxUseCaseConfig
  ) {}

  async execute(input: SearchInBBoxInput): Promise<PublicLocationView[]> {
    if (
      !isValidCoordinates({ latitude: input.minLat, longitude: input.minLng }) ||
      !isValidCoordinates({ latitude: input.maxLat, longitude: input.maxLng }) ||
      input.minLat >= input.maxLat ||
      input.minLng >= input.maxLng
    ) {
      throw new InvalidCoordinatesError('Invalid bounding box boundaries');
    }

    const latSpan = Math.abs(input.maxLat - input.minLat);
    const lngSpan = Math.abs(input.maxLng - input.minLng);

    if (latSpan > this.config.maxBBoxSpanDegrees || lngSpan > this.config.maxBBoxSpanDegrees) {
      throw new BoundingBoxTooLargeError(this.config.maxBBoxSpanDegrees);
    }

    if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1)) {
      throw new LocationValidationError('Search limit must be a positive integer');
    }

    const limit = Math.min(
      Math.max(input.limit ?? this.config.defaultLimit, 1),
      this.config.maxLimit
    );

    const locations = await this.locationRepository.findInBBox(
      input.minLat,
      input.minLng,
      input.maxLat,
      input.maxLng,
      limit
    );

    return locations.map((loc) => toLocationProjection(loc, 'PUBLIC'));
  }
}
